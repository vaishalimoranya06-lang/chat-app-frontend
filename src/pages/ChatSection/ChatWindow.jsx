import React, { useEffect, useRef, useState } from 'react';
import useThemeStore from '../../store/themeStore';
import useUserStore from '../../store/useUserStore';
import { useChatStore } from '../../store/chatStore';
import { isToday, isYesterday, format } from 'date-fns';
import whatsappImage from '../../images/whatsapp_image.png';
import { FaArrowLeft, FaEllipsisV, FaLock, FaVideo, FaTimes, FaSmile, FaPaperclip, FaImage, FaFile, FaPaperPlane } from 'react-icons/fa';
import MessageBubble from './MessageBubble';

import EmojiPicker from 'emoji-picker-react';
import useVideoCallStore from '../../store/videoCallStore';
import { getsocket } from '../../services/chat.services';
import VideoCallManager from '../VideoCall/VideoCallManager';

const isValidate = (date) => {
  return date instanceof Date && !isNaN(date);
};

const ChatWindow = ({ selectedContact, setSelectedContact }) => {
  const [message, setMessage] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [filePreview, setFilePreview] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);

  const typingTimeoutRef = useRef(null);
  const messageEndRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const fileInputRef = useRef(null);

  const { theme } = useThemeStore();
  const { user } = useUserStore();
  const socket = getsocket();

  const {
    messages,
    loading,
    sendMessage,
    receiveMessage,
    fetchMessages,
    fetchConversation,
    conversations,
    isUserTyping,
    startTyping,
    stopTyping,
    getUserLastSeen,
    isUserOnline,
    cleanup,
    deleteMessage,
    addReaction,
  } = useChatStore();

  const currentConversation = conversations?.data?.find((conv) =>
    conv.participants?.some(
      (participant) =>
        (typeof participant === "object" ? participant._id : participant) ===
        selectedContact?._id
    )
  );

  const currentConversationId = currentConversation?._id;

  // Get online status and last seen
  const online = isUserOnline(selectedContact?._id);
  const lastSeen = getUserLastSeen(selectedContact?._id);
  const isTyping = isUserTyping(selectedContact?._id);

  useEffect(() => {
    if (selectedContact?._id && conversations?.data?.length > 0) {
      const conversation = conversations?.data?.find((conv) =>
        conv.participants.some(
          (participant) => participant._id === selectedContact?._id
        )
      );

      if (conversation?._id) {
        fetchMessages(conversation._id);
      }
    }
  }, [selectedContact, conversations, fetchMessages]);

  useEffect(() => {
    fetchConversation();
  }, [fetchConversation]);

  const scrollToBottom = () => {
    messageEndRef.current?.scrollIntoView({ behavior: "auto" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    if (!selectedContact) return;

    if (!message.trim()) {
      stopTyping(selectedContact._id);
      return;
    }

    startTyping(selectedContact._id);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      stopTyping(selectedContact._id);
    }, 2000);

    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, [message, selectedContact, startTyping, stopTyping]);

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setSelectedFile(file);
      setShowFileMenu(false);
      if (file.type.startsWith('image/') || file.type.startsWith("video/")) {
        setFilePreview(URL.createObjectURL(file));
      }
    }
  };

  const handleSendMessage = async () => {
    if (!selectedContact) return;

    try {
      const formData = new FormData();
      formData.append("senderId", user?._id);
      formData.append("receiverId", selectedContact?._id);

      const status = online ? "delivered" : "send";
      formData.append("messageStatus", status);

      if (message.trim()) {
        formData.append("content", message.trim());
      }

      if (selectedFile) {
        formData.append("media", selectedFile, selectedFile.name);
      }

      if (!message.trim() && !selectedFile) return;

      await sendMessage(formData);

      // Clear state 
      setMessage("");
      setFilePreview(null);
      setSelectedFile(null);
      setShowFileMenu(false);
    } catch (error) {
      console.error("Failed to send message", error);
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
          className={`px-4 py-2 rounded-full text-sm ${theme === 'dark' ? "bg-gray-700 text-gray-300" : "bg-gray-200 text-gray-600"
            }`}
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
   

  const handleVideoCall = () => {
    if(selectedContact && online) {
  const { initiateCall } = useVideoCallStore.getState();


      const avatar = selectedContact?.profilePicture;

      initiateCall(
        selectedContact?._id,
        selectedContact?.username,
        "video",
        avatar
      );
    }else{
      alert("User is offline. Cannot initiate a video call.");
    }
  };


  if (!selectedContact) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center mx-auto h-screen text-center">
        <div className="max-w-md">
          <img src={whatsappImage} alt="chat-app" className="w-full h-auto" />
          <h2
            className={`text-3xl font-semibold mb-4 ${theme === 'dark' ? "text-white" : "text-black"
              }`}
          >
            Select a conversation to start chatting
          </h2>
          <p className={`${theme === 'dark' ? "text-gray-400" : "text-gray-600"} mb-6`}>
            Choose a contact from the list on the left to begin messaging
          </p>

          <p
            className={`${theme === 'dark' ? "text-gray-400" : "text-gray-600"
              } text-sm mt-8 flex items-center justify-center gap-2`}
          >
            <FaLock className="h-4 w-4" />
            Your personal messages are end-to-end encrypted
          </p>
        </div>
      </div>
    );
  }

  return (
     <>
    <div className="flex-1 h-screen w-full flex flex-col">
      {/* Header */}
      <div
        className={`p-4 ${theme === 'dark' ? "bg-[#303430] text-white" : "bg-[rgb(239,242,245)] text-gray-600"
          } flex items-center`}
      >
        <button className="mr-2 focus:outline-none" onClick={() => setSelectedContact(null)}>
          <FaArrowLeft className="h-6 w-6" />
        </button>

        <img
          src={selectedContact?.profilePicture}
          alt={selectedContact?.username}
          className="w-10 h-10 rounded-full"
        />

        <div className="ml-3 flex-grow">
          <h2>{selectedContact?.username}</h2>
          {isTyping ? (
            <div className="text-sm text-green-500">Typing...</div>
          ) : (
            <p className={`text-sm ${theme === 'dark' ? "text-gray-400" : "text-gray-500"}`}>
              {online
                ? "Online"
                : lastSeen
                  ? `Last seen ${format(new Date(lastSeen), "HH:mm")}`
                  : "Offline"}
            </p>
          )}
        </div>

        <div className="flex items-center space-x-4">
          <button className="focus:outline-none" onClick={handleVideoCall} title={online ? "Start Video Call" : "User is offline"}>
            <FaVideo className="h-5 w-5 text-green-500 hover:text-green-600" />
          </button>
          <button className="focus:outline-none">
            <FaEllipsisV className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Message List */}
      <div className={`flex-1 p-4 overflow-y-auto flex flex-col ${theme === 'dark' ? 'bg-[#191a1a]' : 'bg-[rgb(241,236,229)]'
        }`}>
        {Object.entries(groupedMessages).map(([date, msgs]) => (
          <React.Fragment key={date}>
            {renderDateSeparator(new Date(date))}

            {msgs
              .filter((msg) => {
                const conversationId =
                  typeof msg.conversation === "object"
                    ? msg.conversation?._id
                    : msg.conversation;

                return conversationId === currentConversationId;
              })
              .map((msg) => (
                <MessageBubble
                  key={msg._id || msg.tempId}
                  message={msg}
                  theme={theme}
                  currentUser={user}
                  onReact={handleReaction}
                  deleteMessage={deleteMessage}
                />
              ))}
          </React.Fragment>
        ))}
        <div ref={messageEndRef} />
      </div>

      {/* Media Preview Box */}
      {filePreview && (
        <div className="relative p-2 bg-gray-100 dark:bg-gray-800 border-t dark:border-gray-700">
          {selectedFile?.type.startsWith("video/") ? (
            <video
            src={filePreview}
            controls
            className="w-80 object-cover rounded shadow-lg mx-auto"
            />
          ) : (
          <img
            src={filePreview}
            alt="file-preview"
            className="w-80 object-cover rounded shadow-lg mx-auto"
          /> 
          )}
          <button
            onClick={() => {
              setSelectedFile(null);
              setFilePreview(null);
            }}
            className="absolute top-3 right-3 bg-red-500 hover:bg-red-600 text-white rounded-full p-1"
          >
            <FaTimes className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className={`p-4 ${theme === 'dark' ? 'bg-[#303430]' : 'bg-white'} flex items-center space-x-2 relative`}>
        <button
          className="focus:outline-none"
          onClick={() => setShowEmojiPicker(!showEmojiPicker)}
        >
          <FaSmile
            className={`h-6 w-6 ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}
          />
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
        <div className="relative">
          <button
            className="focus:outline-none"
            onClick={() => setShowFileMenu(!showFileMenu)}
          >
            <FaPaperclip className={`h-6 w-6 ${theme === 'dark' ? "text-gray-400" : "text-gray-500"} mt-2`} />

          </button>

          {showFileMenu && (
            <div className={`absolute bottom-full left-0 mb-2${theme === 'dark' ? "bg-gray-700" : "bg-white"} rounded-lg shadow-lg`}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/*,video/*"
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current.click()}
                className={`flex items-center px-4 py-2 w-full transition-colors ${theme === "dark" ? "hover:bg-gray-500" : "hover:bg-gray-100"
                  }`}
              >
                <FaImage className="mr-2" /> Image/video
              </button>

              <button
                onClick={() => fileInputRef.current.click()}
                className={`flex items-center px-4 py-2 w-full transition-colors ${theme === "dark" ? "hover:bg-gray-500" : "hover:bg-gray-100"
                  }`}
              >
                <FaFile className="mr-2" /> Documents
              </button>
            </div>
          )}
        </div>


        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyPress={(e) => {
            if (e.key === "Enter") {
              handleSendMessage();
            }
          }}
          placeholder="Type a message"
          className={`flex-grow px-0 py-2 border rounded-full focus:outline-none focus:ring-2 focus:ring-green-500
     ${theme === "dark"
              ? "bg-gray-700 text-white border-gray-600"
              : "bg-white text-black border-gray-300"
            }
     `}
        />
        <button onClick={handleSendMessage} className="focus:outline-none">
          <FaPaperPlane className="h-6 w-6 text-green-500" />
        </button>
      </div>
    </div>

    <VideoCallManager socket={socket} />  
    </>
  );
};

export default ChatWindow;