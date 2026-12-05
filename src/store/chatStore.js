import { create } from "zustand";
import { getsocket } from "../services/chat.services";
// import Status from "../pages/StatusSection/Status";
import axiosInstance from "../services/url.services";

export const useChatStore = create((set, get) => ({
    conversations: { data: [] },
    currentConversation: null,
    messages: [],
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
        socket.off("receive_message");
        socket.off("user_typing");
        socket.off("user_status");
        socket.off("message_send");
        socket.off("message_status_update");
        socket.off("reaction_update");
        socket.off("message_error");
        socket.off("message_deleted");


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
                    msg._id === messageId
                        ? { ...msg, messageStatus }
                        : msg
                ),
            }));
        });


        //handle reaction on message 
        socket.on("reaction_update", ({ messageId, reactions }) => {
            set((state) => ({
                messages: (state.messages || []).map((msg) =>
                    msg._id === messageId
                        ? { ...msg, reactions: reactions || [] }
                        : msg
                ),
            }));
        });


        //handle remove message from local state
        socket.on("message_deleted", ({ deletedMessageId }) => {
            set((state) => ({
                messages: (state.messages || []).filter(
                    (msg) => msg._id !== deletedMessageId
                ),
            }));
        });

        //handle any message sending error
        socket.on("message_error", (error) => {
            console.error("message error", error)
        });


        //listner for typing users
        socket.on("user_typing", ({ userId, conversationId: ConversationId, isTyping }) => {
            set((state) => {
                const newTypingUsers = new Map(state.typingUsers);
                // copy the set so the update is immutable and triggers re-render
                const typingSet = new Set(newTypingUsers.get(ConversationId) || []);
                newTypingUsers.set(ConversationId, typingSet);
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

        ///emit status check for all users in conversation list 
        const { Conversation } = get();
        if (Conversation?.data?.length > 0) {
            Conversation.data?.forEach((conv) => {
                const otherUSer = conv.participants.find(
                    (p) => p._id !== get().currentUser._id
                );

                if (otherUSer._id) {
                    socket.emit("get_user_status", otherUSer._id, (Status) => {
                        set((state) => {
                            const newOnlineUsers = new Map(state.onlineUsers);
                            newOnlineUsers.set(Status.userId, {
                                isOnline: Status.isOnline,
                                lastSeen: Status.lastSeen
                            });
                            return { onlineUsers: newOnlineUsers }
                        })
                    })
                }
            })
        }
    },

    setCurrentUser: (user) => set({ currentUser: user }),


    fetchConversation: async () => {
        set({ loading: true, error: null });

        try {
            const { data } = await axiosInstance.get(
                "/chats/conversations"
            );

            set({
                conversations: data,
                loading: false,
            });

            get().initsocketListners();

            return data;
        } catch (error) {
            set({
                error:
                    error?.response?.data?.Message ||
                    error?.message ||
                    "Failed to fetch conversations",
                loading: false,
            });

            return null;
        }
    },


    fetchMessages: async (conversationId) => {
        if (!conversationId) return [];

        set({ loading: true, error: null });

        try {
            const { data } = await axiosInstance.get(
                `/chats/conversations/${conversationId}/messages`
            );

            const messageArray = Array.isArray(data?.data)
                ? data.data
                : Array.isArray(data)
                    ? data
                    : [];

            set({
                messages: messageArray,
                currentConversation: conversationId,
                loading: false,
            });

            await get().maskMessagesAsRead();

            return messageArray;
        } catch (error) {
            set({
                error:
                    error?.response?.data?.Message ||
                    error?.message ||
                    "Failed to fetch messages",
                loading: false,
            });

            return [];
        }
    },

    //send message in real time
    sendMessage: async (FormData) => {
        const senderId = FormData.get("senderId");
        const receiverId = FormData.get("receiverId");
        const media = FormData.get("media")
        const content = FormData.get("content")
        // const messageStatus = FormData.get("messageStatus");

        // const socket = getsocket();

        let { conversation } = get();
        let conversationId = null;
        if (conversation?.data?.length > 0) {
            conversation = conversation.data.find((conv) =>
                conv.participants.some((p) => p._id === senderId) &&
                conv.participants.some((p) => p._id === receiverId)
            );
            if (conversation) {
                conversationId = conversation._id;
                set({ currentConversation: conversationId })
            }
        }

        //temp message before actula response
        const tempId = `temp-${Date.now()}`;
        const optimisticMessage = {
            _id: tempId,
            senderId: { _id: senderId },
            receiverId: { _id: receiverId },
            conversation: conversationId,
            imageOrVideoUrl: media && typeof media !== 'string' ? URL.createObjectURL(media) : null,
            content: content,
            contentType: media ? media.type.startsWith("image") ? "image" : "video" : "text",
            createdAt: new Date().toISOString()
        };

        set((state) => ({
            messages: [...state.messages, optimisticMessage]
        }));


        try {
            const { data } = await axiosInstance.post("/chats/send-message", FormData, { headers: { "Content-Type": "multipart/from-data" } }
            );
            const messageData = data.data || data;


            //replace optimistic message with real one 
            set((state) => ({
                messages: state.messages.map((msg) =>
                    msg._id === tempId ? messageData : msg)
            }));
            return messageData;
        } catch (error) {
            console.error("Error sending message", error);
            set((state) => ({
                messages: state.messages.map((msg) =>
                    msg._id === tempId ? { ...msg, messageStatus: "failed" } : msg),
                error: error?.response?.message || error?.message,
            }))
            throw error;
        }
    },


    receiveMessage: (message) => {
        if (!message?._id) return;

        const {
            currentConversation,
            currentUser,
            messages,
            conversations,
        } = get();

        const conversationId =
            typeof message.conversation === "object"
                ? message.conversation?._id
                : message.conversation;

        const alreadyExists = messages.some(
            (msg) => msg._id === message._id
        );

        if (
            conversationId === currentConversation &&
            !alreadyExists
        ) {
            set((state) => ({
                messages: [...state.messages, message],
            }));
        }

        set((state) => ({
            conversations: {
                ...state.conversations,
                data: (state.conversations?.data || []).map((conv) => {
                    if (conv._id !== conversationId) return conv;

                    return {
                        ...conv,
                        lastMessage: message,
                        unreadCount:
                            message.receiver?._id === currentUser?._id &&
                                conversationId !== currentConversation
                                ? (conv.unreadCount || 0) + 1
                                : conv.unreadCount || 0,
                    };
                }),
            },
        }));
    },



    // mark as read
    maskMessagesAsRead: async () => {
        const { messages, currentUser } = get();

        if (!messages.length || !currentUser) return;

        const unreadIds = messages
            .filter(
                (msg) =>
                    msg.messageStatus !== 'read' &&
                    msg.receiver?._id === currentUser?._id
            )
            .map((msg) => msg._id).filter(Boolean);

        if (unreadIds.length === 0) return;

        try {
            const { data } = await axiosInstance.put(
                "/chats/messages/read",
                {
                    messageIds: unreadIds
                });

            console.log('message mark as read', data)

            set((state) => ({
                messages: state.messages.map((msg) =>
                    unreadIds.includes(msg._id)
                        ? { ...msg, messageStatus: "read" }
                        : msg
                )
            }));

            const socket = getsocket();

            if (socket) {
                socket.emit("message_read", {
                    messageIds: unreadIds,
                    senderId: messages[0]?.sender?._id
                });
            }
        } catch (error) {
            console.error("failed to mark message as read", error)
        }
    },



    deleteMessage: async (messageId) => {
        try {
            await axiosInstance.delete(`/chats/messages/${messageId}`);

            set((state) => ({
                messages: state.messages?.filter(
                    (msg) => msg?._id !== messageId
                )
            }));

            return true;
        } catch (error) {
            console.log("error deleting message", error);

            set({
                error: error.response?.data?.message || error.message
            });

            return false;
        }
    },


    startTyping: (receiverId) => {
        const { currentConversation } = get();
        const socket = getsocket();

        if (socket && currentConversation && receiverId) {
            socket.emit("typing_start", {
                conversationId: currentConversation,
                receiverId
            });
        }
    },

    stopTyping: (receiverId) => {
        const { currentConversation } = get();
        const socket = getsocket();

        if (socket && currentConversation && receiverId) {
            socket.emit("typing_stop", {
                conversationId: currentConversation,
                receiverId
            });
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

            socket.emit("add_reaction", {
                messageId,
                emoji,
                userId: currentUser._id,
                reactionUserId: currentUser._id,
            });
        } catch (error) {
            console.error("Error adding reaction:", error);
        }
    },

    cleanup: () => {
        set({
            conversations: { data: [] },
            currentConversation: null,
            messages: [],
            loading: false,
            error: null,
            onlineUsers: new Map(),
            typingUsers: new Map(),
        });
    },


}));                                              