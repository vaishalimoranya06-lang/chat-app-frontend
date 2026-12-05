import { format } from 'date-fns';
import React, { useRef, useState } from 'react';
import {
  FaBan, FaCheck, FaCheckDouble, FaEdit, FaFileAlt, FaInfoCircle, FaPlus, FaRegCopy, FaRegStar,
  FaReply, FaShare, FaSmile, FaStar, FaTrash,
} from 'react-icons/fa';
import { HiDotsVertical } from 'react-icons/hi';
import useOutsideclick from '../../hooks/useOutSideClick';
import EmojiPicker from "emoji-picker-react";
import { RxCross2 } from "react-icons/rx"
import {
  canEditMessage, formatDuration, formatFileSize, messagePreview, sameId,
} from '../../utils/chatHelpers';

const URL_REGEX = /(https?:\/\/[^\s<>"']+)/gi;
const NAME_COLORS = ['text-pink-500', 'text-orange-500', 'text-teal-500', 'text-purple-500', 'text-blue-500', 'text-red-500', 'text-lime-600'];

const colorForUser = (id) => {
  const s = String(id || '');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return NAME_COLORS[h % NAME_COLORS.length];
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Text with clickable links and highlighted search matches (links open in a new tab, never as HTML)
export const renderText = (content, highlight) => {
  if (!content) return null;
  const term = (highlight || '').trim();
  const highlighter = term ? new RegExp(`(${escapeRegex(term)})`, 'ig') : null;

  const withHighlight = (text, keyPrefix) =>
    highlighter
      ? text.split(highlighter).map((part, i) =>
        part.toLowerCase() === term.toLowerCase()
          ? <mark key={`${keyPrefix}-${i}`} className="bg-yellow-300 text-black rounded px-0.5">{part}</mark>
          : part)
      : text;

  return content.split(URL_REGEX).map((part, i) =>
    /^https?:\/\//i.test(part)
      ? (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-500 underline break-all"
        >
          {withHighlight(part, i)}
        </a>
      )
      : <React.Fragment key={i}>{withHighlight(part, i)}</React.Fragment>
  );
};

function LinkPreviewCard({ preview, isDark }) {
  if (!preview?.url) return null;
  let host = '';
  try { host = new URL(preview.url).hostname; } catch (_) { /* ignore */ }

  return (
    <a
      href={preview.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`block mb-1 rounded-lg overflow-hidden border-l-4 border-green-500 ${isDark ? 'bg-black/20' : 'bg-black/5'}`}
    >
      {preview.image && (
        <img src={preview.image} alt="" className="w-full max-h-40 object-cover" loading="lazy" />
      )}
      <div className="px-2 py-1.5 text-sm">
        {preview.title && <p className="font-semibold line-clamp-2">{preview.title}</p>}
        {preview.description && <p className="opacity-70 text-xs line-clamp-2">{preview.description}</p>}
        <p className="opacity-50 text-xs">{host}</p>
      </div>
    </a>
  );
}

function MessageBubble({
  message, theme, onReact, currentUser, isGroup = false, highlight = '',
  onReply, onForward, onStar, onEdit, onInfo, onDelete, onJumpTo,
}) {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [showReactions, setShowReaction] = useState(false)
  const messageRef = useRef(null)

  const [showOptions, setShowOptions] = useState(false)
  const optionRef = useRef(null)

  const emojiPickerRef = useRef(null)
  const reactionsMenuRef = useRef(null)

  const isDark = theme === 'dark';
  const isUserMessage = sameId(message.sender, currentUser?._id);
  const deleted = !!message.deletedForEveryone;
  const pending = String(message._id).startsWith('temp-');

  useOutsideclick(emojiPickerRef, () => { if (showEmojiPicker) setShowEmojiPicker(false) })
  useOutsideclick(reactionsMenuRef, () => { if (showReactions) setShowReaction(false) })
  useOutsideclick(optionRef, () => { if (showOptions) setShowOptions(false) })

  // "Alice added Bob", "You created the group" ...
  if (message.contentType === 'system') {
    return (
      <div id={`msg-${message._id}`} className="flex justify-center my-2">
        <span className={`px-3 py-1 rounded-lg text-xs text-center max-w-[80%] ${isDark ? 'bg-[#182229] text-gray-300' : 'bg-[#e1f2fb] text-gray-600'}`}>
          {message.content}
        </span>
      </div>
    );
  }

  const bubbleClass = `flex w-full mb-2 ${isUserMessage ? 'justify-end' : 'justify-start'}`;

  const bubbleContentClass = `relative group rounded-lg px-3 py-2 break-words max-w-[75%] min-w-[130px] ${isUserMessage
    ? isDark ? 'bg-[#144d38] text-white' : 'bg-[#d9fdd3] text-black'
    : isDark ? 'bg-[#202c33] text-white' : 'bg-white text-black'
    }`;
  const quickReactions = ["👍", "❤️", "😂", "😯", "😓", "🙏"]

  const handleReact = (emoji) => {
    if (typeof onReact === 'function') onReact(message._id, emoji)
    setShowEmojiPicker(false)
    setShowReaction(false)
  };

  const closeThen = (fn) => () => {
    setShowOptions(false);
    if (typeof fn === 'function') fn(message);
  };

  const menuItem = `flex items-center w-full px-4 py-2 gap-3 rounded-lg ${isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'}`;

  const reply = message.replyTo;

  return (
    <div className={bubbleClass} id={`msg-${message._id}`}>
      <div className={`${bubbleContentClass} relative group`} ref={messageRef}>

        {/* sender name in groups */}
        {isGroup && !isUserMessage && message.sender?.username && (
          <p className={`text-xs font-semibold mb-0.5 ${colorForUser(message.sender?._id)}`}>
            {message.sender.username}
          </p>
        )}

        {message.forwarded && !deleted && (
          <p className="text-xs italic opacity-60 mb-1 flex items-center gap-1"><FaShare size={10} /> Forwarded</p>
        )}

        {/* quoted message */}
        {reply && !deleted && (
          <button
            type="button"
            onClick={() => onJumpTo && onJumpTo(reply._id)}
            className={`w-full text-left mb-1 rounded-md border-l-4 border-green-500 px-2 py-1 text-xs ${isDark ? 'bg-black/20' : 'bg-black/5'}`}
          >
            <p className={`font-semibold ${colorForUser(reply.sender?._id)}`}>
              {sameId(reply.sender, currentUser?._id) ? 'You' : reply.sender?.username || 'Unknown'}
            </p>
            <p className="opacity-70 truncate">{messagePreview(reply)}</p>
          </button>
        )}

        <div className="flex justify-center gap-2">
          {deleted && (
            <p className="mr-2 italic opacity-60 flex items-center gap-2">
              <FaBan size={12} /> {isUserMessage ? 'You deleted this message' : 'This message was deleted'}
            </p>
          )}

          {!deleted && message.contentType === 'text' && (
            <div className="mr-2 min-w-0">
              <LinkPreviewCard preview={message.linkPreview} isDark={isDark} />
              <p className="whitespace-pre-wrap">{renderText(message.content, highlight)}</p>
            </div>
          )}

          {!deleted && message.contentType === 'image' && (
            <div>
              <img src={message.imageOrVideoUrl} alt="shared" className="rounded-lg max-w-xs" />
              {message.content && <p className="mt-1">{renderText(message.content, highlight)}</p>}
            </div>
          )}

          {!deleted && message.contentType === 'video' && (
            <div>
              <video src={message.imageOrVideoUrl} controls className="rounded-lg max-w-xs" />
              {message.content && <p className="mt-1">{renderText(message.content, highlight)}</p>}
            </div>
          )}

          {!deleted && message.contentType === 'audio' && (
            <div className="min-w-[220px]">
              <audio src={message.imageOrVideoUrl} controls preload="metadata" className="w-full h-10" />
              {message.duration ? (
                <p className="text-xs opacity-60 mt-0.5">🎤 {formatDuration(message.duration)}</p>
              ) : null}
            </div>
          )}

          {!deleted && message.contentType === 'document' && (
            <a
              href={message.imageOrVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={message.fileName || true}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 min-w-[200px] ${isDark ? 'bg-black/20' : 'bg-black/5'}`}
            >
              <FaFileAlt className="text-2xl text-blue-500 shrink-0" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{message.fileName || 'Document'}</span>
                <span className="block text-xs opacity-60">{formatFileSize(message.fileSize)}</span>
              </span>
            </a>
          )}
        </div>

        <div className="self-end flex items-center justify-end gap-1 text-xs opacity-60 mt-2 ml-2">
          {message.starred && <FaStar size={10} className="text-yellow-500" />}
          {/* the server stores `editedAt`; `edited` is only set locally right after an edit */}
          {(message.edited || message.editedAt) && !deleted && <span className="italic">edited</span>}
          <span>
            {message.createdAt && format(new Date(message.createdAt), "HH:mm")}
          </span>

          {isUserMessage && !deleted && (
            <>
              {(message.messageStatus === "send" || message.messageStatus === "sent") && <FaCheck size={12} />}
              {message.messageStatus === "delivered" && <FaCheckDouble size={12} />}
              {message.messageStatus === "read" && <FaCheckDouble size={12} className="text-blue-900" />}
              {message.messageStatus === "sending" && <span className="italic">sending…</span>}
              {message.messageStatus === "failed" && <span className="text-red-500 font-semibold">failed</span>}
            </>
          )}
        </div>

        {!pending && (
          <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity z-20">
            <button
              type="button"
              aria-label="Message options"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => setShowOptions((prev) => !prev)}
              className={`p-1 rounded-full ${isDark ? "text-white" : "text-gray-800"}`}>
              <HiDotsVertical size={18} />
            </button>
          </div>
        )}

        {!deleted && !pending && (
          <div className={`absolute ${isUserMessage ? "-left-10" : "-right-10"} top-1/2 transform -translate-y-1/2 opacity-0 group-hover:opacity-100  transition-opacity flex flex-col gap-2`}>
            <button
              type="button"
              aria-label="React"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => setShowReaction(!showReactions)}
              className={`p-2 rounded-full ${isDark ? "bg-[#202c33] hover:bg-[#202c33]/80" : "bg-white hover:bg-gray-100"} shadow-lg`}
            >
              <FaSmile className={`${isDark ? "text-gray-300" : "text-gray-600"}`} />
            </button>
          </div>
        )}

        {showReactions && (
          <div
            ref={reactionsMenuRef}
            className={`absolute top-8 ${isUserMessage ? "left-0" : "left-36"} transform -translate-x-1/2 flex items-center hover:bg-[#202c33]/90 rounded-full px-2 py-1.5 gap-1 shadow-lg z-50`}
          >
            {quickReactions.map((emoji, index) => (
              <button key={index} onClick={() => handleReact(emoji)} className="hover:scale-125 transition-transform p-1">
                {emoji}
              </button>
            ))}
            <div className="w-[1px] h-5 bg-gray-600 mx-1" />
            <button className="hover:bg-white/10 rounded-full p-1" onClick={() => setShowEmojiPicker(true)}>
              <FaPlus className="h-4 w-4 text-gray-300" />
            </button>
          </div>
        )}

        {showEmojiPicker && (
          <div ref={emojiPickerRef} className="absolute left-0 mb-6 z-50">
            <div className="relative">
              <EmojiPicker onEmojiClick={(emojiObject) => handleReact(emojiObject.emoji)} theme={theme} />
              <button onClick={() => setShowEmojiPicker(false)} className="absolute top-2 right-2 text-gray-500 hover:text-gray-700">
                <RxCross2 />
              </button>
            </div>
          </div>
        )}

        {!deleted && message.reactions && message.reactions.length > 0 && (
          <div
            className={`absolute -bottom-5 ${isUserMessage ? "right-2" : "left-2"} ${isDark ? "bg-[#2a3942]" : "bg-gray-200"} rounded-full px-2 shadow-md `}
          >
            {message.reactions.map((reaction, index) => (
              <span key={index} className="mr-1">{reaction.emoji}</span>
            ))}
          </div>
        )}

        {showOptions && (
          <div ref={optionRef} className={`absolute top-8 right-1 z-50 w-48 rounded-xl shadow-lg py-2 text-sm ${isDark ? "bg-[#1d1f1f] text-white" : "bg-gray-100 text-black"}`}>

            {!deleted && (
              <button className={menuItem} onClick={closeThen(onReply)}>
                <FaReply size={14} /><span>Reply</span>
              </button>
            )}

            {!deleted && message.contentType === 'text' && (
              <button
                className={menuItem}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(message.content);
                  } catch (error) {
                    console.error("Failed to copy message:", error);
                  }
                  setShowOptions(false);
                }}
              >
                <FaRegCopy size={14} /><span>Copy</span>
              </button>
            )}

            {!deleted && (
              <button className={menuItem} onClick={closeThen(onForward)}>
                <FaShare size={14} /><span>Forward</span>
              </button>
            )}

            {!deleted && (
              <button className={menuItem} onClick={closeThen(onStar)}>
                {message.starred ? <FaRegStar size={14} /> : <FaStar size={14} />}
                <span>{message.starred ? 'Unstar' : 'Star'}</span>
              </button>
            )}

            {isUserMessage && !deleted && (
              <button className={menuItem} onClick={closeThen(onInfo)}>
                <FaInfoCircle size={14} /><span>Message info</span>
              </button>
            )}

            {canEditMessage(message, currentUser?._id) && (
              <button className={menuItem} onClick={closeThen(onEdit)}>
                <FaEdit size={14} /><span>Edit</span>
              </button>
            )}

            <button className={`${menuItem} text-red-600`} onClick={closeThen(onDelete)}>
              <FaTrash className="text-red-600" size={14} /><span>Delete</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default MessageBubble;
