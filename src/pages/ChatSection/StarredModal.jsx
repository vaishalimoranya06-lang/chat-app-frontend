import React, { useEffect } from 'react';
import { format } from 'date-fns';
import { FaStar } from 'react-icons/fa';
import Modal from '../../components/Modal';
import { useChatStore } from '../../store/chatStore';
import useLayoutStore from '../../store/layoutStore';
import useUserStore from '../../store/useUserStore';
import {
  contactFromConversation, conversationTitle, idOf, messagePreview, sameId,
} from '../../utils/chatHelpers';

// All my starred messages; clicking one opens its chat.
const StarredModal = ({ onClose }) => {
  const { user } = useUserStore();
  const starred = useChatStore((s) => s.starredMessages);
  const conversations = useChatStore((s) => s.conversations?.data || []);
  const fetchStarred = useChatStore((s) => s.fetchStarred);
  const toggleStar = useChatStore((s) => s.toggleStar);
  const setSelectedContact = useLayoutStore((s) => s.setSelectedContact);

  useEffect(() => { fetchStarred(); }, [fetchStarred]);

  const open = (message) => {
    const conv = conversations.find((c) => c._id === idOf(message.conversation));
    const contact = contactFromConversation(conv, user?._id);
    if (contact) setSelectedContact(contact);
    onClose();
  };

  return (
    <Modal title="Starred messages" onClose={onClose}>
      {starred.length === 0 && (
        <p className="text-center opacity-60 py-6">
          No starred messages. Open a message's menu and choose “Star” to keep it here.
        </p>
      )}
      <ul className="space-y-2">
        {starred.map((m) => {
          const conv = conversations.find((c) => c._id === idOf(m.conversation));
          return (
            <li key={m._id} className="rounded-lg border border-gray-500/30 p-2">
              <button type="button" onClick={() => open(m)} className="w-full text-left">
                <p className="text-xs opacity-70 flex justify-between gap-2">
                  <span className="truncate">
                    {sameId(m.sender, user?._id) ? 'You' : m.sender?.username || 'Unknown'}
                    {conv ? ` · ${conversationTitle(conv, user?._id)}` : ''}
                  </span>
                  <span className="shrink-0">{m.createdAt && format(new Date(m.createdAt), 'dd MMM, HH:mm')}</span>
                </p>
                <p className="mt-1 break-words">{messagePreview(m)}</p>
              </button>
              <button
                type="button"
                onClick={() => toggleStar(m._id)}
                className="mt-1 text-xs flex items-center gap-1 text-yellow-500"
              >
                <FaStar /> Unstar
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
};

export default StarredModal;
