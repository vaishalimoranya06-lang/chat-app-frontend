import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { FaBan, FaCamera, FaSignOutAlt, FaUserPlus } from 'react-icons/fa';
import Modal from '../../components/Modal';
import { useChatStore } from '../../store/chatStore';
import useUserStore from '../../store/useUserStore';
import useThemeStore from '../../store/themeStore';
import { getAllUsers } from '../../services/user.services';
import { idOf, isGroupAdmin, prefsOf, sameId } from '../../utils/chatHelpers';

const apiError = (error, fallback) => error?.response?.data?.Message || error?.message || fallback;

const Toggle = ({ label, checked, onChange }) => (
  <label className="flex items-center justify-between py-2 cursor-pointer">
    <span>{label}</span>
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
  </label>
);

// ---------- 1:1 contact ----------
function ContactInfo({ contact, conversation, onClose }) {
  const { user } = useUserStore();
  const { blockUser, unblockUser, reportUser, updatePreferences } = useChatStore();
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');

  const blocked = (user?.blocked || []).some((b) => sameId(b, contact._id));
  const prefs = prefsOf(conversation);

  const toggleBlock = async () => {
    setBusy(true);
    try {
      if (blocked) {
        await unblockUser(contact._id);
        toast.success(`${contact.username} unblocked`);
      } else {
        await blockUser(contact._id);
        toast.success(`${contact.username} blocked`);
      }
    } catch (error) {
      toast.error(apiError(error, 'Could not update the block'));
    } finally {
      setBusy(false);
    }
  };

  const submitReport = async () => {
    if (!reason.trim()) return toast.error('Tell us what is wrong');
    setBusy(true);
    try {
      await reportUser(contact._id, reason.trim());
      toast.success('Report sent');
      setReporting(false);
      setReason('');
    } catch (error) {
      toast.error(apiError(error, 'Could not send the report'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Contact info" onClose={onClose}>
      <div className="flex flex-col items-center text-center">
        <img src={contact.profilePicture || '/logo192.png'} alt="" className="w-28 h-28 rounded-full object-cover" />
        <h3 className="mt-3 text-xl font-semibold">{contact.username}</h3>
        {contact.about && <p className="text-sm opacity-70 mt-1">{contact.about}</p>}
      </div>

      {conversation && (
        <div className="mt-4 border-t border-gray-500/30 pt-2">
          <Toggle label="Mute notifications" checked={prefs.muted} onChange={(muted) => updatePreferences(conversation._id, { muted })} />
        </div>
      )}

      <div className="mt-2 border-t border-gray-500/30 pt-3 space-y-2">
        <button
          type="button"
          disabled={busy}
          onClick={toggleBlock}
          className="w-full flex items-center gap-3 px-3 py-2 rounded text-red-500 hover:bg-red-500/10 disabled:opacity-50"
        >
          <FaBan /> {blocked ? `Unblock ${contact.username}` : `Block ${contact.username}`}
        </button>

        {!reporting ? (
          <button
            type="button"
            onClick={() => setReporting(true)}
            className="w-full flex items-center gap-3 px-3 py-2 rounded text-red-500 hover:bg-red-500/10"
          >
            <FaBan /> Report {contact.username}
          </button>
        ) : (
          <div className="space-y-2">
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Why are you reporting this contact?"
              className="w-full px-3 py-2 rounded border border-gray-500/40 bg-transparent focus:outline-none focus:ring-2 focus:ring-green-500"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReporting(false)} className="px-3 py-1.5 rounded hover:bg-gray-500/20">Cancel</button>
              <button type="button" disabled={busy} onClick={submitReport} className="px-3 py-1.5 rounded bg-red-500 text-white disabled:opacity-50">
                Send report
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ---------- group ----------
function GroupInfo({ conversation, onClose }) {
  const { user } = useUserStore();
  const { theme } = useThemeStore();
  const {
    updateGroup, addGroupMembers, removeGroupMember, setGroupAdmin, leaveGroup, updatePreferences,
  } = useChatStore();

  const isDark = theme === 'dark';
  const admin = isGroupAdmin(conversation, user?._id);
  const prefs = prefsOf(conversation);
  const fileRef = useRef(null);

  const [name, setName] = useState(conversation.name || '');
  const [description, setDescription] = useState(conversation.description || '');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [users, setUsers] = useState([]);
  const [toAdd, setToAdd] = useState([]);

  // follow edits made by other admins while the panel is open
  useEffect(() => { setName(conversation.name || ''); }, [conversation.name]);
  useEffect(() => { setDescription(conversation.description || ''); }, [conversation.description]);

  useEffect(() => {
    if (!adding) return undefined;
    let alive = true;
    getAllUsers()
      .then((res) => { if (alive && res?.status === 'success') setUsers(res.data || []); })
      .catch(() => toast.error('Could not load your contacts'));
    return () => { alive = false; };
  }, [adding]);

  const memberIds = useMemo(() => new Set((conversation.participants || []).map((p) => String(idOf(p)))), [conversation.participants]);
  const addable = users.filter((u) => !memberIds.has(String(u._id)));

  const run = async (fn, okMessage) => {
    setBusy(true);
    try {
      await fn();
      if (okMessage) toast.success(okMessage);
      return true;
    } catch (error) {
      toast.error(apiError(error, 'Something went wrong'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveDetails = () => {
    if (!name.trim()) return toast.error('The group needs a name');
    const form = new FormData();
    form.append('name', name.trim());
    form.append('description', description.trim());
    return run(() => updateGroup(conversation._id, form), 'Group updated');
  };

  const changePhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast.error('Please choose an image');
    const form = new FormData();
    form.append('media', file, file.name);
    run(() => updateGroup(conversation._id, form), 'Group photo updated');
  };

  const confirmAdd = async () => {
    if (toAdd.length === 0) return;
    const ok = await run(() => addGroupMembers(conversation._id, toAdd), 'Members added');
    if (ok) { setToAdd([]); setAdding(false); }
  };

  const handleLeave = async () => {
    if (!window.confirm('Exit this group?')) return;
    const ok = await run(() => leaveGroup(conversation._id));
    if (ok) onClose();
  };

  const dirty = name.trim() !== (conversation.name || '') || description.trim() !== (conversation.description || '');
  const inputClass = `w-full px-3 py-2 rounded-lg border focus:outline-none focus:ring-2 focus:ring-green-500 ${isDark ? 'bg-gray-800 border-gray-700 text-white' : 'bg-gray-100 border-gray-200'}`;

  return (
    <Modal title="Group info" onClose={onClose}>
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <img src={conversation.groupPicture || '/logo192.png'} alt="" className="w-28 h-28 rounded-full object-cover" />
          {admin && (
            <>
              <button
                type="button"
                aria-label="Change group photo"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="absolute bottom-0 right-0 p-2 rounded-full bg-green-500 text-white"
              >
                <FaCamera size={14} />
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={changePhoto} />
            </>
          )}
        </div>

        {admin ? (
          <div className="w-full mt-4 space-y-2 text-left">
            <input type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Group name" className={inputClass} />
            <textarea value={description} maxLength={500} rows={2} onChange={(e) => setDescription(e.target.value)} placeholder="Group description" className={inputClass} />
            {dirty && (
              <button type="button" disabled={busy} onClick={saveDetails} className="px-4 py-1.5 rounded bg-green-500 text-white disabled:opacity-50">
                Save
              </button>
            )}
          </div>
        ) : (
          <>
            <h3 className="mt-3 text-xl font-semibold">{conversation.name}</h3>
            {conversation.description && <p className="text-sm opacity-70 mt-1">{conversation.description}</p>}
          </>
        )}
      </div>

      <div className="mt-3 border-t border-gray-500/30 pt-1">
        <Toggle label="Mute notifications" checked={prefs.muted} onChange={(muted) => updatePreferences(conversation._id, { muted })} />
      </div>

      <div className="mt-2 border-t border-gray-500/30 pt-3">
        <div className="flex items-center justify-between mb-2">
          <h4 className="font-semibold">{(conversation.participants || []).length} members</h4>
          {admin && (
            <button type="button" onClick={() => setAdding((v) => !v)} className="flex items-center gap-2 text-green-500 text-sm">
              <FaUserPlus /> {adding ? 'Cancel' : 'Add members'}
            </button>
          )}
        </div>

        {adding && (
          <div className="mb-3 rounded border border-gray-500/30 p-2">
            <ul className="max-h-40 overflow-y-auto space-y-1">
              {addable.map((u) => (
                <li key={u._id}>
                  <label className="flex items-center gap-3 p-1 rounded cursor-pointer hover:bg-gray-500/10">
                    <input
                      type="checkbox"
                      checked={toAdd.includes(u._id)}
                      onChange={() => setToAdd((prev) => (prev.includes(u._id) ? prev.filter((x) => x !== u._id) : [...prev, u._id]))}
                    />
                    <img src={u.profilePicture || '/logo192.png'} alt="" className="w-8 h-8 rounded-full object-cover" />
                    <span className="truncate">{u.username}</span>
                  </label>
                </li>
              ))}
              {addable.length === 0 && <li className="text-center opacity-60 py-2">Everyone is already in the group</li>}
            </ul>
            <button type="button" disabled={busy || toAdd.length === 0} onClick={confirmAdd} className="mt-2 px-4 py-1.5 rounded bg-green-500 text-white disabled:opacity-50">
              Add {toAdd.length || ''}
            </button>
          </div>
        )}

        <ul className="space-y-1">
          {(conversation.participants || []).map((p) => {
            const id = idOf(p);
            const memberIsAdmin = isGroupAdmin(conversation, id);
            const isMe = sameId(id, user?._id);
            return (
              <li key={id} className="flex items-center gap-3 py-1">
                <img src={p.profilePicture || '/logo192.png'} alt="" className="w-9 h-9 rounded-full object-cover" />
                <span className="flex-1 min-w-0 truncate">{isMe ? 'You' : p.username || 'Unknown'}</span>
                {memberIsAdmin && <span className="text-xs px-2 py-0.5 rounded border border-green-500 text-green-500">Admin</span>}
                {admin && !isMe && (
                  <span className="flex gap-2 text-xs">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run(() => setGroupAdmin(conversation._id, id, !memberIsAdmin))}
                      className="underline opacity-80"
                    >
                      {memberIsAdmin ? 'Dismiss admin' : 'Make admin'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run(() => removeGroupMember(conversation._id, id), `${p.username || 'Member'} removed`)}
                      className="underline text-red-500"
                    >
                      Remove
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mt-3 border-t border-gray-500/30 pt-3">
        <button type="button" disabled={busy} onClick={handleLeave} className="w-full flex items-center gap-3 px-3 py-2 rounded text-red-500 hover:bg-red-500/10 disabled:opacity-50">
          <FaSignOutAlt /> Exit group
        </button>
      </div>
    </Modal>
  );
}

const ChatInfoPanel = ({ contact, conversation, onClose }) => {
  if (contact?.isGroup) {
    // the group was removed (left / kicked) while the panel was open
    return conversation ? <GroupInfo conversation={conversation} onClose={onClose} /> : null;
  }
  return contact ? <ContactInfo contact={contact} conversation={conversation} onClose={onClose} /> : null;
};

export default ChatInfoPanel;
