// Tests for the WhatsApp-style features: groups, reply/forward/edit/delete, stars, preferences, block.
// Network and socket are mocked, like chatStore.test.js.

const mockHttp = { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() };
jest.mock('../services/url.services', () => ({ __esModule: true, default: mockHttp }));

const mockSocket = { on: jest.fn(), off: jest.fn(), emit: jest.fn() };
jest.mock('../services/chat.services', () => ({ getsocket: () => mockSocket }));

const { useChatStore } = require('./chatStore');
const useUserStore = require('./useUserStore').default;
const useLayoutStore = require('./layoutStore').default;

const ME = 'me';
const group = (id, extra = {}) => ({
    _id: id,
    isGroup: true,
    name: 'Team',
    participants: [{ _id: ME }, { _id: 'amy', username: 'amy' }, { _id: 'bob', username: 'bob' }],
    admins: [ME],
    unreadCount: 0,
    myPreferences: { archived: false, pinned: false, muted: false },
    ...extra,
});
const oneToOne = (id, other = 'amy', extra = {}) => ({
    _id: id,
    isGroup: false,
    participants: [{ _id: ME }, { _id: other }],
    unreadCount: 0,
    ...extra,
});
const groupMessage = (id, conversation, sender = 'amy', extra = {}) => ({
    _id: id,
    conversation,
    sender: { _id: sender, username: sender },
    receiver: null,
    content: 'hello team',
    contentType: 'text',
    createdAt: new Date().toISOString(),
    ...extra,
});

const handler = (event) => mockSocket.on.mock.calls.filter(([e]) => e === event).pop()[1];
const flush = () => new Promise((r) => setTimeout(r, 0));
const convs = () => useChatStore.getState().conversations.data;

beforeAll(() => {
    // jsdom has no object URLs
    URL.createObjectURL = jest.fn(() => 'blob:preview');
    URL.revokeObjectURL = jest.fn();
});

beforeEach(() => {
    jest.clearAllMocks();
    mockHttp.get.mockResolvedValue({ data: { data: [] } });
    mockHttp.put.mockResolvedValue({ data: {} });
    useChatStore.getState().cleanup();
    useChatStore.setState({ currentUser: { _id: ME, username: 'me' } });
    useUserStore.setState({ user: { _id: ME, blocked: [] }, isAuthenticated: true });
    useLayoutStore.setState({ selectedContact: null });
});

