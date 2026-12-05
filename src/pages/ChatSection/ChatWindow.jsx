import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import useThemeStore from '../../store/themeStore';
import useUserStore from '../../store/useUserStore';
import { useChatStore } from '../../store/chatStore';
import useVideoCallStore from '../../store/videoCallStore';
import useGroupCallStore from '../../store/groupCallStore';
import useOutsideclick from '../../hooks/useOutSideClick';
import { isToday, isYesterday, format } from 'date-fns';
import whatsappImage from '../../images/whatsapp_image.png';
import {
  FaArrowLeft, FaEllipsisV, FaLock, FaVideo, FaPhoneAlt, FaTimes, FaSmile, FaPaperclip, FaImage, FaFile,
  FaPaperPlane, FaSearch, FaMicrophone, FaChevronUp, FaChevronDown, FaFileAlt, FaReply, FaEdit,
} from 'react-icons/fa';
import MessageBubble from './MessageBubble';
import VoiceRecorder from './VoiceRecorder';
import ForwardModal from './ForwardModal';
import MessageInfoModal from './MessageInfoModal';
import StarredModal from './StarredModal';
import ChatInfoPanel from './ChatInfoPanel';
import Modal from '../../components/Modal';
import EmojiPicker from 'emoji-picker-react';
import {
  DOCUMENT_ACCEPT, conversationAvatar, conversationTitle, formatFileSize, idOf, messagePreview,
  otherParticipantIds, prefsOf, sameId,
} from '../../utils/chatHelpers';

const MAX_FILE_BYTES = 50 * 1024 * 1024;

const isValidate = (date) => {
  return date instanceof Date && !isNaN(date);
};

