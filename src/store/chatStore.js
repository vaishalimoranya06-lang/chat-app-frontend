import { create } from "zustand";
import { getsocket } from "../services/chat.services";
import axiosInstance from "../services/url.services";
import useLayoutStore from "./layoutStore";
import useUserStore from "./useUserStore";
import {
    idOf,
    sameId,
    normalizeConversation,
    otherParticipantId,
    contactFromConversation,
    conversationTitle,
    conversationAvatar,
    contentTypeOfFile,
    messagePreview,
} from "../utils/chatHelpers";
import { playMessageSound, showMessageNotification } from "../utils/notifications";

const errorMessage = (error, fallback) =>
    error?.response?.data?.Message || error?.message || fallback;

const dedupeById = (list) => {
    const seen = new Set();
    return list.filter((m) => {
        if (!m?._id) return true;
        if (seen.has(m._id)) return false;
        seen.add(m._id);
        return true;
    });
};

// replace the conversation with the same id (merging fields) or add it
const upsertConversation = (list, conv) => {
    if (!conv?._id) return list;
    const exists = list.some((c) => c._id === conv._id);
    return exists
        ? list.map((c) => (c._id === conv._id ? { ...c, ...conv } : c))
        : [conv, ...list];
};

// the server answers { data: [conversations] }
const normalizeListPayload = (payload) =>
    payload && Array.isArray(payload.data)
        ? { ...payload, data: payload.data.map(normalizeConversation) }
        : payload;

const isPageVisible = () =>
    typeof document === "undefined" || document.visibilityState === "visible";