describe('group messages', () => {
    test('a group message from someone else bumps the unread badge (groups have no receiver)', () => {
        useChatStore.setState({ conversations: { data: [group('g1')] }, currentConversation: null });
        useChatStore.getState().receiveMessage(groupMessage('m1', 'g1'));
        expect(convs()[0].unreadCount).toBe(1);
        expect(convs()[0].lastMessage._id).toBe('m1');
    });

    test('my own message echoed back (another tab) does not count as unread', () => {
        useChatStore.setState({ conversations: { data: [group('g1')] }, currentConversation: null });
        useChatStore.getState().receiveMessage(groupMessage('m1', 'g1', ME));
        expect(convs()[0].unreadCount).toBe(0);
        expect(mockHttp.put).not.toHaveBeenCalled();
    });

    test('system messages ("Amy added Bob") never count as unread or trigger read receipts', () => {
        useChatStore.setState({ conversations: { data: [group('g1')] }, currentConversation: 'g1', messages: [] });
        useChatStore.getState().receiveMessage(groupMessage('s1', 'g1', 'amy', { contentType: 'system', content: 'Amy added Bob' }));
        expect(convs()[0].unreadCount).toBe(0);
        expect(mockHttp.put).not.toHaveBeenCalled();
    });

    test('an open group chat marks incoming messages read', async () => {
        useChatStore.setState({ conversations: { data: [group('g1')] }, currentConversation: 'g1', messages: [] });
        useChatStore.getState().receiveMessage(groupMessage('m1', 'g1'));
        await flush();
        expect(mockHttp.put).toHaveBeenCalledWith('/chats/messages/read', { messageIds: ['m1'] });
        expect(useChatStore.getState().messages.map((m) => m._id)).toEqual(['m1']);
    });

    test('a muted chat still counts unread but a new message un-archives only non-muted chats', () => {
        useChatStore.setState({
            conversations: {
                data: [
                    group('g1', { myPreferences: { archived: true, pinned: false, muted: false } }),
                    group('g2', { myPreferences: { archived: true, pinned: false, muted: true } }),
                ],
            },
        });
        useChatStore.getState().receiveMessage(groupMessage('a', 'g1'));
        useChatStore.getState().receiveMessage(groupMessage('b', 'g2'));
        expect(convs().find((c) => c._id === 'g1').myPreferences.archived).toBe(false);
        expect(convs().find((c) => c._id === 'g2').myPreferences.archived).toBe(true);
        expect(convs().find((c) => c._id === 'g2').unreadCount).toBe(1);
    });

    test('sending to a group posts the conversationId and optimistic content type matches the file', async () => {
        useChatStore.setState({ conversations: { data: [group('g1')] }, messages: [] });
        let resolvePost;
        mockHttp.post.mockReturnValue(new Promise((r) => { resolvePost = r; }));

        const form = new FormData();
        form.append('senderId', ME);
        form.append('conversationId', 'g1');
        form.append('media', new File(['x'], 'report.pdf', { type: 'application/pdf' }), 'report.pdf');

        const pending = useChatStore.getState().sendMessage(form);
        const optimistic = useChatStore.getState().messages[0];
        expect(optimistic.contentType).toBe('document');
        expect(optimistic.fileName).toBe('report.pdf');
        expect(optimistic.sender.username).toBe('me');
        expect(useChatStore.getState().currentConversation).toBe('g1');

        resolvePost({ data: { data: { _id: 'real', conversation: 'g1', sender: { _id: ME }, contentType: 'document' } } });
        await pending;
        expect(useChatStore.getState().messages.map((m) => m._id)).toEqual(['real']);
    });

    test('a voice note is optimistic "audio" with its duration, and carries the quoted message', async () => {
        useChatStore.setState({ conversations: { data: [group('g1')] }, messages: [] });
        mockHttp.post.mockReturnValue(new Promise(() => {}));
        const form = new FormData();
        form.append('senderId', ME);
        form.append('conversationId', 'g1');
        form.append('media', new File(['x'], 'voice.webm', { type: 'audio/webm' }), 'voice.webm');

        useChatStore.getState().sendMessage(form, {
            kind: 'voice',
            duration: 7,
            replyTo: { _id: 'q1', content: 'quoted', contentType: 'text', sender: { _id: 'amy' } },
        });
        const optimistic = useChatStore.getState().messages[0];
        expect(optimistic.contentType).toBe('audio');
        expect(optimistic.duration).toBe(7);
        expect(optimistic.replyTo._id).toBe('q1');
    });

    test('a 1:1 send never matches a group that merely contains the receiver', async () => {
        useChatStore.setState({ conversations: { data: [group('g1')] }, messages: [] });
        mockHttp.post.mockResolvedValue({ data: { data: { _id: 'r', conversation: 'dm1', sender: { _id: ME } } } });
        const form = new FormData();
        form.append('senderId', ME);
        form.append('receiverId', 'amy');
        form.append('content', 'hi');

        await useChatStore.getState().sendMessage(form);
        // not found locally => conversation list is reloaded to pick up the new 1:1 chat
        expect(mockHttp.get).toHaveBeenCalledWith('/chats/conversations');
    });

    test('the server echo arriving before the POST response does not duplicate the message', async () => {
        useChatStore.setState({ conversations: { data: [oneToOne('c1')] }, messages: [], currentConversation: 'c1' });
        let resolvePost;
        mockHttp.post.mockReturnValue(new Promise((r) => { resolvePost = r; }));
        const form = new FormData();
        form.append('senderId', ME);
        form.append('receiverId', 'amy');
        form.append('content', 'hi');

        const pending = useChatStore.getState().sendMessage(form);
        const real = { _id: 'real', conversation: 'c1', sender: { _id: ME }, content: 'hi' };
        useChatStore.getState().receiveMessage(real); // socket copy first
        resolvePost({ data: { data: real } });
        await pending;
        expect(useChatStore.getState().messages.filter((m) => m._id === 'real')).toHaveLength(1);
    });
});

