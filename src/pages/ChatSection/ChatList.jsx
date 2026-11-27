import React, { useState } from 'react';
import useLayoutStore from '../../store/layoutStore';
import userThemeStore from '../../store/themeStore';
import { FaSearch, FaPlus } from 'react-icons/fa';
import { motion } from 'framer-motion';
import formatTimestamp from '../../utils/formatTime';
import useUserStore from '../../store/useUserStore';

const ChatList = ({ contacts = [] }) => {
  const setSelectedContact = useLayoutStore((state) => state.setSelectedContact);
  const selectedContact = useLayoutStore((state) => state.selectedContact);

  const { theme } = userThemeStore();
  const { user } = useUserStore();
  const [searchTerms, setSearchTerms] = useState('');

  const isDark = theme === 'dark';

  const filteredContacts = (contacts || []).filter((contact) =>
    contact?.username?.toLowerCase().includes(searchTerms.trim().toLowerCase())
  );

  return (
    <div
      className={`w-full border-r h-screen flex flex-col ${
        isDark ? 'bg-[#111b21] border-gray-600' : 'bg-white border-gray-200'
      }`}
    >
      {/* Header */}
      <div
        className={`p-4 flex items-center justify-between ${
          isDark ? 'text-white' : 'text-gray-800'
        }`}
      >
        <h2 className="text-xl font-semibold">Chats</h2>

        <button
          type="button"
          aria-label="Start new chat"
          className="p-2 bg-green-500 text-white rounded-full hover:bg-green-600 transition-colors"
        >
          <FaPlus />
        </button>
      </div>

      {/* Search bar */}
      <div className="px-2 pb-2">
        <div className="relative">
          <FaSearch
            className={`absolute left-3 top-1/2 -translate-y-1/2 ${
              isDark ? 'text-gray-400' : 'text-gray-600'
            }`}
          />

          <input
            type="text"
            placeholder="Search or start new chat"
            className={`w-full pl-10 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 ${
              isDark
                ? 'bg-gray-800 text-white border-gray-700 placeholder-gray-500'
                : 'bg-gray-100 text-black border-gray-200 placeholder-gray-400'
            }`}
            value={searchTerms}
            onChange={(e) => setSearchTerms(e.target.value)}
          />
        </div>
      </div>

      {/* Contact list */}
      <div className="flex-1 overflow-y-auto">
        {filteredContacts.map((contact, index) => {
          const isSelected = selectedContact?._id === contact?._id;
          const conversation = contact?.conversation;
          const lastMessage = conversation?.lastMessage;
          const unreadCount = conversation?.unreadCount || 0;

          const showUnreadBadge = Boolean(
            user?._id &&
              unreadCount > 0 &&
              lastMessage?.receiver &&
              String(lastMessage.receiver) === String(user._id)
          );

          return (
            <motion.div
              key={contact?._id || `contact-${index}`}
              onClick={() => setSelectedContact(contact)}
              className={`p-3 flex items-center cursor-pointer ${
                isDark
                  ? isSelected
                    ? 'bg-gray-700'
                    : 'hover:bg-gray-800'
                  : isSelected
                  ? 'bg-gray-200'
                  : 'hover:bg-gray-100'
              }`}
            >
              <img
                src={contact?.profilePicture || '/default-avatar.png'}
                alt={contact?.username || 'User'}
                className="w-12 h-12 rounded-full object-cover shrink-0"
              />

              {/* Right column: Top row (Name + Time) & Bottom row (Message + Badge) */}
              <div className="ml-3 flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <h2
                    className={`font-semibold truncate ${
                      isDark ? 'text-white' : 'text-black'
                    }`}
                  >
                    {contact?.username || 'Unknown user'}
                  </h2>

                  {lastMessage?.createdAt && (
                    <span
                      className={`text-xs shrink-0 ${
                        isDark ? 'text-gray-400' : 'text-gray-500'
                      }`}
                    >
                      {formatTimestamp(lastMessage.createdAt)}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex items-center justify-between gap-2">
                  <p
                    className={`text-sm truncate ${
                      isDark ? 'text-gray-400' : 'text-gray-500'
                    }`}
                  >
                    {lastMessage?.content || 'No messages yet'}
                  </p>

                  {showUnreadBadge && (
                    <span className="text-xs font-semibold min-w-6 h-6 px-1.5 flex items-center justify-center bg-yellow-500 text-gray-900 rounded-full shrink-0">
                      {unreadCount}
                    </span>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}

        {filteredContacts.length === 0 && (
          <p
            className={`p-4 text-center ${
              isDark ? 'text-gray-400' : 'text-gray-500'
            }`}
          >
            No contacts found
          </p>
        )}
      </div>
    </div>
  );
};

export default ChatList;