export const useChatStore = create((set, get) => {
    // keep the list of conversations as `{ data: [...] }` (the shape the server returns)
    const setConversationList = (updater) =>
        set((state) => ({
            conversations: { ...state.conversations, data: updater(state.conversations?.data || []) },
        }));

    const applyConversation = (rawConv) => {
        const conv = normalizeConversation(rawConv);
        if (conv?._id) setConversationList((list) => upsertConversation(list, conv));
        return conv;
    };

    const patchConversation = (conversationId, patch) =>
        setConversationList((list) =>
            list.map((c) => (c._id === conversationId ? { ...c, ...patch } : c))
        );

    const replaceMessage = (updated) =>
        set((state) => ({
            messages: (state.messages || []).map((m) =>
                m._id === updated._id ? { ...m, ...updated, starred: updated.starred ?? m.starred } : m
            ),
            starredMessages: (state.starredMessages || []).map((m) =>
                m._id === updated._id ? { ...m, ...updated, starred: true } : m
            ),
            conversations: {
                ...state.conversations,
                data: (state.conversations?.data || []).map((c) =>
                    c.lastMessage?._id === updated._id
                        ? { ...c, lastMessage: { ...c.lastMessage, ...updated } }
                        : c
                ),
            },
        }));

    const removeMessageLocally = (messageId) =>
        set((state) => ({
            messages: (state.messages || []).filter((m) => m._id !== messageId),
            starredMessages: (state.starredMessages || []).filter((m) => m._id !== messageId),
        }));

    // Run a REST call that returns a conversation, merge it into the list
    const conversationRequest = async (request, fallback) => {
        try {
            const { data } = await request();
            const conv = data?.data?._id ? applyConversation(data.data) : null;
            return conv;
        } catch (error) {
            set({ error: errorMessage(error, fallback) });
            throw error;
        }
    };

    return {
        conversations: { data: [] },
        currentConversation: null,
        messages: [],
        starredMessages: [],
        loading: false,
        error: null,
        currentUser: null,
        onlineUsers: new Map(),
        typingUsers: new Map(),

        //socket event listners setup
        initsocketListners: () => {
            const socket = getsocket();
            if (!socket) return;

            //remove exiting listerners to prevent duplicate handlers
            [
                "receive_message",
                "user_typing",
                "user_status",
                "message_send",
                "message_status_update",
                "reaction_update",
                "message_error",
                "message_deleted",
                "message_updated",
                "conversation_updated",
                "conversation_removed",
            ].forEach((event) => socket.off(event));

            //listen for incoming messages
            socket.on("receive_message", (message) => {
                get().receiveMessage(message);
            });

            //confirm message dilivery
            socket.on("message_send", (message) => {
                set((state) => ({
                    messages: (state.messages || []).map((msg) =>
                        msg._id === message._id ? { ...msg, ...message } : msg)
                }))
            });

            //update message status
            socket.on("message_status_update", ({ messageId, messageStatus }) => {
                set((state) => ({
                    messages: (state.messages || []).map((msg) =>
                        msg._id === messageId ? { ...msg, messageStatus } : msg
                    ),
                }));
            });

            //handle reaction on message
            socket.on("reaction_update", ({ messageId, reactions }) => {
                set((state) => ({
                    messages: (state.messages || []).map((msg) =>
                        msg._id === messageId ? { ...msg, reactions: reactions || [] } : msg
                    ),
                }));
            });

            // edited / deleted-for-everyone / link preview arrived
            socket.on("message_updated", (message) => {
                if (message?._id) replaceMessage(message);
            });

            // "delete for me" done from another tab of mine
            socket.on("message_deleted", ({ deletedMessageId }) => {
                removeMessageLocally(deletedMessageId);
                // lastMessage in the chat list may have changed
                get().refreshConversations();
            });

            // group created / renamed / members changed / preferences changed elsewhere
            socket.on("conversation_updated", (conversation) => {
                applyConversation(conversation);
            });

            // I was removed from a group (or left it on another device)
            socket.on("conversation_removed", ({ conversationId }) => {
                get().forgetConversation(conversationId);
            });

            //handle any message sending error
            socket.on("message_error", (error) => {
                console.error("message error", error)
            });

            //listner for typing users
            socket.on("user_typing", ({ userId, conversationId, isTyping }) => {
                set((state) => {
                    const newTypingUsers = new Map(state.typingUsers);
                    // copy the set so the update is immutable and triggers re-render
                    const typingSet = new Set(newTypingUsers.get(conversationId) || []);
                    newTypingUsers.set(conversationId, typingSet);
                    if (isTyping) {
                        typingSet.add(userId)
                    } else {
                        typingSet.delete(userId)
                    }

                    return { typingUsers: newTypingUsers }
                })
            });

            //track user's online/offline status
            socket.on("user_status", ({ userId, isOnline, lastSeen }) => {
                set((state) => {
                    const newOnlineUsers = new Map(state.onlineUsers);
                    newOnlineUsers.set(userId, { isOnline, lastSeen });
                    return { onlineUsers: newOnlineUsers }
                })
            });

            // Ask for the current status of everyone we already have a 1:1 conversation with.
            const { conversations, currentUser } = get();
            if (currentUser?._id) {
                (conversations?.data || []).forEach((conv) => {
                    if (conv.isGroup) return;
                    const otherId = otherParticipantId(conv, currentUser._id);
                    if (otherId) get().requestUserStatus(otherId);
                });
            }
        },

        // Ask the server whether a user is online right now (used for the call button / "last seen").
        requestUserStatus: (userId) => {
            const socket = getsocket();
            if (!socket || !userId) return;

            socket.emit("get_user_status", userId, (status) => {
                if (!status?.userId) return;
                set((state) => {
                    const newOnlineUsers = new Map(state.onlineUsers);
                    newOnlineUsers.set(status.userId, {
                        isOnline: status.isOnline,
                        lastSeen: status.lastSeen,
                    });
                    return { onlineUsers: newOnlineUsers }
                })
            });
        },

        setCurrentUser: (user) => set({ currentUser: user }),

        // Quietly reload the conversation list (no loading flag, no listener re-registration)
        refreshConversations: async () => {
            try {
                const { data } = await axiosInstance.get("/chats/conversations");
                const normalized = normalizeListPayload(data);
                set({ conversations: normalized });
                return normalized;
            } catch (error) {
                console.error("Failed to refresh conversations", error);
                return null;
            }
        },

        fetchConversation: async () => {
            set({ loading: true, error: null });

            try {
                const { data } = await axiosInstance.get("/chats/conversations");

                const normalized = normalizeListPayload(data);
                set({ conversations: normalized, loading: false });

                get().initsocketListners();

                return normalized;
            } catch (error) {
                set({ error: errorMessage(error, "Failed to fetch conversations"), loading: false });
                return null;
            }
        },

        fetchMessages: async (conversationId) => {
            if (!conversationId) return [];

            // When switching chats, drop the previous chat's messages so they never flash in the new one.
            // (Reloading the chat we're already in keeps what's on screen to avoid a flicker.)
            const switching = get().currentConversation !== conversationId;
            set({
                currentConversation: conversationId,
                ...(switching ? { messages: [] } : {}),
                loading: true,
                error: null,
            });

            try {
                const { data } = await axiosInstance.get(
                    `/chats/conversations/${conversationId}/messages`
                );

                const messageArray = Array.isArray(data?.data)
                    ? data.data
                    : Array.isArray(data)
                        ? data
                        : [];

                // The user may have switched chats while this request was in flight: ignore stale responses
                if (get().currentConversation !== conversationId) return messageArray;

                // The server marks these as read (and notifies the senders) as part of this request,
                // so just clear the unread badge locally.
                set({ messages: messageArray, loading: false });
                patchConversation(conversationId, { unreadCount: 0 });

                return messageArray;
            } catch (error) {
                set({ error: errorMessage(error, "Failed to fetch messages"), loading: false });
                return [];
            }
        },

        // Leave the open chat (no contact selected, or a contact we've never talked to)
        resetCurrentChat: () => {
            if (get().currentConversation === null && get().messages.length === 0) return;
            set({ currentConversation: null, messages: [] });
        },

        // Drop a conversation locally (left / removed from a group)
        forgetConversation: (conversationId) => {
            setConversationList((list) => list.filter((c) => c._id !== conversationId));
            if (get().currentConversation === conversationId) {
                set({ currentConversation: null, messages: [] });
            }
            const selected = useLayoutStore.getState().selectedContact;
            if (selected?.isGroup && selected._id === conversationId) {
                useLayoutStore.getState().setSelectedContact(null);
            }
        },

        // Send a message. For 1:1 the form carries `receiverId`; for groups `conversationId`.
        // `extra`: { replyTo: <message being quoted>, kind: 'voice', duration }
        sendMessage: async (formData, extra = {}) => {
            const senderId = formData.get("senderId");
            const receiverId = formData.get("receiverId");
            const groupConversationId = formData.get("conversationId");
            const media = formData.get("media")
            const content = formData.get("content")

            // Find the existing 1:1 conversation between the two users (if any).
            const existing = groupConversationId
                ? (get().conversations?.data || []).find((conv) => conv._id === groupConversationId)
                : (get().conversations?.data || []).find((conv) => {
                    if (conv.isGroup) return false;
                    const ids = (conv.participants || []).map((p) => String(idOf(p)));
                    return ids.includes(String(senderId)) && ids.includes(String(receiverId));
                });
            const conversationId = existing?._id || null;
            if (conversationId) set({ currentConversation: conversationId });

            const me = get().currentUser;
            const replyTo = extra.replyTo
                ? {
                    _id: extra.replyTo._id,
                    content: extra.replyTo.content,
                    contentType: extra.replyTo.contentType,
                    fileName: extra.replyTo.fileName,
                    deletedForEveryone: extra.replyTo.deletedForEveryone,
                    sender: extra.replyTo.sender,
                }
                : null;

            //temp message before actula response
            const tempId = `temp-${Date.now()}`;
            const hasFile = media && typeof media !== 'string';
            const optimisticMessage = {
                _id: tempId,
                sender: me?._id === senderId ? me : { _id: senderId },
                receiver: receiverId ? { _id: receiverId } : null,
                conversation: conversationId,
                imageOrVideoUrl: hasFile ? URL.createObjectURL(media) : null,
                content: content,
                contentType: contentTypeOfFile(hasFile ? media : null, extra.kind),
                fileName: hasFile ? media.name : undefined,
                fileSize: hasFile ? media.size : undefined,
                duration: extra.duration,
                replyTo,
                messageStatus: "sending",
                createdAt: new Date().toISOString()
            };

            set((state) => ({
                messages: [...state.messages, optimisticMessage]
            }));

            try {
                // No manual Content-Type: the browser must set it itself so the multipart boundary is included
                const { data } = await axiosInstance.post("/chats/send-message", formData);
                const messageData = data.data || data;

                if (optimisticMessage.imageOrVideoUrl) URL.revokeObjectURL(optimisticMessage.imageOrVideoUrl);

                const realConversationId = idOf(messageData.conversation);

                //replace optimistic message with real one (the socket may already have delivered a copy)
                set((state) => ({
                    currentConversation: realConversationId || state.currentConversation,
                    messages: dedupeById(
                        state.messages.map((msg) => (msg._id === tempId ? messageData : msg))
                    ),
                }));
                patchConversation(realConversationId, { lastMessage: messageData });

                // First message ever between these two users: the conversation isn't in our list yet
                if (!existing) {
                    await get().refreshConversations();
                }

                return messageData;
            } catch (error) {
                console.error("Error sending message", error);
                set((state) => ({
                    messages: state.messages.map((msg) =>
                        msg._id === tempId ? { ...msg, messageStatus: "failed" } : msg),
                    error: errorMessage(error),
                }))
                throw error;
            }
        },

        receiveMessage: (message) => {
            if (!message?._id) return;

            const { currentConversation, currentUser, messages, conversations } = get();

            const conversationId = idOf(message.conversation);
            const fromMe = sameId(message.sender, currentUser?._id);
            const isCurrent = conversationId === currentConversation;
            const visible = isPageVisible();
            const seenNow = isCurrent && visible;

            // A message from someone we have no conversation with yet: load the new conversation
            const conversation = (conversations?.data || []).find((conv) => conv._id === conversationId);
            if (!conversation) {
                get().refreshConversations();
            }

            if (isCurrent && !messages.some((msg) => msg._id === message._id)) {
                set((state) => ({
                    messages: [...state.messages, message],
                }));
            }

            setConversationList((list) =>
                list.map((conv) => {
                    if (conv._id !== conversationId) return conv;

                    const prefs = conv.myPreferences || {};
                    return {
                        ...conv,
                        lastMessage: message,
                        unreadCount:
                            !fromMe && message.contentType !== "system" && !seenNow
                                ? (conv.unreadCount || 0) + 1
                                : conv.unreadCount || 0,
                        // a new message brings an archived chat back (unless it is muted)
                        myPreferences:
                            !fromMe && prefs.archived && !prefs.muted
                                ? { ...prefs, archived: false }
                                : conv.myPreferences,
                    };
                })
            );

            if (fromMe || message.contentType === "system") return;

            // The chat is open on screen: it's read as soon as it arrives
            if (seenNow) {
                get().maskMessagesAsRead([message._id]);
            }

            // sound + desktop notification (not for muted chats; no popup while you are looking at the chat)
            const muted = conversation?.myPreferences?.muted;
            if (!muted) {
                if (!seenNow) playMessageSound();
                showMessageNotification({
                    title: conversation ? conversationTitle(conversation, currentUser?._id) : message.sender?.username || "New message",
                    body: messagePreview(message, { myId: currentUser?._id, isGroup: conversation?.isGroup }),
                    icon: conversation ? conversationAvatar(conversation, currentUser?._id) : message.sender?.profilePicture,
                    tag: conversationId,
                    onClick: () => {
                        const conv = (get().conversations?.data || []).find((c) => c._id === conversationId);
                        const contact = contactFromConversation(conv, get().currentUser?._id);
                        if (contact) useLayoutStore.getState().setSelectedContact(contact);
                    },
                });
            }
        },

        // mark as read. With no ids it scans the open chat for incoming messages I haven't read yet.
        maskMessagesAsRead: async (ids) => {
            const { messages, currentUser, currentConversation } = get();

            if (!currentUser) return;

            const unreadIds = (Array.isArray(ids) ? ids : messages
                .filter(
                    (msg) =>
                        !sameId(msg.sender, currentUser._id) &&
                        msg.contentType !== "system" &&
                        !msg.readByMe &&
                        msg.messageStatus !== 'read'
                )
                .map((msg) => msg._id))
                .filter((id) => id && !String(id).startsWith("temp-"));

            if (unreadIds.length === 0) return;

            try {
                // The server notifies each sender over the socket, so there's no extra socket emit here
                await axiosInstance.put("/chats/messages/read", { messageIds: unreadIds });

                set((state) => ({
                    messages: state.messages.map((msg) =>
                        unreadIds.includes(msg._id)
                            ? { ...msg, readByMe: true, messageStatus: "read" }
                            : msg
                    )
                }));
                if (currentConversation) patchConversation(currentConversation, { unreadCount: 0 });
            } catch (error) {
                console.error("failed to mark message as read", error)
            }
        },

        // scope: 'me' removes it for me only, 'everyone' leaves "This message was deleted" for all
        deleteMessage: async (messageId, scope = "me") => {
            try {
                const { data } = await axiosInstance.delete(`/chats/messages/${messageId}?scope=${scope}`);

                if (scope === "everyone" && data?.data?._id) {
                    replaceMessage(data.data);
                } else if (scope === "everyone") {
                    replaceMessage({ _id: messageId, deletedForEveryone: true, content: "" });
                } else {
                    removeMessageLocally(messageId);
                }

                // lastMessage in the chat list may have changed
                get().refreshConversations();

                return true;
            } catch (error) {
                console.log("error deleting message", error);
                set({ error: errorMessage(error) });
                return false;
            }
        },

        editMessage: async (messageId, content) => {
            try {
                const { data } = await axiosInstance.put(`/chats/messages/${messageId}`, { content });
                const updated = data?.data;
                if (updated?._id) replaceMessage(updated);
                else replaceMessage({ _id: messageId, content, edited: true });
                return updated || true;
            } catch (error) {
                set({ error: errorMessage(error, "Could not edit the message") });
                throw error;
            }
        },

        // targets: [{ conversationId } | { userId }]
        forwardMessage: async (messageId, targets) => {
            try {
                // the API takes plain id lists
                const { data } = await axiosInstance.post("/chats/messages/forward", {
                    messageIds: [messageId],
                    conversationIds: targets.filter((t) => t.conversationId).map((t) => t.conversationId),
                    userIds: targets.filter((t) => t.userId).map((t) => t.userId),
                });
                const sent = Array.isArray(data?.data) ? data.data : [];

                const { currentConversation } = get();
                set((state) => ({
                    messages: dedupeById([
                        ...state.messages,
                        ...sent.filter((m) => idOf(m.conversation) === currentConversation),
                    ]),
                }));
                // new conversations / new lastMessage everywhere
                await get().refreshConversations();
                return sent;
            } catch (error) {
                set({ error: errorMessage(error, "Could not forward the message") });
                throw error;
            }
        },

        toggleStar: async (messageId) => {
            try {
                const { data } = await axiosInstance.put(`/chats/messages/${messageId}/star`);
                const starred = Boolean(data?.data?.starred);

                set((state) => ({
                    messages: state.messages.map((m) => (m._id === messageId ? { ...m, starred } : m)),
                    starredMessages: starred
                        ? state.starredMessages.map((m) => (m._id === messageId ? { ...m, starred } : m))
                        : state.starredMessages.filter((m) => m._id !== messageId),
                }));
                return starred;
            } catch (error) {
                set({ error: errorMessage(error, "Could not star the message") });
                throw error;
            }
        },

        fetchStarred: async () => {
            try {
                const { data } = await axiosInstance.get("/chats/messages/starred");
                const list = Array.isArray(data?.data) ? data.data : [];
                set({ starredMessages: list });
                return list;
            } catch (error) {
                set({ error: errorMessage(error, "Could not load starred messages") });
                return [];
            }
        },

        // { delivered: [{user, at}] (includes people who read it), read: [{user, at}], pending: [user] }
        fetchMessageInfo: async (messageId) => {
            const { data } = await axiosInstance.get(`/chats/messages/${messageId}/info`);
            return data?.data || { delivered: [], read: [], pending: [] };
        },

        // ---- per-chat settings: archive / pin / mute ----
        updatePreferences: async (conversationId, prefs) => {
            const before = (get().conversations?.data || []).find((c) => c._id === conversationId);
            if (!before) return { ok: false, error: "Chat not found" };

            // optimistic
            patchConversation(conversationId, { myPreferences: { ...(before.myPreferences || {}), ...prefs } });

            try {
                const { data } = await axiosInstance.put(`/chats/conversations/${conversationId}/preferences`, prefs);
                const serverPrefs = data?.data?.myPreferences;
                if (serverPrefs) patchConversation(conversationId, { myPreferences: serverPrefs });
                return { ok: true };
            } catch (error) {
                // roll back (e.g. the 3-pinned-chats limit)
                patchConversation(conversationId, { myPreferences: before.myPreferences });
                return { ok: false, error: errorMessage(error, "Could not update the chat") };
            }
        },

        // ---- groups ----
        createGroup: (formData) =>
            conversationRequest(() => axiosInstance.post("/chats/groups", formData), "Could not create the group"),

        updateGroup: (groupId, formData) =>
            conversationRequest(() => axiosInstance.put(`/chats/groups/${groupId}`, formData), "Could not update the group"),

        addGroupMembers: (groupId, userIds) =>
            conversationRequest(() => axiosInstance.post(`/chats/groups/${groupId}/members`, { userIds }), "Could not add members"),

        removeGroupMember: (groupId, userId) =>
            conversationRequest(() => axiosInstance.delete(`/chats/groups/${groupId}/members/${userId}`), "Could not remove the member"),

        setGroupAdmin: (groupId, userId, makeAdmin) =>
            conversationRequest(
                () => axiosInstance.put(`/chats/groups/${groupId}/admins`, { userId, isAdmin: !!makeAdmin }),
                "Could not change the admin"
            ),

        leaveGroup: async (groupId) => {
            try {
                await axiosInstance.post(`/chats/groups/${groupId}/leave`);
                get().forgetConversation(groupId);
                return true;
            } catch (error) {
                set({ error: errorMessage(error, "Could not leave the group") });
                throw error;
            }
        },

        // ---- block / report (the block list lives on my user record) ----
        blockUser: async (userId) => {
            const { data } = await axiosInstance.post(`/auth/block/${userId}`);
            if (data?.data?._id) useUserStore.getState().setUser(data.data);
            return data?.data;
        },

        unblockUser: async (userId) => {
            const { data } = await axiosInstance.delete(`/auth/block/${userId}`);
            if (data?.data?._id) useUserStore.getState().setUser(data.data);
            return data?.data;
        },

        reportUser: async (userId, reason) => {
            const { data } = await axiosInstance.post(`/auth/report/${userId}`, { reason });
            return data;
        },

        // receiverIds: one id or an array (everybody else in the chat)
        startTyping: (receiverIds) => {
            const { currentConversation } = get();
            const socket = getsocket();
            const ids = [].concat(receiverIds || []).filter(Boolean);

            if (socket && currentConversation && ids.length) {
                socket.emit("typing_start", { conversationId: currentConversation, receiverIds: ids });
            }
        },

        stopTyping: (receiverIds) => {
            const { currentConversation } = get();
            const socket = getsocket();
            const ids = [].concat(receiverIds || []).filter(Boolean);

            if (socket && currentConversation && ids.length) {
                socket.emit("typing_stop", { conversationId: currentConversation, receiverIds: ids });
            }
        },

        isUserTyping: (userId) => {
            const { typingUsers, currentConversation } = get();
            if (
                !currentConversation ||
                !typingUsers.has(currentConversation) ||
                !userId
            ) {
                return false;
            }

            return typingUsers.get(currentConversation).has(userId);
        },

        // ids of everyone currently typing in a conversation
        getTypingUserIds: (conversationId) => Array.from(get().typingUsers.get(conversationId) || []),

        isUserOnline: (userId) => {
            if (!userId) return null;

            const { onlineUsers } = get();

            return onlineUsers.get(userId)?.isOnline || false;
        },

        getUserLastSeen: (userId) => {
            if (!userId) return null;

            const { onlineUsers } = get();

            return onlineUsers.get(userId)?.lastSeen || null;
        },

        addReaction: async (messageId, emoji) => {
            try {
                const { currentUser } = get();
                const socket = getsocket();

                if (!messageId || !emoji || !currentUser?._id) {
                    console.error("Missing messageId, emoji, or currentUser");
                    return;
                }

                if (!socket) {
                    console.error("Socket is not connected");
                    return;
                }

                // the server uses the authenticated socket user as the reactor
                socket.emit("add_reaction", { messageId, emoji });
            } catch (error) {
                console.error("Error adding reaction:", error);
            }
        },

        cleanup: () => {
            set({
                conversations: { data: [] },
                currentConversation: null,
                messages: [],
                starredMessages: [],
                loading: false,
                error: null,
                currentUser: null,
                onlineUsers: new Map(),
                typingUsers: new Map(),
            });
        },
    };
});