const ChatWindow = ({ selectedContact, setSelectedContact }) => {
  const [message, setMessage] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [filePreview, setFilePreview] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);

  const [recording, setRecording] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [matchIndex, setMatchIndex] = useState(0);

  const [forwardTarget, setForwardTarget] = useState(null);
  const [infoTarget, setInfoTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showStarred, setShowStarred] = useState(false);
  const [showChatInfo, setShowChatInfo] = useState(false);

  const typingTimeoutRef = useRef(null);
  const messageEndRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const mediaInputRef = useRef(null);
  const documentInputRef = useRef(null);
  const textInputRef = useRef(null);
  const menuRef = useRef(null);
  const fileMenuRef = useRef(null);

  const { theme } = useThemeStore();
  const { user } = useUserStore();
  const isDark = theme === 'dark';

  const {
    messages,
    sendMessage,
    fetchMessages,
    fetchConversation,
    conversations,
    isUserTyping,
    getTypingUserIds,
    startTyping,
    stopTyping,
    getUserLastSeen,
    isUserOnline,
    deleteMessage,
    editMessage,
    toggleStar,
    addReaction,
    requestUserStatus,
    resetCurrentChat,
    updatePreferences,
  } = useChatStore();

  const isGroup = !!selectedContact?.isGroup;

  // The open conversation: a group is addressed by its own id; a 1:1 chat by the other user
  // (and must never match a group that merely contains that user).
  const currentConversation = conversations?.data?.find((conv) =>
    isGroup
      ? conv._id === selectedContact?._id
      : !conv.isGroup &&
      conv.participants?.some((participant) => String(idOf(participant)) === String(selectedContact?._id))
  );

  const currentConversationId = currentConversation?._id;
  const prefs = prefsOf(currentConversation);

  const title = currentConversation ? conversationTitle(currentConversation, user?._id) : selectedContact?.username;
  const avatar = currentConversation
    ? conversationAvatar(currentConversation, user?._id)
    : selectedContact?.profilePicture || '/logo192.png';

  // who should hear my typing pings
  const receiverIds = useMemo(
    () => (isGroup
      ? otherParticipantIds(currentConversation, user?._id)
      : selectedContact?._id ? [selectedContact._id] : []),
    [isGroup, currentConversation, selectedContact?._id, user?._id]
  );
  const receiverKey = receiverIds.join(',');

  const iBlocked = !isGroup && (user?.blocked || []).some((b) => sameId(b, selectedContact?._id));

  // Get online status and last seen (isUserOnline etc. read the store; this component re-renders on any store change)
  const online = isUserOnline(selectedContact?._id);
  const lastSeen = getUserLastSeen(selectedContact?._id);
  const isTyping = isGroup ? false : isUserTyping(selectedContact?._id);

  const typingNames = isGroup && currentConversationId
    ? getTypingUserIds(currentConversationId)
      .filter((id) => !sameId(id, user?._id))
      .map((id) => (currentConversation?.participants || []).find((p) => sameId(p, id))?.username)
      .filter(Boolean)
    : [];

  // Load the open chat. Keyed on the conversation *id*: depending on the whole `conversations`
  // object would re-download the thread on every incoming message.
  useEffect(() => {
    if (selectedContact?._id && currentConversationId) {
      fetchMessages(currentConversationId);
    } else {
      // no chat open, or a contact we haven't talked to yet
      resetCurrentChat();
    }
  }, [selectedContact?._id, currentConversationId, fetchMessages, resetCurrentChat]);

  // Switching chats discards drafts / modes that belong to the previous chat
  useEffect(() => {
    setReplyTo(null);
    setEditing(null);
    setSearchOpen(false);
    setSearchTerm("");
    setRecording(false);
    setShowMenu(false);
    setShowChatInfo(false);
    setMessage("");
    setSelectedFile(null);
    setFilePreview(null);
  }, [selectedContact?._id]);

  // Know whether the selected contact is online (gates the call buttons, shows "last seen")
  useEffect(() => {
    if (selectedContact?._id && !isGroup) requestUserStatus(selectedContact._id);
  }, [selectedContact?._id, isGroup, requestUserStatus]);

  useEffect(() => {
    fetchConversation();
  }, [fetchConversation]);

  useOutsideclick(menuRef, () => { if (showMenu) setShowMenu(false); });
  useOutsideclick(fileMenuRef, () => { if (showFileMenu) setShowFileMenu(false); });

  const scrollToBottom = () => {
    messageEndRef.current?.scrollIntoView({ behavior: "auto" });
  };

  useEffect(() => {
    if (!searchOpen) scrollToBottom();
  }, [messages, searchOpen]);

  // ---- in-chat search ----
  const term = searchTerm.trim().toLowerCase();
  const matches = useMemo(
    () => (term
      ? (messages || [])
        .filter((m) =>
          !m.deletedForEveryone && m.contentType !== 'system' &&
          ((m.content || '').toLowerCase().includes(term) || (m.fileName || '').toLowerCase().includes(term)))
        .map((m) => m._id)
      : []),
    [messages, term]
  );

  // newest match first whenever the search text changes
  useEffect(() => {
    setMatchIndex(Math.max(0, matches.length - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  const jumpTo = (messageId) => {
    document.getElementById(`msg-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  useEffect(() => {
    if (searchOpen && matches.length) jumpTo(matches[Math.min(matchIndex, matches.length - 1)]);
  }, [matchIndex, matches, searchOpen]);

  const stepMatch = (delta) => {
    if (!matches.length) return;
    setMatchIndex((i) => (i + delta + matches.length) % matches.length);
  };

  // ---- typing indicator ----
  useEffect(() => {
    if (!selectedContact || receiverIds.length === 0) return;

    if (!message.trim() || editing) {
      stopTyping(receiverIds);
      return;
    }

    startTyping(receiverIds);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      stopTyping(receiverIds);
    }, 2000);

    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
    // receiverKey stands in for the receiverIds array identity
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, editing, selectedContact?._id, receiverKey, startTyping, stopTyping]);

  const clearFile = () => {
    if (filePreview) URL.revokeObjectURL(filePreview);
    setSelectedFile(null);
    setFilePreview(null);
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // allow choosing the same file again
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error('Files can be at most 50 MB');
      return;
    }
    clearFile();
    setSelectedFile(file);
    setShowFileMenu(false);
    if (file.type.startsWith('image/') || file.type.startsWith("video/")) {
      setFilePreview(URL.createObjectURL(file));
    }
  };

  const buildForm = ({ content, file, duration }) => {
    const formData = new FormData();
    formData.append("senderId", user?._id);
    if (isGroup) formData.append("conversationId", selectedContact._id);
    else formData.append("receiverId", selectedContact?._id);

    if (content) formData.append("content", content);
    if (file) formData.append("media", file, file.name);
    if (duration) formData.append("duration", String(duration));
    if (replyTo?._id) formData.append("replyTo", replyTo._id);
    return formData;
  };

  const saveEdit = async () => {
    const text = message.trim();
    if (!text) return;
    if (text === editing.content) {
      setEditing(null);
      setMessage("");
      return;
    }
    try {
      await editMessage(editing._id, text);
      setEditing(null);
      setMessage("");
    } catch (error) {
      toast.error(error?.response?.data?.Message || "Could not edit the message");
    }
  };

  const handleSendMessage = async () => {
    if (editing) return saveEdit();
    if (!selectedContact) return;
    if (!message.trim() && !selectedFile) return;

    const draftText = message;
    const draftFile = selectedFile;
    const draftPreview = filePreview;
    const draftReply = replyTo;

    try {
      const formData = buildForm({ content: draftText.trim(), file: draftFile });

      // Clear the composer right away. Waiting for the server let a quick second Enter send the
      // same message twice; on failure the draft is restored below.
      setMessage("");
      setFilePreview(null);
      setSelectedFile(null);
      setShowFileMenu(false);
      setReplyTo(null);

      await sendMessage(formData, { replyTo: draftReply });
    } catch (error) {
      console.error("Failed to send message", error);
      toast.error(error?.response?.data?.Message || "Message not sent");
      setMessage(draftText);
      setSelectedFile(draftFile);
      setFilePreview(draftPreview);
      setReplyTo(draftReply);
    }
  };

  const handleVoiceSend = async (file, duration) => {
    setRecording(false);
    const draftReply = replyTo;
    try {
      const formData = buildForm({ file, duration });
      setReplyTo(null);
      await sendMessage(formData, { replyTo: draftReply, kind: 'voice', duration });
    } catch (error) {
      toast.error(error?.response?.data?.Message || "Voice message not sent");
      setReplyTo(draftReply);
    }
  };

  const renderDateSeparator = (date) => {
    if (!isValidate(date)) {
      return null;
    }

    let dateString;
    if (isToday(date)) {
      dateString = "Today";
    } else if (isYesterday(date)) {
      dateString = "Yesterday";
    } else {
      dateString = format(date, "EEEE, MMMM d");
    }

    return (
      <div className="flex justify-center my-4">
        <span
          className={`px-4 py-2 rounded-full text-sm ${isDark ? "bg-gray-700 text-gray-300" : "bg-gray-200 text-gray-600"}`}
        >
          {dateString}
        </span>
      </div>
    );
  };

  const groupedMessages = Array.isArray(messages)
    ? messages.reduce((acc, messageItem) => {
      if (!messageItem.createdAt) return acc;

      const date = new Date(messageItem.createdAt);

      if (isValidate(date)) {
        const dateString = format(date, "yyyy-MM-dd");

        if (!acc[dateString]) {
          acc[dateString] = [];
        }

        acc[dateString].push(messageItem);
      } else {
        console.error("Invalid date for message ", messageItem);
      }

      return acc;
    }, {})
    : {};

  const handleReaction = (messageId, emoji) => {
    addReaction(messageId, emoji);
  };

  const startReply = (msg) => {
    setEditing(null);
    setReplyTo(msg);
    textInputRef.current?.focus();
  };

  const startEdit = (msg) => {
    setReplyTo(null);
    clearFile();
    setEditing(msg);
    setMessage(msg.content || "");
    textInputRef.current?.focus();
  };

  const cancelEdit = () => {
    setEditing(null);
    setMessage("");
  };

  const handleStar = async (msg) => {
    try {
      await toggleStar(msg._id);
    } catch (error) {
      toast.error(error?.response?.data?.Message || "Could not update the star");
    }
  };

  const confirmDelete = async (scope) => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!(await deleteMessage(target._id, scope))) {
      toast.error("Could not delete the message");
    }
  };

  // ---- calls ----
  const callsBusy = () => {
    const { currentCall, incomingCall } = useVideoCallStore.getState();
    if (currentCall || incomingCall || useGroupCallStore.getState().call) {
      toast.info("Finish your current call first");
      return true;
    }
    return false;
  };

  const handleCall = (callType) => {
    if (!selectedContact || callsBusy()) return;

    if (isGroup) {
      if (!currentConversation) return;
      useGroupCallStore.getState().startCall(currentConversation, callType);
      return;
    }

    if (iBlocked) {
      toast.error("Unblock this contact to call them");
      return;
    }
    if (!online) {
      toast.info("User is offline. Cannot start a call.");
      return;
    }

    const { initiateCall } = useVideoCallStore.getState();

    // initiateCall is registered by VideoCallManager; guard in case it hasn't mounted yet
    if (typeof initiateCall !== "function") {
      toast.info("Calling is still starting up. Please try again in a moment.");
      return;
    }

    initiateCall({
      receiverId: selectedContact?._id,
      receiverName: selectedContact?.username,
      callType,
      receiverAvatar: selectedContact?.profilePicture,
    });
  };

  const setPref = async (patch, doneText) => {
    setShowMenu(false);
    if (!currentConversation) return;
    const result = await updatePreferences(currentConversation._id, patch);
    if (!result.ok) toast.error(result.error);
    else if (doneText) toast.success(doneText);
  };

  const unblock = async () => {
    try {
      await useChatStore.getState().unblockUser(selectedContact._id);
      toast.success(`${selectedContact.username} unblocked`);
    } catch (error) {
      toast.error(error?.response?.data?.Message || "Could not unblock");
    }
  };

  if (!selectedContact) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center mx-auto h-screen text-center">
        <div className="max-w-md">
          <img src={whatsappImage} alt="chat-app" className="w-full h-auto" />
          <h2
            className={`text-3xl font-semibold mb-4 ${isDark ? "text-white" : "text-black"}`}
          >
            Select a conversation to start chatting
          </h2>
          <p className={`${isDark ? "text-gray-400" : "text-gray-600"} mb-6`}>
            Choose a contact from the list on the left to begin messaging
          </p>

          <p
            className={`${isDark ? "text-gray-400" : "text-gray-600"} text-sm mt-8 flex items-center justify-center gap-2`}
          >
            <FaLock className="h-4 w-4" />
            Your personal messages are end-to-end encrypted
          </p>
        </div>
      </div>
    );
  }

  const memberNames = isGroup
    ? (currentConversation?.participants || [])
      .map((p) => (sameId(p, user?._id) ? "You" : p.username))
      .filter(Boolean)
      .join(", ")
    : "";

  const menuItem = `flex items-center w-full px-4 py-2 text-left ${isDark ? "hover:bg-gray-600" : "hover:bg-gray-100"}`;
  const hasDraft = !!message.trim() || !!selectedFile;
  const deleteIsMine = deleteTarget && sameId(deleteTarget.sender, user?._id) && !deleteTarget.deletedForEveryone
    && !String(deleteTarget._id).startsWith("temp-");

  return (
    <>
      <div className="flex-1 h-screen w-full flex flex-col">
        {/* Header */}
        <div
          className={`p-4 ${isDark ? "bg-[#303430] text-white" : "bg-[rgb(239,242,245)] text-gray-600"} flex items-center`}
        >
          <button className="mr-2 focus:outline-none" aria-label="Back" onClick={() => setSelectedContact(null)}>
            <FaArrowLeft className="h-6 w-6" />
          </button>

          <button type="button" className="flex items-center flex-grow min-w-0 text-left focus:outline-none" onClick={() => setShowChatInfo(true)}>
            <img src={avatar} alt={title} className="w-10 h-10 rounded-full object-cover shrink-0" />

            <div className="ml-3 min-w-0">
              <h2 className="truncate">{title}</h2>
              {isTyping ? (
                <div className="text-sm text-green-500">Typing...</div>
              ) : typingNames.length > 0 ? (
                <div className="text-sm text-green-500 truncate">
                  {typingNames.join(", ")} {typingNames.length > 1 ? "are" : "is"} typing...
                </div>
              ) : (
                <p className={`text-sm truncate ${isDark ? "text-gray-400" : "text-gray-500"}`}>
                  {isGroup
                    ? memberNames
                    : online
                      ? "Online"
                      : lastSeen
                        ? `Last seen ${format(new Date(lastSeen), "HH:mm")}`
                        : "Offline"}
                </p>
              )}
            </div>
          </button>

          <div className="flex items-center space-x-4 relative">
            <button className="focus:outline-none" aria-label="Voice call" onClick={() => handleCall("audio")}
              title={isGroup ? "Start group voice call" : online ? "Start voice call" : "User is offline"}>
              <FaPhoneAlt className="h-5 w-5 text-green-500 hover:text-green-600" />
            </button>
            <button className="focus:outline-none" aria-label="Video call" onClick={() => handleCall("video")}
              title={isGroup ? "Start group video call" : online ? "Start video call" : "User is offline"}>
              <FaVideo className="h-5 w-5 text-green-500 hover:text-green-600" />
            </button>
            <button className="focus:outline-none" aria-label="Search in chat" onClick={() => setSearchOpen((v) => !v)}>
              <FaSearch className="h-5 w-5" />
            </button>
            {/* mousedown is stopped so the outside-click handler doesn't close the menu just before this click reopens it */}
            <button className="focus:outline-none" aria-label="Menu" onMouseDown={(e) => e.stopPropagation()} onClick={() => setShowMenu((v) => !v)}>
              <FaEllipsisV className="h-5 w-5" />
            </button>

            {showMenu && (
              <div
                ref={menuRef}
                className={`absolute right-0 top-8 z-50 w-56 rounded-lg shadow-lg py-1 text-sm ${isDark ? "bg-gray-700 text-white" : "bg-white text-black"}`}
              >
                <button className={menuItem} onClick={() => { setShowMenu(false); setShowChatInfo(true); }}>
                  {isGroup ? "Group info" : "Contact info"}
                </button>
                <button className={menuItem} onClick={() => { setShowMenu(false); setShowStarred(true); }}>
                  Starred messages
                </button>
                {currentConversation && (
                  <>
                    <button className={menuItem} onClick={() => setPref({ muted: !prefs.muted }, prefs.muted ? "Notifications on" : "Chat muted")}>
                      {prefs.muted ? "Unmute notifications" : "Mute notifications"}
                    </button>
                    <button className={menuItem} onClick={() => setPref({ pinned: !prefs.pinned })}>
                      {prefs.pinned ? "Unpin chat" : "Pin chat"}
                    </button>
                    <button
                      className={menuItem}
                      onClick={async () => {
                        await setPref({ archived: !prefs.archived }, prefs.archived ? "Chat unarchived" : "Chat archived");
                        if (!prefs.archived) setSelectedContact(null);
                      }}
                    >
                      {prefs.archived ? "Unarchive chat" : "Archive chat"}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* In-chat search */}
        {searchOpen && (
          <div className={`px-4 py-2 flex items-center gap-2 ${isDark ? "bg-[#202c33] text-white" : "bg-white text-black"} border-b border-gray-500/30`}>
            <FaSearch className="opacity-60" />
            <input
              autoFocus
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") stepMatch(e.shiftKey ? 1 : -1);
                if (e.key === "Escape") { setSearchOpen(false); setSearchTerm(""); }
              }}
              placeholder="Search in this chat"
              className="flex-1 bg-transparent focus:outline-none"
            />
            {term && (
              <span className="text-xs opacity-70 whitespace-nowrap">
                {matches.length ? `${Math.min(matchIndex, matches.length - 1) + 1} of ${matches.length}` : "No results"}
              </span>
            )}
            <button type="button" aria-label="Previous match" onClick={() => stepMatch(-1)} disabled={!matches.length}><FaChevronUp /></button>
            <button type="button" aria-label="Next match" onClick={() => stepMatch(1)} disabled={!matches.length}><FaChevronDown /></button>
            <button type="button" aria-label="Close search" onClick={() => { setSearchOpen(false); setSearchTerm(""); }}><FaTimes /></button>
          </div>
        )}

        {/* Message List */}
        <div className={`flex-1 p-4 overflow-y-auto flex flex-col ${isDark ? 'bg-[#191a1a]' : 'bg-[rgb(241,236,229)]'}`}>
          {Object.entries(groupedMessages).map(([date, msgs]) => (
            <React.Fragment key={date}>
              {renderDateSeparator(new Date(date))}

              {/* `messages` only ever holds the open chat (the store clears it when you switch) */}
              {msgs.map((msg) => (
                <MessageBubble
                  key={msg._id || msg.tempId}
                  message={msg}
                  theme={theme}
                  currentUser={user}
                  isGroup={isGroup}
                  highlight={searchOpen ? searchTerm : ""}
                  onReact={handleReaction}
                  onReply={startReply}
                  onForward={setForwardTarget}
                  onStar={handleStar}
                  onEdit={startEdit}
                  onInfo={setInfoTarget}
                  onDelete={setDeleteTarget}
                  onJumpTo={jumpTo}
                />
              ))}
            </React.Fragment>
          ))}
          <div ref={messageEndRef} />
        </div>

        {/* Reply / edit banner */}
        {(replyTo || editing) && (
          <div className={`px-4 py-2 flex items-center gap-3 border-t border-gray-500/30 ${isDark ? "bg-[#202c33] text-white" : "bg-gray-100 text-black"}`}>
            {editing ? <FaEdit className="text-green-500" /> : <FaReply className="text-green-500" />}
            <div className="flex-1 min-w-0 border-l-4 border-green-500 pl-2">
              <p className="text-xs font-semibold text-green-500">
                {editing ? "Editing message" : sameId(replyTo.sender, user?._id) ? "You" : replyTo.sender?.username || "Unknown"}
              </p>
              <p className="text-sm opacity-70 truncate">{messagePreview(editing || replyTo)}</p>
            </div>
            <button type="button" aria-label="Cancel" onClick={editing ? cancelEdit : () => setReplyTo(null)}>
              <FaTimes />
            </button>
          </div>
        )}

        {/* Selected file preview */}
        {selectedFile && (
          <div className="relative p-2 bg-gray-100 dark:bg-gray-800 border-t dark:border-gray-700">
            {filePreview && selectedFile.type.startsWith("video/") ? (
              <video src={filePreview} controls className="w-80 object-cover rounded shadow-lg mx-auto" />
            ) : filePreview ? (
              <img src={filePreview} alt="file-preview" className="w-80 object-cover rounded shadow-lg mx-auto" />
            ) : (
              <div className="flex items-center gap-3 w-80 mx-auto p-3 rounded bg-white text-black shadow">
                <FaFileAlt className="text-3xl text-blue-500 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate font-medium">{selectedFile.name}</p>
                  <p className="text-xs opacity-60">{formatFileSize(selectedFile.size)}</p>
                </div>
              </div>
            )}
            <button
              type="button"
              aria-label="Remove file"
              onClick={clearFile}
              className="absolute top-3 right-3 bg-red-500 hover:bg-red-600 text-white rounded-full p-1"
            >
              <FaTimes className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Composer */}
        {iBlocked ? (
          <div className={`p-4 text-center ${isDark ? 'bg-[#303430] text-gray-300' : 'bg-white text-gray-600'}`}>
            You blocked {selectedContact.username}.{" "}
            <button type="button" onClick={unblock} className="text-green-500 underline">Unblock</button> to send messages.
          </div>
        ) : (
          <div className={`p-4 ${isDark ? 'bg-[#303430]' : 'bg-white'} flex items-center space-x-2 relative`}>
            {recording ? (
              <VoiceRecorder
                theme={theme}
                onSend={handleVoiceSend}
                onCancel={(error) => {
                  setRecording(false);
                  if (error) toast.error(error.message || "Could not record");
                }}
              />
            ) : (
              <>
                <button type="button" aria-label="Emoji" className="focus:outline-none" onClick={() => setShowEmojiPicker(!showEmojiPicker)}>
                  <FaSmile className={`h-6 w-6 ${isDark ? 'text-gray-400' : 'text-gray-500'}`} />
                </button>

                {showEmojiPicker && (
                  <div ref={emojiPickerRef} className="absolute left-0 bottom-16 z-50">
                    <EmojiPicker
                      onEmojiClick={(emojiObject) => {
                        setMessage((prev) => prev + emojiObject.emoji)
                        setShowEmojiPicker(false)
                      }}
                      theme={theme}
                    />
                  </div>
                )}

                {!editing && (
                  <div className="relative" ref={fileMenuRef}>
                    <button type="button" aria-label="Attach" className="focus:outline-none" onClick={() => setShowFileMenu(!showFileMenu)}>
                      <FaPaperclip className={`h-6 w-6 ${isDark ? "text-gray-400" : "text-gray-500"} mt-2`} />
                    </button>

                    <input type="file" ref={mediaInputRef} onChange={handleFileChange} accept="image/*,video/*" className="hidden" />
                    <input type="file" ref={documentInputRef} onChange={handleFileChange} accept={DOCUMENT_ACCEPT} className="hidden" />

                    {showFileMenu && (
                      <div className={`absolute bottom-full left-0 mb-2 ${isDark ? "bg-gray-700 text-white" : "bg-white"} rounded-lg shadow-lg whitespace-nowrap`}>
                        <button
                          type="button"
                          onClick={() => mediaInputRef.current.click()}
                          className={`flex items-center px-4 py-2 w-full transition-colors ${isDark ? "hover:bg-gray-500" : "hover:bg-gray-100"}`}
                        >
                          <FaImage className="mr-2" /> Photos &amp; videos
                        </button>
                        <button
                          type="button"
                          onClick={() => documentInputRef.current.click()}
                          className={`flex items-center px-4 py-2 w-full transition-colors ${isDark ? "hover:bg-gray-500" : "hover:bg-gray-100"}`}
                        >
                          <FaFile className="mr-2" /> Document
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <input
                  ref={textInputRef}
                  type="text"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      handleSendMessage();
                    }
                    if (e.key === "Escape") {
                      if (editing) cancelEdit();
                      else if (replyTo) setReplyTo(null);
                    }
                  }}
                  placeholder="Type a message"
                  className={`flex-grow px-0 py-2 border rounded-full focus:outline-none focus:ring-2 focus:ring-green-500
     ${isDark ? "bg-gray-700 text-white border-gray-600" : "bg-white text-black border-gray-300"}
     `}
                />

                {hasDraft || editing ? (
                  <button type="button" aria-label="Send" onClick={handleSendMessage} className="focus:outline-none">
                    <FaPaperPlane className="h-6 w-6 text-green-500" />
                  </button>
                ) : (
                  <button type="button" aria-label="Record voice message" onClick={() => setRecording(true)} className="focus:outline-none">
                    <FaMicrophone className="h-6 w-6 text-green-500" />
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {forwardTarget && <ForwardModal message={forwardTarget} onClose={() => setForwardTarget(null)} />}
      {infoTarget && <MessageInfoModal message={infoTarget} onClose={() => setInfoTarget(null)} />}
      {showStarred && <StarredModal onClose={() => setShowStarred(false)} />}
      {showChatInfo && (
        <ChatInfoPanel contact={selectedContact} conversation={currentConversation} onClose={() => setShowChatInfo(false)} />
      )}

      {deleteTarget && (
        <Modal title="Delete message?" onClose={() => setDeleteTarget(null)} width="max-w-sm">
          <div className="flex flex-col gap-2 items-stretch">
            {deleteIsMine && (
              <button type="button" onClick={() => confirmDelete("everyone")} className="px-4 py-2 rounded text-red-500 hover:bg-red-500/10 text-left">
                Delete for everyone
              </button>
            )}
            <button type="button" onClick={() => confirmDelete("me")} className="px-4 py-2 rounded text-red-500 hover:bg-red-500/10 text-left">
              Delete for me
            </button>
            <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded hover:bg-gray-500/20 text-left">
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};

export default ChatWindow;
