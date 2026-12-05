import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import Modal from '../../components/Modal';
import { useChatStore } from '../../store/chatStore';
import useUserStore from '../../store/useUserStore';
import useThemeStore from '../../store/themeStore';
import { getAllUsers } from '../../services/user.services';
import { conversationAvatar, conversationTitle, idOf, sameId } from '../../utils/chatHelpers';

const MAX_TARGETS = 5;

// Pick up to 5 chats / contacts to forward a message to.
const ForwardModal = ({ message, onClose }) => {
  const { user } = useUserStore();
  const { theme } = useThemeStore();
  const conversations = useChatStore((s) => s.conversations?.data || []);
  const forwardMessage = useChatStore((s) => s.forwardMessage);

  const [users, setUsers] = useState([]);
  const [selected, setSelected] = useState([]); // keys: "c:<conversationId>" | "u:<userId>"
  const [search, setSearch] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let alive = true;
    getAllUsers()
      .then((res) => { if (alive && res?.status === 'success') setUsers(res.data || []); })
      .catch(() => { /* conversations alone are still usable */ });
    return () => { alive = false; };
  }, []);

  const options = useMemo(() => {
    const list = conversations.map((c) => ({
      key: `c:${c._id}`,
      title: conversationTitle(c, user?._id),
      avatar: conversationAvatar(c, user?._id),
      target: { conversationId: c._id },
    }));

    // contacts I have no 1:1 chat with yet
    const chatted = new Set(
      conversations.filter((c) => !c.isGroup).flatMap((c) => (c.participants || []).map((p) => String(idOf(p))))
    );
    users
      .filter((u) => !sameId(u, user?._id) && !chatted.has(String(u._id)))
      .forEach((u) =>
        list.push({
          key: `u:${u._id}`,
          title: u.username || 'Unknown user',
          avatar: u.profilePicture || '/logo192.png',
          target: { userId: u._id },
        })
      );

    const term = search.trim().toLowerCase();
    return term ? list.filter((o) => o.title.toLowerCase().includes(term)) : list;
  }, [conversations, users, user?._id, search]);

  const toggle = (key) =>
    setSelected((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= MAX_TARGETS) {
        toast.info(`You can forward to at most ${MAX_TARGETS} chats at once`);
        return prev;
      }
      return [...prev, key];
    });

  const handleSend = async () => {
    const all = new Map(options.map((o) => [o.key, o.target]));
    // selections may be hidden by the search filter, so also look them up in the unfiltered sources
    const targets = selected.map((key) => {
      if (all.has(key)) return all.get(key);
      return key.startsWith('c:') ? { conversationId: key.slice(2) } : { userId: key.slice(2) };
    });

    setSending(true);
    try {
      await forwardMessage(message._id, targets);
      toast.success('Message forwarded');
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.Message || 'Could not forward the message');
    } finally {
      setSending(false);
    }
  };

  const isDark = theme === 'dark';

  return (
    <Modal
      title="Forward message to"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded hover:bg-gray-500/20">Cancel</button>
          <button
            type="button"
            disabled={selected.length === 0 || sending}
            onClick={handleSend}
            className="px-4 py-2 rounded bg-green-500 text-white disabled:opacity-50"
          >
            {sending ? 'Sending…' : `Forward${selected.length ? ` (${selected.length})` : ''}`}
          </button>
        </>
      }
    >
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search"
        className={`w-full mb-3 px-3 py-2 rounded-lg border focus:outline-none focus:ring-2 focus:ring-green-500 ${isDark ? 'bg-gray-800 border-gray-700 text-white' : 'bg-gray-100 border-gray-200'}`}
      />
      <ul className="space-y-1">
        {options.map((o) => (
          <li key={o.key}>
            <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-gray-500/10">
              <input type="checkbox" checked={selected.includes(o.key)} onChange={() => toggle(o.key)} />
              <img src={o.avatar} alt="" className="w-9 h-9 rounded-full object-cover" />
              <span className="truncate">{o.title}</span>
            </label>
          </li>
        ))}
        {options.length === 0 && <li className="text-center opacity-60 py-4">No chats found</li>}
      </ul>
    </Modal>
  );
};

export default ForwardModal;