describe('typing', () => {
    test('typing pings go to every receiver id', () => {
        useChatStore.setState({ currentConversation: 'g1' });
        useChatStore.getState().startTyping(['amy', 'bob']);
        expect(mockSocket.emit).toHaveBeenCalledWith('typing_start', { conversationId: 'g1', receiverIds: ['amy', 'bob'] });
        useChatStore.getState().stopTyping('amy');
        expect(mockSocket.emit).toHaveBeenCalledWith('typing_stop', { conversationId: 'g1', receiverIds: ['amy'] });
    });

    test('getTypingUserIds lists everyone typing in a conversation', () => {
        useChatStore.getState().initsocketListners();
        handler('user_typing')({ userId: 'amy', conversationId: 'g1', isTyping: true });
        handler('user_typing')({ userId: 'bob', conversationId: 'g1', isTyping: true });
        handler('user_typing')({ userId: 'amy', conversationId: 'g1', isTyping: false });
        expect(useChatStore.getState().getTypingUserIds('g1')).toEqual(['bob']);
    });
});

describe('edit / delete / star / forward', () => {
    test('editMessage replaces the message with the server copy', async () => {
        useChatStore.setState({ messages: [{ _id: 'm1', content: 'old', sender: { _id: ME } }] });
        mockHttp.put.mockResolvedValue({ data: { data: { _id: 'm1', content: 'new', edited: true } } });
        await useChatStore.getState().editMessage('m1', 'new');
        expect(mockHttp.put).toHaveBeenCalledWith('/chats/messages/m1', { content: 'new' });
        expect(useChatStore.getState().messages[0]).toMatchObject({ content: 'new', edited: true });
    });

    test('delete for me removes the message; delete for everyone keeps a placeholder', async () => {
        useChatStore.setState({ messages: [{ _id: 'a' }, { _id: 'b', content: 'secret' }] });

        mockHttp.delete.mockResolvedValue({ data: { data: { messageId: 'a' } } });
        await useChatStore.getState().deleteMessage('a', 'me');
        expect(mockHttp.delete).toHaveBeenCalledWith('/chats/messages/a?scope=me');
        expect(useChatStore.getState().messages.map((m) => m._id)).toEqual(['b']);

        mockHttp.delete.mockResolvedValue({ data: { data: { _id: 'b', deletedForEveryone: true, content: '' } } });
        await useChatStore.getState().deleteMessage('b', 'everyone');
        expect(mockHttp.delete).toHaveBeenCalledWith('/chats/messages/b?scope=everyone');
        expect(useChatStore.getState().messages[0]).toMatchObject({ _id: 'b', deletedForEveryone: true, content: '' });
    });

    test('a failed delete leaves the message and reports false', async () => {
        useChatStore.setState({ messages: [{ _id: 'a' }] });
        mockHttp.delete.mockRejectedValue({ response: { data: { Message: 'no' } } });
        expect(await useChatStore.getState().deleteMessage('a', 'me')).toBe(false);
        expect(useChatStore.getState().messages).toHaveLength(1);
    });

    test('message_updated (link preview / edit from the server) merges but never overwrites MY star', () => {
        useChatStore.getState().initsocketListners();
        useChatStore.setState({ messages: [{ _id: 'm1', content: 'x', starred: true }] });
        handler('message_updated')({ _id: 'm1', content: 'x', linkPreview: { url: 'https://a.b' }, starred: undefined });
        expect(useChatStore.getState().messages[0]).toMatchObject({ starred: true, linkPreview: { url: 'https://a.b' } });
    });

    test('message_updated also refreshes the chat-list preview when it is the last message', () => {
        useChatStore.getState().initsocketListners();
        useChatStore.setState({ conversations: { data: [oneToOne('c1', 'amy', { lastMessage: { _id: 'm1', content: 'old' } })] } });
        handler('message_updated')({ _id: 'm1', content: 'edited!' });
        expect(convs()[0].lastMessage.content).toBe('edited!');
    });

    test('toggleStar flips the flag and unstarring removes it from the starred list', async () => {
        useChatStore.setState({ messages: [{ _id: 'm1' }], starredMessages: [{ _id: 'm1', starred: true }] });
        // the server answers with the whole message as I see it
        mockHttp.put.mockResolvedValue({ data: { data: { _id: 'm1', starred: false } } });
        await useChatStore.getState().toggleStar('m1');
        expect(mockHttp.put).toHaveBeenCalledWith('/chats/messages/m1/star');
        expect(useChatStore.getState().messages[0].starred).toBe(false);
        expect(useChatStore.getState().starredMessages).toEqual([]);
    });

    test('fetchStarred stores the list', async () => {
        mockHttp.get.mockResolvedValue({ data: { data: [{ _id: 's1' }] } });
        await useChatStore.getState().fetchStarred();
        expect(mockHttp.get).toHaveBeenCalledWith('/chats/messages/starred');
        expect(useChatStore.getState().starredMessages).toEqual([{ _id: 's1' }]);
    });

    test('forwardMessage posts targets, appends copies that belong to the open chat, and reloads the list', async () => {
        useChatStore.setState({ currentConversation: 'c1', messages: [], conversations: { data: [oneToOne('c1')] } });
        mockHttp.post.mockResolvedValue({ data: { data: [{ _id: 'f1', conversation: 'c1' }, { _id: 'f2', conversation: 'c2' }] } });
        await useChatStore.getState().forwardMessage('m1', [{ conversationId: 'c1' }, { userId: 'bob' }]);
        expect(mockHttp.post).toHaveBeenCalledWith('/chats/messages/forward', {
            messageIds: ['m1'],
            conversationIds: ['c1'],
            userIds: ['bob'],
        });
        expect(useChatStore.getState().messages.map((m) => m._id)).toEqual(['f1']);
        expect(mockHttp.get).toHaveBeenCalledWith('/chats/conversations');
    });

    test('fetchMessageInfo returns the delivered / read lists', async () => {
        mockHttp.get.mockResolvedValue({ data: { data: { delivered: [{ user: { _id: 'amy' }, at: 'x' }], read: [], pending: [{ _id: 'bob' }] } } });
        const info = await useChatStore.getState().fetchMessageInfo('m1');
        expect(mockHttp.get).toHaveBeenCalledWith('/chats/messages/m1/info');
        expect(info.delivered).toHaveLength(1);
        expect(info.pending).toEqual([{ _id: 'bob' }]);
    });
});

