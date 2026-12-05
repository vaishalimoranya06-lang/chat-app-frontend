// Small pure helpers shared by the chat store and the chat UI.

// ids can arrive populated ({_id, ...}) or as plain strings
export const idOf = (value) => (value && typeof value === "object" ? value._id : value);

// The server stores group fields as groupName / groupDescription; the UI reads name / description.
// Only adds a key when the server actually sent the field, so a partial update never blanks the other one.
export const normalizeConversation = (conversation) => {
    if (!conversation || typeof conversation !== "object") return conversation;
    const out = { ...conversation };
    if (conversation.groupName !== undefined) out.name = conversation.groupName;
    if (conversation.groupDescription !== undefined) out.description = conversation.groupDescription;
    return out;
};

export const sameId =(a, b) => a != null && b != null && String(idOf(a)) === String(idOf(b));

export const otherParticipant = (conversation, myId) =>
    (conversation?.participants || []).find((p) => !sameId(p, myId)) || null;

export const otherParticipantId = (conversation, myId) => idOf(otherParticipant(conversation, myId));

// everybody in a conversation except me
export const otherParticipantIds = (conversation, myId) =>
    (conversation?.participants || []).map(idOf).filter((id) => id && !sameId(id, myId));

export const isGroupAdmin = (conversation, userId) =>
    (conversation?.admins || []).some((a) => sameId(a, userId));

export const conversationTitle = (conversation, myId) =>
    conversation?.isGroup
        ? conversation.name || "Group"
        : otherParticipant(conversation, myId)?.username || "Unknown user";

export const conversationAvatar = (conversation, myId) =>
    (conversation?.isGroup
        ? conversation.groupPicture
        : otherParticipant(conversation, myId)?.profilePicture) || "/logo192.png";

// What the layout store keeps as "the open chat": a user for 1:1 chats, or a group pseudo-contact.
export const contactFromConversation = (conversation, myId) =>
    conversation?.isGroup
        ? {
            _id: conversation._id,
            isGroup: true,
            username: conversation.name,
            profilePicture: conversation.groupPicture,
        }
        : otherParticipant(conversation, myId);

// Sum of unread messages in chats that are not muted (what the tab title / sidebar badge show)
export const totalUnread = (conversations) =>
    (conversations || []).reduce(
        (sum, c) => sum + (c?.myPreferences?.muted ? 0 : Number(c?.unreadCount) || 0),
        0
    );

export const prefsOf = (conversation) => ({
    archived: false,
    pinned: false,
    muted: false,
    ...(conversation?.myPreferences || {}),
});

export const formatFileSize = (bytes) => {
    const n = Number(bytes);
    if (!n || n < 0) return "";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

export const formatDuration = (seconds) => {
    const s = Math.max(0, Math.round(Number(seconds) || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// What a message looks like in the chat list / reply quote / notification
export const messagePreview = (message, { myId, isGroup } = {}) => {
    if (!message) return "";
    let body;
    if (message.deletedForEveryone) {
        body = "🚫 This message was deleted";
    } else {
        switch (message.contentType) {
            case "image": body = message.content ? `📷 ${message.content}` : "📷 Photo"; break;
            case "video": body = message.content ? `🎥 ${message.content}` : "🎥 Video"; break;
            case "audio": body = "🎤 Voice message"; break;
            case "document": body = `📄 ${message.fileName || "Document"}`; break;
            default: body = message.content || "";
        }
    }
    if (isGroup && message.contentType !== "system" && message.sender?.username) {
        const who = sameId(message.sender, myId) ? "You" : message.sender.username;
        return `${who}: ${body}`;
    }
    return body;
};

// Edit window enforced by the server too (15 minutes)
export const EDIT_WINDOW_MS = 15 * 60 * 1000;
export const canEditMessage = (message, myId, now = Date.now()) =>
    !!message &&
    message.contentType === "text" &&
    !message.deletedForEveryone &&
    sameId(message.sender, myId) &&
    !String(message._id).startsWith("temp-") &&
    now - new Date(message.createdAt).getTime() <= EDIT_WINDOW_MS;

export const DOCUMENT_ACCEPT =
    ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip," +
    "application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document," +
    "application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet," +
    "application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation," +
    "text/plain,text/csv,application/zip";

// Which contentType a File will become on the server
export const contentTypeOfFile = (file, kind) => {
    if (!file) return "text";
    if (kind === "voice" || file.type?.startsWith("audio/")) return "audio";
    if (file.type?.startsWith("image/")) return "image";
    if (file.type?.startsWith("video/")) return "video";
    return "document";
};
