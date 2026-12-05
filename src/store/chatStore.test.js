// Regression tests for the chat store: live messages, new conversations, optimistic sends, typing, presence.
// The network (axios) and the socket are mocked, so no backend is needed.

const mockHttp = { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() };
jest.mock('../services/url.services', () => ({ __esModule: true, default: mockHttp }));

const mockSocket = { on: jest.fn(), off: jest.fn(), emit: jest.fn() };
jest.mock('../services/chat.services', () => ({ getsocket: () => mockSocket }));

const { useChatStore } = require('./chatStore');

const ME = 'me';
const BOB = 'bob';
const conv = (id, other = BOB, extra = {}) => ({
    _id: id,
    participants: [{ _id: ME }, { _id: other }],
    unreadCount: 0,
    ...extra,
});
const incoming = (id, conversation, extra = {}) => ({
    _id: id,
    conversation,
    sender: { _id: BOB },
    receiver: { _id: ME },
    content: 'hi',
    contentType: 'text',
    messageStatus: 'delivered',
    createdAt: new Date().toISOString(),
    ...extra,
});

// grab a socket handler registered by initsocketListners
const handler = (event) => mockSocket.on.mock.calls.filter(([e]) => e === event).pop()[1];
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
    jest.clearAllMocks();
    mockHttp.get.mockResolvedValue({ data: { data: [] } });
    mockHttp.put.mockResolvedValue({ data: {} });
    useChatStore.getState().cleanup();
    useChatStore.setState({ currentUser: { _id: ME } });
});

describe('receiveMessage', () => {
    test('appends to the open conversation and marks it read right away', async () => {
        useChatStore.setState({
            conversations: { data: [conv('c1')] },
            currentConversation: 'c1',
            messages: [],
        });

        useChatStore.getState().receiveMessage(incoming('m1', 'c1'));
        await flush();

        const { messages, conversations } = useChatStore.getState();
        expect(messages.map((m) => m._id)).toEqual(['m1']);
        expect(conversations.data[0].lastMessage._id).toBe('m1');
        expect(conversations.data[0].unreadCount).toBe(0);
        // the server is told so the sender's ticks turn blue
        expect(mockHttp.put).toHaveBeenCalledWith('/chats/messages/read', { messageIds: ['m1'] });
    });

    test('a message for a conversation that is not open bumps the unread badge and is not shown', () => {
        useChatStore.setState({
            conversations: { data: [conv('c1'), conv('c2', 'carol')] },
            currentConversation: 'c1',
            messages: [],
        });

        useChatStore.getState().receiveMessage(incoming('m2', 'c2', { sender: { _id: 'carol' } }));

        const { messages, conversations } = useChatStore.getState();
        expect(messages).toHaveLength(0);
        expect(conversations.data.find((c) => c._id === 'c2').unreadCount).toBe(1);
        expect(conversations.data.find((c) => c._id === 'c1').unreadCount).toBe(0);
        expect(mockHttp.put).not.toHaveBeenCalled();
    });

    test('the first message from someone new loads the new conversation (it used to be dropped)', async () => {
        useChatStore.setState({ conversations: { data: [] }, currentConversation: null });
        mockHttp.get.mockResolvedValue({ data: { data: [conv('c9')] } });

        useChatStore.getState().receiveMessage(incoming('m3', 'c9'));
        await flush();

        expect(mockHttp.get).toHaveBeenCalledWith('/chats/conversations');
        expect(useChatStore.getState().conversations.data.map((c) => c._id)).toEqual(['c9']);
    });

    test('duplicate deliveries of the same message are ignored', () => {
        useChatStore.setState({ conversations: { data: [conv('c1')] }, currentConversation: 'c1', messages: [] });
        useChatStore.getState().receiveMessage(incoming('m1', 'c1'));
        useChatStore.getState().receiveMessage(incoming('m1', 'c1'));
        expect(useChatStore.getState().messages).toHaveLength(1);
    });
});

describe('sendMessage', () => {
    const form = (content) => {
        const f = new FormData();
        f.append('senderId', ME);
        f.append('receiverId', BOB);
        f.append('content', content);
        return f;
    };

    test('optimistic message belongs to ME (renders on the right) and is replaced by the server copy', async () => {
        useChatStore.setState({ conversations: { data: [conv('c1')] }, messages: [] });
        let resolvePost;
        mockHttp.post.mockReturnValue(new Promise((r) => { resolvePost = r; }));

        const pending = useChatStore.getState().sendMessage(form('hello'));

        const optimistic = useChatStore.getState().messages[0];
        expect(optimistic._id).toMatch(/^temp-/);
        expect(optimistic.sender._id).toBe(ME); // was `senderId`, so MessageBubble put it on the left
        expect(optimistic.messageStatus).toBe('sending');

        resolvePost({ data: { data: { _id: 'real1', conversation: 'c1', content: 'hello', sender: { _id: ME }, receiver: { _id: BOB } } } });
        await pending;

        const { messages, conversations } = useChatStore.getState();
        expect(messages.map((m) => m._id)).toEqual(['real1']);
        expect(conversations.data[0].lastMessage._id).toBe('real1');
    });

    test('does not set a manual multipart Content-Type (the boundary would be lost)', async () => {
        useChatStore.setState({ conversations: { data: [conv('c1')] } });
        mockHttp.post.mockResolvedValue({ data: { data: { _id: 'r', conversation: 'c1' } } });
        await useChatStore.getState().sendMessage(form('x'));
        expect(mockHttp.post.mock.calls[0]).toHaveLength(2); // (url, formData) and no headers config
    });

    test('first message in a brand-new chat: conversation is created locally and reloaded', async () => {
        useChatStore.setState({ conversations: { data: [] }, messages: [] });
        mockHttp.post.mockResolvedValue({ data: { data: { _id: 'r1', conversation: 'cNew', sender: { _id: ME }, receiver: { _id: BOB } } } });
        mockHttp.get.mockResolvedValue({ data: { data: [conv('cNew')] } });

        await useChatStore.getState().sendMessage(form('first!'));

        const s = useChatStore.getState();
        expect(s.currentConversation).toBe('cNew');
        expect(s.messages.map((m) => m._id)).toEqual(['r1']);
        expect(s.conversations.data.map((c) => c._id)).toEqual(['cNew']);
    });

    test('a failed send is marked failed (and the error is surfaced)', async () => {
        useChatStore.setState({ conversations: { data: [conv('c1')] }, messages: [] });
        mockHttp.post.mockRejectedValue({ response: { data: { Message: 'nope' } } });

        await expect(useChatStore.getState().sendMessage(form('x'))).rejects.toBeDefined();

        expect(useChatStore.getState().messages[0].messageStatus).toBe('failed');
        expect(useChatStore.getState().error).toBe('nope');
    });
});

