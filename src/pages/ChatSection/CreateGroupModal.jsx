import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { FaCamera } from 'react-icons/fa';
import Modal from '../../components/Modal';
import { useChatStore } from '../../store/chatStore';
import useLayoutStore from '../../store/layoutStore';
import useUserStore from '../../store/useUserStore';
import useThemeStore from '../../store/themeStore';
import { getAllUsers } from '../../services/user.services';
import { contactFromConversation, sameId } from '../../utils/chatHelpers';

const CreateGroupModal = ({ onClose }) => {
  const { user } = useUserStore();
  const { theme } = useThemeStore();
  const createGroup = useChatStore((s) => s.createGroup);
  const setSelectedContact = useLayoutStore((s) => s.setSelectedContact);

  const [users, setUsers] = useState([]);
  const [selected, setSelected] = useState([]);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    let alive = true;
    getAllUsers()
      .then((res) => { if (alive && res?.status === 'success') setUsers(res.data || []); })
      .catch(() => toast.error('Could not load your contacts'));
    return () => { alive = false; };
  }, []);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const candidates = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users
      .filter((u) => !sameId(u, user?._id))
      .filter((u) => !term || u.username?.toLowerCase().includes(term));
  }, [users, search, user?._id]);

  const toggle = (id) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const pickPhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image');
      return;
    }
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  };

  const handleCreate = async () => {
    if (!name.trim()) return toast.error('Give the group a name');
    if (selected.length === 0) return toast.error('Add at least one member');

    const form = new FormData();
    form.append('name', name.trim());
    form.append('memberIds', JSON.stringify(selected));
    if (photo) form.append('media', photo, photo.name);

    setSaving(true);
    try {
      const conv = await createGroup(form);
      toast.success('Group created');
      const contact = contactFromConversation(conv, user?._id);
      if (contact) setSelectedContact(contact);
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.Message || 'Could not create the group');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="New group"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded hover:bg-gray-500/20">Cancel</button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={saving}
            className="px-4 py-2 rounded bg-green-500 text-white disabled:opacity-50"
          >
            {saving ? 'Creating…' : 'Create group'}
          </button>
        </>
      }
    >
      <div className="flex items-center gap-4 mb-4">
        <button
          type="button"
          aria-label="Choose group photo"
          onClick={() => fileRef.current?.click()}
          className="relative w-16 h-16 rounded-full bg-gray-500/30 overflow-hidden flex items-center justify-center shrink-0"
        >
          {preview ? <img src={preview} alt="" className="w-full h-full object-cover" /> : <FaCamera className="opacity-60" />}
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
        <input
          type="text"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          placeholder="Group name"
          className={`flex-1 px-3 py-2 rounded-lg border focus:outline-none focus:ring-2 focus:ring-green-500 ${isDark ? 'bg-gray-800 border-gray-700 text-white' : 'bg-gray-100 border-gray-200'}`}
        />
      </div>

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search contacts"
        className={`w-full mb-2 px-3 py-2 rounded-lg border focus:outline-none focus:ring-2 focus:ring-green-500 ${isDark ? 'bg-gray-800 border-gray-700 text-white' : 'bg-gray-100 border-gray-200'}`}
      />
      <p className="text-xs opacity-60 mb-1">{selected.length} selected</p>
      <ul className="space-y-1">
        {candidates.map((u) => (
          <li key={u._id}>
            <label className="flex items-center gap-3 p-2 rounded cursor-pointer hover:bg-gray-500/10">
              <input type="checkbox" checked={selected.includes(u._id)} onChange={() => toggle(u._id)} />
              <img src={u.profilePicture || '/logo192.png'} alt="" className="w-9 h-9 rounded-full object-cover" />
              <span className="truncate">{u.username}</span>
            </label>
          </li>
        ))}
        {candidates.length === 0 && <li className="text-center opacity-60 py-4">No contacts found</li>}
      </ul>
    </Modal>
  );
};

export default CreateGroupModal;