describe('preferences (archive / pin / mute)', () => {
    test('applies optimistically and keeps the server value', async () => {
        useChatStore.setState({ conversations: { data: [group('g1')] } });
        let resolvePut;
        mockHttp.put.mockReturnValue(new Promise((r) => { resolvePut = r; }));

        const pending = useChatStore.getState().updatePreferences('g1', { pinned: true });
        expect(convs()[0].myPreferences.pinned).toBe(true); // before the server answers

        resolvePut({ data: { data: { myPreferences: { archived: false, pinned: true, pinnedAt: 'now', muted: false } } } });
        expect(await pending).toEqual({ ok: true });
        expect(convs()[0].myPreferences.pinnedAt).toBe('now');
        expect(mockHttp.put).toHaveBeenCalledWith('/chats/conversations/g1/preferences', { pinned: true });
    });

    test('rolls back and returns the server message when it is rejected (4th pinned chat)', async () => {
        useChatStore.setState({ conversations: { data: [group('g1')] } });
        mockHttp.put.mockRejectedValue({ response: { data: { Message: 'You can only pin 3 chats' } } });
        const result = await useChatStore.getState().updatePreferences('g1', { pinned: true });
        expect(result).toEqual({ ok: false, error: 'You can only pin 3 chats' });
        expect(convs()[0].myPreferences.pinned).toBe(false);
    });
});

