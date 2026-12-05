import React, { useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import useLayoutStore from '../../store/layoutStore';
import { useChatStore } from '../../store/chatStore';
import userThemeStore from '../../store/themeStore';
import {
  FaSearch, FaPlus, FaStar, FaThumbtack, FaBellSlash, FaEllipsisV, FaArchive, FaArrowLeft, FaUsers,
} from 'react-icons/fa';
import { motion } from 'framer-motion';
import formatTimestamp from '../../utils/formatTime';
import useUserStore from '../../store/useUserStore';
import useOutsideclick from '../../hooks/useOutSideClick';
import CreateGroupModal from './CreateGroupModal';
import StarredModal from './StarredModal';
import {
  contactFromConversation, conversationAvatar, conversationTitle, messagePreview,
  otherParticipantId, prefsOf, sameId,
} from '../../utils/chatHelpers';

const timeOf = (conv) => {
  const t = conv?.lastMessage?.createdAt || conv?.updatedAt || conv?.createdAt;
  return t ? new Date(t).getTime() : 0;
};

const ChatList = ({ contacts = [] }) => {
  const setSelectedContact = useLayoutStore((state) => state.setSelectedContact);
  const selectedContact = useLayoutStore((state) => state.selectedContact);

  const { theme } = userThemeStore();
  const { user } = useUserStore();
  const [searchTerms, setSearchTerms] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [menuFor, setMenuFor] = useState(null); // conversation id whose ⋮ menu is open
  const [showNewMenu, setShowNewMenu] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showStarred, setShowStarred] = useState(false);
  const rowMenuRef = useRef(null);
  const newMenuRef = useRef(null);

  const isDark = theme === 'dark';

  // `contacts` is a snapshot fetched once when the page loads. The chat store receives live updates
  // (new messages, unread counts, groups), so conversations come from the store.
  const liveConversations = useChatStore((state) => state.conversations?.data);
  const updatePreferences = useChatStore((state) => state.updatePreferences);

  useOutsideclick(rowMenuRef, () => { if (menuFor) setMenuFor(null); });
  useOutsideclick(newMenuRef, () => { if (showNewMenu) setShowNewMenu(false); });

  const { rows, archivedCount } = useMemo(() => {
    const myId = user?._id;
    const term = searchTerms.trim().toLowerCase();
    const convs = liveConversations || [];

    const chatted = new Set(
      convs.filter((c) => !c.isGroup).map((c) => String(otherParticipantId(c, myId)))
    );

    const convRows = convs.map((conv) => ({
      kind: 'conversation',
      key: conv._id,
      conv,
      title: conversationTitle(conv, myId),
      avatar: conversationAvatar(conv, myId),
      contact: contactFromConversation(conv, myId),
      prefs: prefsOf(conv),
      time: timeOf(conv),
    }));

    const archived = convRows.filter((r) => r.prefs.archived);
    let visible = convRows.filter((r) => r.prefs.archived === showArchived);

    if (term) {
      // searching looks through every chat, archived or not
      visible = convRows.filter((r) => r.title.toLowerCase().includes(term));
    }

    visible.sort((a, b) => {
      if (a.prefs.pinned !== b.prefs.pinned) return a.prefs.pinned ? -1 : 1;
      if (a.prefs.pinned && b.prefs.pinned) {
        return new Date(b.prefs.pinnedAt || 0) - new Date(a.prefs.pinnedAt || 0) || b.time - a.time;
      }
      return b.time - a.time;
    });

    // people I haven't talked to yet (not shown in the archived view)
    const contactRows = showArchived
      ? []
      : (contacts || [])
        .filter((c) => c?._id && !chatted.has(String(c._id)) && !sameId(c._id, myId))
        .filter((c) => !term || c.username?.toLowerCase().includes(term))
        .map((c) => ({
          kind: 'contact',
          key: `contact-${c._id}`,
          title: c.username || 'Unknown user',
          avatar: c.profilePicture || '/logo192.png',
          contact: c,
          prefs: prefsOf(null),
          time: 0,
        }));

    return { rows: [...visible, ...contactRows], archivedCount: archived.length };
  }, [liveConversations, contacts, user?._id, searchTerms, showArchived]);

  const changePref = async (conv, patch) => {
    setMenuFor(null);
    const result = await updatePreferences(conv._id, patch);
    if (!result.ok) toast.error(result.error);
  };

  const selectedId = selectedContact?._id;

  return (
    <div
      className={`w-full border-r h-screen flex flex-col ${isDark ? 'bg-[#111b21] border-gray-600' : 'bg-white border-gray-200'}`}
    >
      {/* Header */}
      <div className={`p-4 flex items-center justify-between ${isDark ? 'text-white' : 'text-gray-800'}`}>
        {showArchived ? (
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Back to chats" onClick={() => setShowArchived(false)}>
              <FaArrowLeft />
            </button>
            <h2 className="text-xl font-semibold">Archived</h2>
          </div>
        ) : (
          <h2 className="text-xl font-semibold">Chats</h2>
        )}

        <div className="flex items-center gap-2 relative">
          <button
            type="button"
            aria-label="Starred messages"
            title="Starred messages"
            onClick={() => setShowStarred(true)}
            className="p-2 rounded-full hover:bg-gray-500/20"
          >
            <FaStar />
          </button>

          <button
            type="button"
            aria-label="Start new chat"
            title="New group"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => setShowNewMenu((v) => !v)}
            className="p-2 bg-green-500 text-white rounded-full hover:bg-green-600 transition-colors"
          >
            <FaPlus />
          </button>

          {showNewMenu && (
            <div
              ref={newMenuRef}
              className={`absolute right-0 top-11 z-40 w-44 rounded-lg shadow-lg py-1 text-sm ${isDark ? 'bg-gray-700 text-white' : 'bg-white text-black'}`}
            >
              <button
                type="button"
                className={`flex items-center gap-3 w-full px-4 py-2 text-left ${isDark ? 'hover:bg-gray-600' : 'hover:bg-gray-100'}`}
                onClick={() => { setShowNewMenu(false); setShowCreateGroup(true); }}
              >
                <FaUsers /> New group
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Search bar */}
      <div className="px-2 pb-2">
        <div className="relative">
          <FaSearch
            className={`absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}
          />

          <input
            type="text"
            placeholder="Search or start new chat"
            className={`w-full pl-10 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 ${isDark
              ? 'bg-gray-800 text-white border-gray-700 placeholder-gray-500'
              : 'bg-gray-100 text-black border-gray-200 placeholder-gray-400'
              }`}
            value={searchTerms}
            onChange={(e) => setSearchTerms(e.target.value)}
          />
        </div>
      </div>

      {/* Chat list */}
      <div className="flex-1 overflow-y-auto">
        {!showArchived && !searchTerms && archivedCount > 0 && (
          <button
            type="button"
            onClick={() => setShowArchived(true)}
            className={`w-full p-3 flex items-center gap-4 text-left ${isDark ? 'text-gray-300 hover:bg-gray-800' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            <span className="w-12 flex justify-center"><FaArchive /></span>
            <span className="flex-1">Archived</span>
            <span className="text-xs">{archivedCount}</span>
          </button>
        )}

        {rows.map((row) => {
          const { conv, contact, prefs } = row;
          const isSelected = contact && String(selectedId) === String(contact._id);
          const lastMessage = conv?.lastMessage;
          const unreadCount = conv?.unreadCount || 0;

          const lastMessagePreview = lastMessage
            ? messagePreview(lastMessage, { myId: user?._id, isGroup: conv?.isGroup }) || 'No messages yet'
            : row.kind === 'contact' ? 'Tap to start chatting' : 'No messages yet';

          return (
            <motion.div
              key={row.key}
              onClick={() => contact && setSelectedContact(contact)}
              className={`group relative p-3 flex items-center cursor-pointer ${isDark
                ? isSelected ? 'bg-gray-700' : 'hover:bg-gray-800'
                : isSelected ? 'bg-gray-200' : 'hover:bg-gray-100'
                }`}
            >
              <img
                src={row.avatar}
                alt={row.title}
                className="w-12 h-12 rounded-full object-cover shrink-0"
              />

              {/* Right column: Top row (Name + Time) & Bottom row (Message + Badge) */}
              <div className="ml-3 flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className={`font-semibold truncate ${isDark ? 'text-white' : 'text-black'}`}>
                    {row.title}
                  </h2>

                  {lastMessage?.createdAt && (
                    <span className={`text-xs shrink-0 ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                      {formatTimestamp(lastMessage.createdAt)}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className={`text-sm truncate ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                    {lastMessagePreview}
                  </p>

                  <span className="flex items-center gap-1.5 shrink-0">
                    {prefs.muted && <FaBellSlash className="text-gray-400" size={12} title="Muted" />}
                    {prefs.pinned && <FaThumbtack className="text-gray-400" size={12} title="Pinned" />}
                    {unreadCount > 0 && (
                      <span
                        className={`text-xs font-semibold min-w-6 h-6 px-1.5 flex items-center justify-center rounded-full ${prefs.muted ? 'bg-gray-500 text-white' : 'bg-yellow-500 text-gray-900'}`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </span>
                </div>
              </div>

              {conv && (
                <div className="absolute right-2 top-2">
                  <button
                    type="button"
                    aria-label="Chat options"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuFor((id) => (id === conv._id ? null : conv._id));
                    }}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-full bg-black/10 text-gray-500"
                  >
                    <FaEllipsisV size={12} />
                  </button>

                  {menuFor === conv._id && (
                    <div
                      ref={rowMenuRef}
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute right-0 top-8 z-40 w-44 rounded-lg shadow-lg py-1 text-sm ${isDark ? 'bg-gray-700 text-white' : 'bg-white text-black'}`}
                    >
                      {[
                        [prefs.pinned ? 'Unpin chat' : 'Pin chat', { pinned: !prefs.pinned }],
                        [prefs.muted ? 'Unmute' : 'Mute notifications', { muted: !prefs.muted }],
                        [prefs.archived ? 'Unarchive chat' : 'Archive chat', { archived: !prefs.archived }],
                      ].map(([label, patch]) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => changePref(conv, patch)}
                          className={`w-full px-4 py-2 text-left ${isDark ? 'hover:bg-gray-600' : 'hover:bg-gray-100'}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          );
        })}

        {rows.length === 0 && (
          <p className={`p-4 text-center ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
            {showArchived ? 'No archived chats' : 'No contacts found'}
          </p>
        )}
      </div>

      {showCreateGroup && <CreateGroupModal onClose={() => setShowCreateGroup(false)} />}
      {showStarred && <StarredModal onClose={() => setShowStarred(false)} />}
    </div>
  );
};

export default ChatList;