describe('fetchMessages', () => {
    test('a slow response for a chat you already left does not overwrite the current chat', async () => {
        let resolveA;
        mockHttp.get.mockImplementation((url) =>
            url.includes('/cA/')
                ? new Promise((r) => { resolveA = r; })
                : Promise.resolve({ data: { data: [{ _id: 'b1' }] } })
        );

        const a = useChatStore.getState().fetchMessages('cA'); // slow
        await useChatStore.getState().fetchMessages('cB'); // user switched; fast
        resolveA({ data: { data: [{ _id: 'a1' }] } });
        await a;

        expect(useChatStore.getState().currentConversation).toBe('cB');
        expect(useChatStore.getState().messages.map((m) => m._id)).toEqual(['b1']);
    });

    test('opening a chat clears its unread badge locally', async () => {
        useChatStore.setState({ conversations: { data: [conv('c1', BOB, { unreadCount: 4 })] } });
        mockHttp.get.mockResolvedValue({ data: { data: [] } });
        await useChatStore.getState().fetchMessages('c1');
        expect(useChatStore.getState().conversations.data[0].unreadCount).toBe(0);
    });
});

describe('socket listeners', () => {
    beforeEach(() => useChatStore.getState().initsocketListners());

    test('typing indicator is keyed by conversationId (the handler used a different field name)', () => {
        useChatStore.setState({ currentConversation: 'c1' });
        handler('user_typing')({ userId: BOB, conversationId: 'c1', isTyping: true });
        expect(useChatStore.getState().isUserTyping(BOB)).toBe(true);
        handler('user_typing')({ userId: BOB, conversationId: 'c1', isTyping: false });
        expect(useChatStore.getState().isUserTyping(BOB)).toBe(false);
    });

    test('presence updates', () => {
        handler('user_status')({ userId: BOB, isOnline: true, lastSeen: null });
        expect(useChatStore.getState().isUserOnline(BOB)).toBe(true);
        handler('user_status')({ userId: BOB, isOnline: false, lastSeen: 'x' });
        expect(useChatStore.getState().isUserOnline(BOB)).toBe(false);
    });

    test('requestUserStatus asks the server and stores the answer (the event name used to be misspelled)', () => {
        useChatStore.getState().requestUserStatus(BOB);
        const [event, id, callback] = mockSocket.emit.mock.calls.find(([e]) => e === 'get_user_status');
        expect(event).toBe('get_user_status');
        expect(id).toBe(BOB);
        callback({ userId: BOB, isOnline: true, lastSeen: null });
        expect(useChatStore.getState().isUserOnline(BOB)).toBe(true);
    });

    test('status check runs for existing conversations (it destructured a non-existent `Conversation` key)', () => {
        mockSocket.emit.mockClear();
        useChatStore.setState({ conversations: { data: [conv('c1'), conv('c2', 'carol')] } });
        useChatStore.getState().initsocketListners();
        const asked = mockSocket.emit.mock.calls.filter(([e]) => e === 'get_user_status').map(([, id]) => id);
        expect(asked.sort()).toEqual([BOB, 'carol']);
    });

    test('delete / status-update events mutate the open chat', () => {
        useChatStore.setState({ messages: [{ _id: 'm1', messageStatus: 'delivered' }, { _id: 'm2' }] });
        handler('message_status_update')({ messageId: 'm1', messageStatus: 'read' });
        expect(useChatStore.getState().messages[0].messageStatus).toBe('read');
        handler('message_deleted')({ deletedMessageId: 'm2' });
        expect(useChatStore.getState().messages.map((m) => m._id)).toEqual(['m1']);
    });

    test('registering twice does not stack duplicate listeners', () => {
        useChatStore.getState().initsocketListners();
        const offs = mockSocket.off.mock.calls.map(([e]) => e);
        expect(offs).toEqual(expect.arrayContaining(['receive_message', 'user_typing', 'user_status', 'message_deleted']));
    });
});

describe('resetCurrentChat / cleanup', () => {
    test('leaving a chat clears messages and the current conversation', () => {
        useChatStore.setState({ currentConversation: 'c1', messages: [{ _id: 'm' }] });
        useChatStore.getState().resetCurrentChat();
        expect(useChatStore.getState().currentConversation).toBeNull();
        expect(useChatStore.getState().messages).toEqual([]);
    });

    test('cleanup (logout) also forgets the current user', () => {
        useChatStore.getState().cleanup();
        expect(useChatStore.getState().currentUser).toBeNull();
    });
});