describe('group management', () => {
    test('createGroup posts the form and adds the conversation', async () => {
        mockHttp.post.mockResolvedValue({ data: { data: group('g9') } });
        const form = new FormData();
        form.append('name', 'Team');
        const conv = await useChatStore.getState().createGroup(form);
        expect(mockHttp.post).toHaveBeenCalledWith('/chats/groups', form);
        expect(conv._id).toBe('g9');
        expect(convs().map((c) => c._id)).toEqual(['g9']);
    });

    test('add / remove members and admin changes merge the returned conversation', async () => {
        useChatStore.setState({ conversations: { data: [group('g1')] } });

        mockHttp.post.mockResolvedValue({ data: { data: group('g1', { name: 'Team+' }) } });
        await useChatStore.getState().addGroupMembers('g1', ['cat']);
        expect(mockHttp.post).toHaveBeenCalledWith('/chats/groups/g1/members', { userIds: ['cat'] });
        expect(convs()[0].name).toBe('Team+');

        mockHttp.delete.mockResolvedValue({ data: { data: group('g1', { name: 'Team++' }) } });
        await useChatStore.getState().removeGroupMember('g1', 'bob');
        expect(mockHttp.delete).toHaveBeenCalledWith('/chats/groups/g1/members/bob');

        mockHttp.put.mockResolvedValue({ data: { data: group('g1', { admins: [ME, 'amy'] }) } });
        await useChatStore.getState().setGroupAdmin('g1', 'amy', true);
        expect(mockHttp.put).toHaveBeenCalledWith('/chats/groups/g1/admins', { userId: 'amy', isAdmin: true });
        expect(convs()[0].admins).toEqual([ME, 'amy']);

        mockHttp.put.mockResolvedValue({ data: { data: group('g1', { admins: [ME] }) } });
        await useChatStore.getState().setGroupAdmin('g1', 'amy', false);
        expect(mockHttp.put).toHaveBeenLastCalledWith('/chats/groups/g1/admins', { userId: 'amy', isAdmin: false });
    });

    test('a rejected group request throws and records the server message', async () => {
        mockHttp.post.mockRejectedValue({ response: { data: { Message: 'Only admins can add members' } } });
        await expect(useChatStore.getState().addGroupMembers('g1', ['x'])).rejects.toBeDefined();
        expect(useChatStore.getState().error).toBe('Only admins can add members');
    });

    test('leaving a group removes it and closes the open chat', async () => {
        useChatStore.setState({ conversations: { data: [group('g1')] }, currentConversation: 'g1', messages: [{ _id: 'm' }] });
        useLayoutStore.setState({ selectedContact: { _id: 'g1', isGroup: true } });
        mockHttp.post.mockResolvedValue({ data: {} });

        await useChatStore.getState().leaveGroup('g1');
        expect(mockHttp.post).toHaveBeenCalledWith('/chats/groups/g1/leave');
        expect(convs()).toEqual([]);
        expect(useChatStore.getState().currentConversation).toBeNull();
        expect(useLayoutStore.getState().selectedContact).toBeNull();
    });

    test('conversation_removed (kicked from a group) does the same, without touching a different open chat', () => {
        useChatStore.getState().initsocketListners();
        useChatStore.setState({ conversations: { data: [group('g1'), oneToOne('c2')] }, currentConversation: 'c2' });
        useLayoutStore.setState({ selectedContact: { _id: 'amy' } });

        handler('conversation_removed')({ conversationId: 'g1' });
        expect(convs().map((c) => c._id)).toEqual(['c2']);
        expect(useChatStore.getState().currentConversation).toBe('c2');
        expect(useLayoutStore.getState().selectedContact).toEqual({ _id: 'amy' });
    });

    test('conversation_updated adds a new group and merges changes to a known one', () => {
        useChatStore.getState().initsocketListners();
        handler('conversation_updated')(group('g1'));
        handler('conversation_updated')({ _id: 'g1', name: 'Renamed' });
        expect(convs()).toHaveLength(1);
        expect(convs()[0]).toMatchObject({ name: 'Renamed', isGroup: true });
    });

    test('listeners are removed before being added again (no duplicates for the new events)', () => {
        useChatStore.getState().initsocketListners();
        const offs = mockSocket.off.mock.calls.map(([e]) => e);
        expect(offs).toEqual(expect.arrayContaining(['message_updated', 'conversation_updated', 'conversation_removed']));
    });

    test('the "check status" pass skips group conversations', () => {
        mockSocket.emit.mockClear();
        useChatStore.setState({ conversations: { data: [group('g1'), oneToOne('c2', 'carol')] } });
        useChatStore.getState().initsocketListners();
        const asked = mockSocket.emit.mock.calls.filter(([e]) => e === 'get_user_status').map(([, id]) => id);
        expect(asked).toEqual(['carol']);
    });
});

describe('server field names (groupName / groupDescription)', () => {
    const serverGroup = (extra = {}) => {
        const { name, description, ...rest } = group('g7');
        return { ...rest, groupName: 'Server Team', groupDescription: 'about us', ...extra };
    };

    test('the conversation list is normalised to name / description', async () => {
        mockHttp.get.mockResolvedValue({ data: { status: 'success', data: [serverGroup()] } });
        await useChatStore.getState().refreshConversations();
        expect(convs()[0]).toMatchObject({ name: 'Server Team', description: 'about us', groupName: 'Server Team' });
        expect(useChatStore.getState().conversations.status).toBe('success'); // the rest of the payload is kept

        mockHttp.get.mockResolvedValue({ data: { data: [serverGroup({ groupName: 'Again' })] } });
        await useChatStore.getState().fetchConversation();
        expect(convs()[0].name).toBe('Again');
    });

    test('group REST responses and conversation_updated are normalised too', async () => {
        mockHttp.post.mockResolvedValue({ data: { data: serverGroup() } });
        const created = await useChatStore.getState().createGroup(new FormData());
        expect(created.name).toBe('Server Team');
        expect(convs()[0].name).toBe('Server Team');

        useChatStore.getState().initsocketListners();
        handler('conversation_updated')(serverGroup({ groupName: 'Renamed' }));
        expect(convs()[0].name).toBe('Renamed');
    });

    test('a partial update that has no name does not blank the name', () => {
        useChatStore.getState().initsocketListners();
        useChatStore.setState({ conversations: { data: [{ ...group('g1'), name: 'Keep me' }] } });
        handler('conversation_updated')({ _id: 'g1', unreadCount: 3 });
        expect(convs()[0]).toMatchObject({ name: 'Keep me', unreadCount: 3 });
    });
});

describe('block / report', () => {
    test('blocking stores the updated user (with its blocked list)', async () => {
        mockHttp.post.mockResolvedValue({ data: { data: { _id: ME, blocked: ['amy'] } } });
        await useChatStore.getState().blockUser('amy');
        expect(mockHttp.post).toHaveBeenCalledWith('/auth/block/amy');
        expect(useUserStore.getState().user.blocked).toEqual(['amy']);
    });

    test('unblocking updates it again', async () => {
        useUserStore.setState({ user: { _id: ME, blocked: ['amy'] } });
        mockHttp.delete.mockResolvedValue({ data: { data: { _id: ME, blocked: [] } } });
        await useChatStore.getState().unblockUser('amy');
        expect(mockHttp.delete).toHaveBeenCalledWith('/auth/block/amy');
        expect(useUserStore.getState().user.blocked).toEqual([]);
    });

    test('reporting sends the reason', async () => {
        mockHttp.post.mockResolvedValue({ data: { status: 'success' } });
        await useChatStore.getState().reportUser('amy', 'spam');
        expect(mockHttp.post).toHaveBeenCalledWith('/auth/report/amy', { reason: 'spam' });
    });
});

describe('cleanup', () => {
    test('logout also forgets starred messages', () => {
        useChatStore.setState({ starredMessages: [{ _id: 's' }] });
        useChatStore.getState().cleanup();
        expect(useChatStore.getState().starredMessages).toEqual([]);
    });
});
