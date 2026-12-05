// Render tests for the chat UI (reply / edit / delete / voice / groups / archive / pin / block ...).
// Network, socket and toasts are mocked; the real stores and components are used.

import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// react-router-dom v7 ships an exports map that CRA's Jest 27 cannot resolve, so the router is stubbed.
jest.mock('react-router-dom', () => {
    const R = require('react');
    return {
        MemoryRouter: ({ children }) => R.createElement(R.Fragment, null, children),
        Link: ({ to, children, ...rest }) => R.createElement('a', { href: to, ...rest }, children),
        useLocation: () => ({ pathname: '/' }),
    };
});
const { MemoryRouter } = require('react-router-dom');

const mockHttp = { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() };
jest.mock('../../services/url.services', () => ({ __esModule: true, default: mockHttp }));

const mockSocket = { on: jest.fn(), off: jest.fn(), emit: jest.fn() };
jest.mock('../../services/chat.services', () => ({ getsocket: () => mockSocket }));

jest.mock('react-toastify', () => ({
    toast: { error: jest.fn(), info: jest.fn(), success: jest.fn() },
    ToastContainer: () => null,
}));

const mockGetAllUsers = jest.fn();
jest.mock('../../services/user.services', () => ({ getAllUsers: (...a) => mockGetAllUsers(...a) }));

const { toast } = require('react-toastify');
const { useChatStore } = require('../../store/chatStore');
const useUserStore = require('../../store/useUserStore').default;
const useLayoutStore = require('../../store/layoutStore').default;
const useGroupCallStore = require('../../store/groupCallStore').default;
const useVideoCallStore = require('../../store/videoCallStore').default;
const ChatWindow = require('./ChatWindow').default;
const ChatList = require('./ChatList').default;
const MessageBubble = require('./MessageBubble').default;
const VoiceRecorder = require('./VoiceRecorder').default;
const CreateGroupModal = require('./CreateGroupModal').default;
const ChatInfoPanel = require('./ChatInfoPanel').default;
const Calls = require('../CallSection/Calls').default;

const ME = { _id: 'me', username: 'me', blocked: [] };
const AMY = { _id: 'amy', username: 'amy', profilePicture: 'amy.png' };
const BOB = { _id: 'bob', username: 'bob', profilePicture: 'bob.png' };
const now = () => new Date().toISOString();

const team = (extra = {}) => ({
    _id: 'g1', isGroup: true, name: 'Team', groupPicture: '', description: 'work stuff',
    participants: [ME, AMY, BOB], admins: ['me'], unreadCount: 0,
    myPreferences: { archived: false, pinned: false, muted: false }, ...extra,
});
const dm = (id, other, extra = {}) => ({
    _id: id, isGroup: false, participants: [ME, other], unreadCount: 0,
    myPreferences: { archived: false, pinned: false, muted: false }, ...extra,
});
const msg = (id, extra = {}) => ({
    _id: id, conversation: 'g1', sender: AMY, content: `text ${id}`, contentType: 'text',
    messageStatus: 'delivered', createdAt: now(), ...extra,
});

const seedStores = ({ conversations = [], selected = null, user = ME } = {}) => {
    useUserStore.setState({ user, isAuthenticated: true });
    useChatStore.getState().cleanup();
    useChatStore.setState({ currentUser: user, conversations: { data: conversations } });
    useLayoutStore.setState({ selectedContact: selected });
};

const serve = ({ conversations, messages = [] }) => {
    mockHttp.get.mockImplementation((url) => {
        if (url === '/chats/conversations') return Promise.resolve({ data: { data: conversations } });
        if (url.endsWith('/messages')) return Promise.resolve({ data: { data: messages } });
        return Promise.resolve({ data: { data: [] } });
    });
};

const openMenuOf = (text, item) => {
    const bubble = screen.getByText(text).closest('[id^="msg-"]');
    fireEvent.click(within(bubble).getByLabelText('Message options'));
    return within(bubble).getByText(item);
};

beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
    URL.createObjectURL = jest.fn(() => 'blob:x');
    URL.revokeObjectURL = jest.fn();
});

beforeEach(() => {
    jest.clearAllMocks();
    mockHttp.put.mockResolvedValue({ data: {} });
    mockHttp.post.mockResolvedValue({ data: { data: { _id: 'new', conversation: 'g1', sender: ME, content: 'x', contentType: 'text' } } });
    mockHttp.delete.mockResolvedValue({ data: { data: {} } });
    mockGetAllUsers.mockResolvedValue({ status: 'success', data: [AMY, BOB, { _id: 'cat', username: 'cat' }] });
    useGroupCallStore.getState().reset();
    useVideoCallStore.getState().endCall();
});

// ---------------------------------------------------------------------------------------------
describe('MessageBubble', () => {
    const renderBubble = (message, props = {}) =>
        render(
            <MessageBubble
                message={message}
                theme="light"
                currentUser={ME}
                onReply={jest.fn()}
                onForward={jest.fn()}
                onStar={jest.fn()}
                onEdit={jest.fn()}
                onInfo={jest.fn()}
                onDelete={jest.fn()}
                {...props}
            />
        );

    test('text with a link preview card and a clickable link', () => {
        renderBubble(msg('1', { content: 'look https://example.com/x', linkPreview: { url: 'https://example.com/x', title: 'Example', description: 'desc' } }));
        expect(screen.getByText('Example')).toBeInTheDocument();
        const links = screen.getAllByRole('link');
        expect(links.every((l) => l.getAttribute('target') === '_blank')).toBe(true);
    });

    test('reply quote, forwarded label, edited label and star', () => {
        renderBubble(msg('1', {
            forwarded: true, edited: true, starred: true,
            replyTo: { _id: 'q', content: 'the original', contentType: 'text', sender: BOB },
        }), { onJumpTo: jest.fn() });
        expect(screen.getByText('Forwarded')).toBeInTheDocument();
        expect(screen.getByText('edited')).toBeInTheDocument();
        expect(screen.getByText('the original')).toBeInTheDocument();
        expect(screen.getByText('bob')).toBeInTheDocument();
    });

    test('a message the server marks with editedAt (not an `edited` flag) shows "edited"', () => {
        renderBubble(msg('1', { editedAt: now() }));
        expect(screen.getByText('edited')).toBeInTheDocument();
    });

    test('clicking the quote jumps to the original', () => {
        const onJumpTo = jest.fn();
        renderBubble(msg('1', { replyTo: { _id: 'q', content: 'orig', contentType: 'text', sender: BOB } }), { onJumpTo });
        fireEvent.click(screen.getByText('orig'));
        expect(onJumpTo).toHaveBeenCalledWith('q');
    });

    test('deleted for everyone shows a placeholder and hides content, reactions and most actions', () => {
        renderBubble(msg('1', { sender: ME, content: 'secret', deletedForEveryone: true, reactions: [{ emoji: '👍' }] }));
        expect(screen.getByText('You deleted this message')).toBeInTheDocument();
        expect(screen.queryByText('secret')).toBeNull();
        expect(screen.queryByText('👍')).toBeNull();
        fireEvent.click(screen.getByLabelText('Message options'));
        expect(screen.queryByText('Reply')).toBeNull();
        expect(screen.queryByText('Forward')).toBeNull();
        expect(screen.getByText('Delete')).toBeInTheDocument();
    });

    test('voice note renders an audio player with its duration; document renders a download link', () => {
        const { container, unmount } = renderBubble(msg('1', { contentType: 'audio', imageOrVideoUrl: 'https://cdn/a.webm', duration: 65 }));
        expect(container.querySelector('audio').getAttribute('src')).toBe('https://cdn/a.webm');
        expect(screen.getByText(/1:05/)).toBeInTheDocument();
        unmount();

        renderBubble(msg('2', { contentType: 'document', imageOrVideoUrl: 'https://cdn/cv.pdf', fileName: 'cv.pdf', fileSize: 2048 }));
        const link = screen.getByText('cv.pdf').closest('a');
        expect(link.getAttribute('href')).toBe('https://cdn/cv.pdf');
        expect(screen.getByText('2.0 KB')).toBeInTheDocument();
    });

    test('system messages are a centred notice without a menu', () => {
        renderBubble(msg('1', { contentType: 'system', content: 'amy added bob' }));
        expect(screen.getByText('amy added bob')).toBeInTheDocument();
        expect(screen.queryByLabelText('Message options')).toBeNull();
    });

    test('group chats show the sender name on others\' messages only', () => {
        const { unmount } = renderBubble(msg('1'), { isGroup: true });
        expect(screen.getByText('amy')).toBeInTheDocument();
        unmount();
        renderBubble(msg('2', { sender: ME }), { isGroup: true });
        expect(screen.queryByText('me')).toBeNull();
    });

    test('menu: others\' messages offer reply/forward/star/delete but not info or edit', () => {
        renderBubble(msg('1'));
        fireEvent.click(screen.getByLabelText('Message options'));
        ['Reply', 'Copy', 'Forward', 'Star', 'Delete'].forEach((t) => expect(screen.getByText(t)).toBeInTheDocument());
        expect(screen.queryByText('Message info')).toBeNull();
        expect(screen.queryByText('Edit')).toBeNull();
    });

    test('menu: my recent text offers info and edit; an old one does not offer edit', () => {
        const { unmount } = renderBubble(msg('1', { sender: ME }));
        fireEvent.click(screen.getByLabelText('Message options'));
        expect(screen.getByText('Message info')).toBeInTheDocument();
        expect(screen.getByText('Edit')).toBeInTheDocument();
        unmount();

        renderBubble(msg('2', { sender: ME, createdAt: new Date(Date.now() - 20 * 60 * 1000).toISOString() }));
        fireEvent.click(screen.getByLabelText('Message options'));
        expect(screen.queryByText('Edit')).toBeNull();
    });

    test('menu actions receive the message', () => {
        const message = msg('1', { sender: ME });
        const props = { onReply: jest.fn(), onForward: jest.fn(), onStar: jest.fn(), onEdit: jest.fn(), onInfo: jest.fn(), onDelete: jest.fn() };
        renderBubble(message, props);

        [['Reply', 'onReply'], ['Forward', 'onForward'], ['Star', 'onStar'], ['Message info', 'onInfo'], ['Edit', 'onEdit'], ['Delete', 'onDelete']].forEach(([label, fn]) => {
            fireEvent.click(screen.getByLabelText('Message options'));
            fireEvent.click(screen.getByText(label));
            expect(props[fn]).toHaveBeenCalledWith(message);
        });
    });

    test('search highlight marks the matching text', () => {
        const { container } = renderBubble(msg('1', { content: 'find the needle here' }), { highlight: 'needle' });
        expect(container.querySelector('mark').textContent).toBe('needle');
    });
});

// ---------------------------------------------------------------------------------------------
describe('ChatWindow (group chat)', () => {
    const groupContact = { _id: 'g1', isGroup: true, username: 'Team' };
    const mine = msg('m-mine', { sender: ME, content: 'my own note' });
    const theirs = msg('m-amy', { content: 'hello from amy' });
    const sys = msg('m-sys', { contentType: 'system', content: 'amy added bob', sender: AMY });

    const open = async (extra = {}) => {
        const conversations = [team(extra)];
        seedStores({ conversations, selected: groupContact });
        serve({ conversations, messages: [sys, theirs, mine] });
        render(<ChatWindow selectedContact={groupContact} setSelectedContact={jest.fn()} />);
        await screen.findByText('hello from amy');
    };

    test('shows the group header (name, members), sender names and system notices', async () => {
        await open();
        expect(screen.getByText('Team')).toBeInTheDocument();
        expect(screen.getByText('You, amy, bob')).toBeInTheDocument();
        expect(screen.getByText('amy')).toBeInTheDocument(); // sender label above amy's message
        expect(screen.getByText('amy added bob')).toBeInTheDocument();
    });

    test('a group served with the server field names (groupName) still shows its name', async () => {
        const served = { ...team(), groupName: 'Server Team' };
        delete served.name;
        seedStores({ conversations: [served], selected: groupContact });
        serve({ conversations: [served], messages: [theirs] });
        render(<ChatWindow selectedContact={groupContact} setSelectedContact={jest.fn()} />);
        await screen.findByText('hello from amy');
        expect(screen.getByText('Server Team')).toBeInTheDocument();
    });

    test('shows "amy is typing..." for a group', async () => {
        await open();
        act(() => {
            useChatStore.setState({ typingUsers: new Map([['g1', new Set(['amy', 'bob'])]]) });
        });
        expect(screen.getByText('amy, bob are typing...')).toBeInTheDocument();
    });

    test('sending posts the conversationId (not a receiverId)', async () => {
        await open();
        const input = screen.getByPlaceholderText('Type a message');
        fireEvent.change(input, { target: { value: 'hi team' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        await waitFor(() => expect(mockHttp.post).toHaveBeenCalled());
        const [url, form] = mockHttp.post.mock.calls[0];
        expect(url).toBe('/chats/send-message');
        expect(form.get('conversationId')).toBe('g1');
        expect(form.get('receiverId')).toBeNull();
        expect(form.get('content')).toBe('hi team');
    });

    test('typing pings go to all other members', async () => {
        await open();
        fireEvent.change(screen.getByPlaceholderText('Type a message'), { target: { value: 'typing…' } });
        await waitFor(() =>
            expect(mockSocket.emit).toHaveBeenCalledWith('typing_start', { conversationId: 'g1', receiverIds: ['amy', 'bob'] })
        );
    });

    test('reply: choose Reply, see the quote bar, and the send carries replyTo', async () => {
        await open();
        fireEvent.click(openMenuOf('hello from amy', 'Reply'));

        const banner = screen.getByText('hello from amy', { selector: 'p.truncate' });
        expect(banner).toBeInTheDocument();

        const input = screen.getByPlaceholderText('Type a message');
        fireEvent.change(input, { target: { value: 'agreed' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        await waitFor(() => expect(mockHttp.post).toHaveBeenCalled());
        expect(mockHttp.post.mock.calls[0][1].get('replyTo')).toBe('m-amy');
        // the quote bar is gone after sending
        await waitFor(() => expect(screen.queryAllByText('hello from amy', { selector: 'p.truncate' })).toHaveLength(0));
    });

    test('edit: pre-fills the composer, saves with PUT, and Escape cancels', async () => {
        await open();
        fireEvent.click(openMenuOf('my own note', 'Edit'));

        const input = screen.getByPlaceholderText('Type a message');
        expect(input.value).toBe('my own note');
        expect(screen.getByText('Editing message')).toBeInTheDocument();

        mockHttp.put.mockResolvedValue({ data: { data: { _id: 'm-mine', content: 'fixed note', edited: true } } });
        fireEvent.change(input, { target: { value: 'fixed note' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        await waitFor(() => expect(mockHttp.put).toHaveBeenCalledWith('/chats/messages/m-mine', { content: 'fixed note' }));
        expect(await screen.findByText('fixed note')).toBeInTheDocument();
        expect(screen.queryByText('Editing message')).toBeNull();
        expect(mockHttp.post).not.toHaveBeenCalled(); // an edit is not a new message
    });

    test('Escape leaves edit mode and clears the draft', async () => {
        await open();
        fireEvent.click(openMenuOf('my own note', 'Edit'));
        const input = screen.getByPlaceholderText('Type a message');
        fireEvent.keyDown(input, { key: 'Escape' });
        expect(screen.queryByText('Editing message')).toBeNull();
        expect(input.value).toBe('');
    });

    test('delete: my message offers "for everyone" and "for me"; others\' only "for me"', async () => {
        await open();

        fireEvent.click(openMenuOf('hello from amy', 'Delete'));
        expect(screen.getByText('Delete for me')).toBeInTheDocument();
        expect(screen.queryByText('Delete for everyone')).toBeNull();
        fireEvent.click(screen.getByText('Cancel'));

        fireEvent.click(openMenuOf('my own note', 'Delete'));
        fireEvent.click(screen.getByText('Delete for everyone'));
        await waitFor(() => expect(mockHttp.delete).toHaveBeenCalledWith('/chats/messages/m-mine?scope=everyone'));
    });

    test('star calls the API', async () => {
        await open();
        mockHttp.put.mockResolvedValue({ data: { data: { messageId: 'm-amy', starred: true } } });
        fireEvent.click(openMenuOf('hello from amy', 'Star'));
        await waitFor(() => expect(mockHttp.put).toHaveBeenCalledWith('/chats/messages/m-amy/star'));
        expect(useChatStore.getState().messages.find((m) => m._id === 'm-amy').starred).toBe(true);
    });

    test('forward: pick chats, send, and the API gets the targets', async () => {
        await open();
        mockHttp.post.mockResolvedValue({ data: { data: [] } });
        fireEvent.click(openMenuOf('hello from amy', 'Forward'));

        const dialog = await screen.findByRole('dialog');
        fireEvent.click(within(dialog).getByText('Team'));
        fireEvent.click(within(dialog).getByRole('button', { name: /^Forward/ }));

        await waitFor(() =>
            expect(mockHttp.post).toHaveBeenCalledWith('/chats/messages/forward', { messageIds: ['m-amy'], conversationIds: ['g1'], userIds: [] })
        );
    });

    test('forward is capped at 5 chats', async () => {
        await open();
        mockGetAllUsers.mockResolvedValue({ status: 'success', data: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'].map((id) => ({ _id: id, username: id })) });
        fireEvent.click(openMenuOf('hello from amy', 'Forward'));
        const dialog = await screen.findByRole('dialog');
        await within(dialog).findByText('u6');

        ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'].forEach((id) => fireEvent.click(within(dialog).getByText(id)));
        expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('at most 5'));
        expect(within(dialog).getByRole('button', { name: 'Forward (5)' })).toBeInTheDocument();
    });

    test('message info shows who read and who got it', async () => {
        await open();
        mockHttp.get.mockImplementation((url) => {
            // the server's "delivered" list includes the people who already read it
            if (url.endsWith('/info')) return Promise.resolve({ data: { data: { delivered: [{ user: AMY, at: now() }, { user: BOB, at: now() }], read: [{ user: AMY, at: now() }], pending: [{ _id: 'cat', username: 'cat' }] } } });
            if (url === '/chats/conversations') return Promise.resolve({ data: { data: [team()] } });
            return Promise.resolve({ data: { data: [] } });
        });
        fireEvent.click(openMenuOf('my own note', 'Message info'));
        const dialog = await screen.findByRole('dialog');
        await within(dialog).findByText('Read by');
        expect(within(dialog).getAllByText('amy')).toHaveLength(1); // read, so not repeated under "Delivered"
        expect(within(dialog).getByText('bob')).toBeInTheDocument();
        expect(within(dialog).getByText('Not delivered yet')).toBeInTheDocument();
        expect(within(dialog).getByText('cat')).toBeInTheDocument();
    });

    test('in-chat search highlights and counts matches', async () => {
        await open();
        fireEvent.click(screen.getByLabelText('Search in chat'));
        fireEvent.change(screen.getByPlaceholderText('Search in this chat'), { target: { value: 'hello' } });
        expect(await screen.findByText('1 of 1')).toBeInTheDocument();
        expect(document.querySelector('mark').textContent).toBe('hello');

        fireEvent.change(screen.getByPlaceholderText('Search in this chat'), { target: { value: 'zzz' } });
        expect(await screen.findByText('No results')).toBeInTheDocument();
    });

    test('empty composer shows the mic; typing swaps it for send', async () => {
        await open();
        expect(screen.getByLabelText('Record voice message')).toBeInTheDocument();
        expect(screen.queryByLabelText('Send')).toBeNull();
        fireEvent.change(screen.getByPlaceholderText('Type a message'), { target: { value: 'x' } });
        expect(screen.getByLabelText('Send')).toBeInTheDocument();
        expect(screen.queryByLabelText('Record voice message')).toBeNull();
    });

    test('attach menu offers photos/videos and documents; a document is previewed as a file card and sent', async () => {
        await open();
        fireEvent.click(screen.getByLabelText('Attach'));
        expect(screen.getByText(/Photos/)).toBeInTheDocument();
        expect(screen.getByText('Document')).toBeInTheDocument();

        const docInput = document.querySelectorAll('input[type="file"]')[1];
        expect(docInput.getAttribute('accept')).toContain('.pdf');
        const file = new File(['pdf'], 'report.pdf', { type: 'application/pdf' });
        fireEvent.change(docInput, { target: { files: [file] } });

        expect(await screen.findByText('report.pdf')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('Send'));
        await waitFor(() => expect(mockHttp.post).toHaveBeenCalled());
        expect(mockHttp.post.mock.calls[0][1].get('media').name).toBe('report.pdf');
    });

    test('files over 50 MB are rejected with a message', async () => {
        await open();
        fireEvent.click(screen.getByLabelText('Attach'));
        const input = document.querySelectorAll('input[type="file"]')[1];
        const big = new File(['x'], 'huge.zip', { type: 'application/zip' });
        Object.defineProperty(big, 'size', { value: 60 * 1024 * 1024 });
        fireEvent.change(input, { target: { files: [big] } });
        expect(toast.error).toHaveBeenCalledWith('Files can be at most 50 MB');
        expect(screen.queryByText('huge.zip')).toBeNull();
    });

    test('call buttons start a GROUP call (not a 1:1 call)', async () => {
        await open();
        const startCall = jest.spyOn(useGroupCallStore.getState(), 'startCall').mockImplementation(() => {});
        useGroupCallStore.setState({ startCall });

        fireEvent.click(screen.getByLabelText('Video call'));
        expect(startCall).toHaveBeenCalledWith(expect.objectContaining({ _id: 'g1' }), 'video');
        fireEvent.click(screen.getByLabelText('Voice call'));
        expect(startCall).toHaveBeenLastCalledWith(expect.objectContaining({ _id: 'g1' }), 'audio');
    });

    test('header menu: mute and pin go through the preferences API; the 3-pin limit error is shown', async () => {
        await open();
        fireEvent.click(screen.getByLabelText('Menu'));
        fireEvent.click(screen.getByText('Mute notifications'));
        await waitFor(() => expect(mockHttp.put).toHaveBeenCalledWith('/chats/conversations/g1/preferences', { muted: true }));

        mockHttp.put.mockRejectedValue({ response: { data: { Message: 'You can pin at most 3 chats' } } });
        fireEvent.click(screen.getByLabelText('Menu'));
        fireEvent.click(screen.getByText('Pin chat'));
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('You can pin at most 3 chats'));
    });

    test('Starred messages opens the starred list', async () => {
        await open();
        mockHttp.get.mockImplementation((url) => {
            if (url === '/chats/messages/starred') return Promise.resolve({ data: { data: [msg('s1', { content: 'keep me', starred: true })] } });
            if (url === '/chats/conversations') return Promise.resolve({ data: { data: [team()] } });
            return Promise.resolve({ data: { data: [] } });
        });
        fireEvent.click(screen.getByLabelText('Menu'));
        fireEvent.click(screen.getByText('Starred messages'));
        expect(await screen.findByText('keep me')).toBeInTheDocument();
    });
});

// ---------------------------------------------------------------------------------------------
describe('ChatWindow (1:1 chat)', () => {
    const contact = AMY;
    const open = async (user = ME) => {
        const conversations = [dm('c1', AMY), team()];
        seedStores({ conversations, selected: contact, user });
        serve({ conversations, messages: [msg('d1', { conversation: 'c1', content: 'dm hello' })] });
        render(<ChatWindow selectedContact={contact} setSelectedContact={jest.fn()} />);
        await screen.findByText('dm hello');
    };

    test('does not mix up with a group that also contains the contact (messages come from the 1:1 thread)', async () => {
        await open();
        expect(mockHttp.get).toHaveBeenCalledWith('/chats/conversations/c1/messages');
        expect(mockHttp.get).not.toHaveBeenCalledWith('/chats/conversations/g1/messages');
    });

    test('sends with receiverId and no conversationId', async () => {
        await open();
        const input = screen.getByPlaceholderText('Type a message');
        fireEvent.change(input, { target: { value: 'yo' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        await waitFor(() => expect(mockHttp.post).toHaveBeenCalled());
        const form = mockHttp.post.mock.calls[0][1];
        expect(form.get('receiverId')).toBe('amy');
        expect(form.get('conversationId')).toBeNull();
    });

    test('a contact I blocked: composer is replaced by an unblock prompt, and calling is refused', async () => {
        await open({ ...ME, blocked: ['amy'] });
        expect(screen.getByText(/You blocked amy/)).toBeInTheDocument();
        expect(screen.queryByPlaceholderText('Type a message')).toBeNull();

        fireEvent.click(screen.getByLabelText('Voice call'));
        expect(toast.error).toHaveBeenCalledWith('Unblock this contact to call them');

        mockHttp.delete.mockResolvedValue({ data: { data: { ...ME, blocked: [] } } });
        fireEvent.click(screen.getByText('Unblock'));
        await waitFor(() => expect(mockHttp.delete).toHaveBeenCalledWith('/auth/block/amy'));
        expect(await screen.findByPlaceholderText('Type a message')).toBeInTheDocument();
    });

    test('voice call starts a 1:1 audio call when the contact is online', async () => {
        await open();
        const initiateCall = jest.fn();
        useVideoCallStore.setState({ initiateCall });
        act(() => {
            useChatStore.setState({ onlineUsers: new Map([['amy', { isOnline: true }]]) });
        });
        fireEvent.click(screen.getByLabelText('Voice call'));
        expect(initiateCall).toHaveBeenCalledWith(expect.objectContaining({ receiverId: 'amy', callType: 'audio' }));
    });

    test('calling an offline contact explains why instead of ringing', async () => {
        await open();
        useVideoCallStore.setState({ initiateCall: jest.fn() });
        fireEvent.click(screen.getByLabelText('Video call'));
        expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('offline'));
        expect(useVideoCallStore.getState().initiateCall).not.toHaveBeenCalled();
    });
});

// ---------------------------------------------------------------------------------------------
describe('VoiceRecorder', () => {
    class FakeRecorder {
        constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm;codecs=opus'; }
        start() { this.state = 'recording'; setTimeout(() => this.ondataavailable?.({ data: new Blob(['abc']) }), 0); }
        stop() { this.state = 'inactive'; this.onstop?.(); }
    }
    FakeRecorder.isTypeSupported = () => true;

    let track;
    beforeEach(() => {
        track = { stop: jest.fn() };
        global.MediaRecorder = FakeRecorder;
        navigator.mediaDevices = { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [track] }) };
    });

    test('sending produces an audio file (codec suffix stripped) and releases the microphone', async () => {
        const onSend = jest.fn();
        const onCancel = jest.fn();
        render(<VoiceRecorder theme="light" onSend={onSend} onCancel={onCancel} />);
        await screen.findByText('Recording…');
        await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

        fireEvent.click(screen.getByLabelText('Send voice message'));
        expect(onSend).toHaveBeenCalledTimes(1);
        const [file, seconds] = onSend.mock.calls[0];
        expect(file.type).toBe('audio/webm');
        expect(file.name).toMatch(/^voice-\d+\.webm$/);
        expect(seconds).toBeGreaterThanOrEqual(1);
        expect(track.stop).toHaveBeenCalled();
        expect(onCancel).not.toHaveBeenCalled();
    });

    test('discarding sends nothing', async () => {
        const onSend = jest.fn();
        const onCancel = jest.fn();
        render(<VoiceRecorder theme="light" onSend={onSend} onCancel={onCancel} />);
        await screen.findByText('Recording…');
        await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

        fireEvent.click(screen.getByLabelText('Discard recording'));
        expect(onSend).not.toHaveBeenCalled();
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(track.stop).toHaveBeenCalled();
    });

    test('a denied microphone cancels with a readable error', async () => {
        navigator.mediaDevices.getUserMedia.mockRejectedValue(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
        const onCancel = jest.fn();
        render(<VoiceRecorder theme="light" onSend={jest.fn()} onCancel={onCancel} />);
        await waitFor(() => expect(onCancel).toHaveBeenCalled());
        expect(onCancel.mock.calls[0][0].message).toBe('Microphone permission was denied');
    });

    test('leaving the chat mid-recording discards it and frees the mic', async () => {
        const onSend = jest.fn();
        const { unmount } = render(<VoiceRecorder theme="light" onSend={onSend} onCancel={jest.fn()} />);
        await screen.findByText('Recording…');
        await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
        unmount();
        expect(onSend).not.toHaveBeenCalled();
        expect(track.stop).toHaveBeenCalled();
    });
});

// ---------------------------------------------------------------------------------------------
describe('ChatList', () => {
    const contacts = [AMY, BOB, { _id: 'cat', username: 'cat' }];
    const t = (minsAgo) => new Date(Date.now() - minsAgo * 60000).toISOString();

    const renderList = (conversations, extraContacts = contacts) => {
        seedStores({ conversations });
        serve({ conversations });
        return render(
            <MemoryRouter>
                <ChatList contacts={extraContacts} />
            </MemoryRouter>
        );
    };

    const titles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent).filter((x) => x !== 'Chats' && x !== 'Archived');

    test('shows groups and 1:1 chats, then contacts without a chat; unread badge and previews', () => {
        renderList([
            dm('c1', AMY, { unreadCount: 2, lastMessage: msg('a', { conversation: 'c1', createdAt: t(5) }) }),
            team({ unreadCount: 0, lastMessage: msg('b', { content: 'standup at 10', createdAt: t(1) }) }),
        ]);
        expect(titles()).toEqual(['Team', 'amy', 'bob', 'cat']);
        expect(screen.getByText('amy: standup at 10')).toBeInTheDocument(); // group preview is prefixed with the sender
        expect(screen.getByText('2')).toBeInTheDocument();
    });

    test('pinned chats come first even when older; muted shows the muted icon and a grey badge', () => {
        renderList([
            dm('c1', AMY, { lastMessage: msg('a', { conversation: 'c1', createdAt: t(1) }) }),
            dm('c2', BOB, { lastMessage: msg('b', { conversation: 'c2', createdAt: t(500) }), myPreferences: { archived: false, pinned: true, pinnedAt: t(10), muted: true }, unreadCount: 4 }),
        ], [AMY, BOB]);
        expect(titles()).toEqual(['bob', 'amy']);
        expect(screen.getByTitle('Pinned')).toBeInTheDocument();
        expect(screen.getByTitle('Muted')).toBeInTheDocument();
        expect(screen.getByText('4').className).toContain('bg-gray-500');
    });

    test('archived chats are hidden behind an Archived row, and the contact is not re-listed as a new chat', () => {
        renderList([
            dm('c1', AMY, { myPreferences: { archived: true, pinned: false, muted: false } }),
            dm('c2', BOB),
        ], [AMY, BOB]);
        expect(titles()).toEqual(['bob']);

        fireEvent.click(screen.getByText('Archived'));
        expect(titles()).toEqual(['amy']);
        fireEvent.click(screen.getByLabelText('Back to chats'));
        expect(titles()).toEqual(['bob']);
    });

    test('searching finds archived chats too', () => {
        renderList([dm('c1', AMY, { myPreferences: { archived: true, pinned: false, muted: false } })], [AMY]);
        fireEvent.change(screen.getByPlaceholderText('Search or start new chat'), { target: { value: 'am' } });
        expect(titles()).toEqual(['amy']);
    });

    test('row menu: pin / mute / archive call the preferences API', async () => {
        renderList([dm('c1', AMY)], [AMY]);
        const row = screen.getByText('amy').closest('div.group');

        fireEvent.click(within(row).getByLabelText('Chat options'));
        fireEvent.click(screen.getByText('Pin chat'));
        await waitFor(() => expect(mockHttp.put).toHaveBeenCalledWith('/chats/conversations/c1/preferences', { pinned: true }));

        fireEvent.click(within(row).getByLabelText('Chat options'));
        fireEvent.click(screen.getByText('Archive chat'));
        await waitFor(() => expect(mockHttp.put).toHaveBeenCalledWith('/chats/conversations/c1/preferences', { archived: true }));
    });

    test('a rejected pin (limit reached) is rolled back and reported', async () => {
        renderList([dm('c1', AMY)], [AMY]);
        mockHttp.put.mockRejectedValue({ response: { data: { Message: 'You can pin at most 3 chats' } } });
        const row = screen.getByText('amy').closest('div.group');
        fireEvent.click(within(row).getByLabelText('Chat options'));
        fireEvent.click(screen.getByText('Pin chat'));
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('You can pin at most 3 chats'));
        expect(screen.queryByTitle('Pinned')).toBeNull();
    });

    test('clicking a group opens it as a group contact; clicking a person opens that person', () => {
        renderList([team()], [AMY]);
        fireEvent.click(screen.getByText('Team'));
        expect(useLayoutStore.getState().selectedContact).toMatchObject({ _id: 'g1', isGroup: true, username: 'Team' });

        fireEvent.click(screen.getByText('amy'));
        expect(useLayoutStore.getState().selectedContact._id).toBe('amy');
    });

    test('the + menu opens the New group dialog', async () => {
        renderList([], [AMY]);
        fireEvent.click(screen.getByLabelText('Start new chat'));
        fireEvent.click(screen.getByText('New group'));
        expect(await screen.findByRole('dialog', { name: 'New group' })).toBeInTheDocument();
    });
});

// ---------------------------------------------------------------------------------------------
describe('CreateGroupModal', () => {
    const setup = async () => {
        seedStores();
        const onClose = jest.fn();
        render(<CreateGroupModal onClose={onClose} />);
        await screen.findByText('amy');
        return onClose;
    };

    test('needs a name and at least one member', async () => {
        await setup();
        fireEvent.click(screen.getByText('Create group'));
        expect(toast.error).toHaveBeenLastCalledWith('Give the group a name');

        fireEvent.change(screen.getByPlaceholderText('Group name'), { target: { value: 'Team' } });
        fireEvent.click(screen.getByText('Create group'));
        expect(toast.error).toHaveBeenLastCalledWith('Add at least one member');
        expect(mockHttp.post).not.toHaveBeenCalled();
    });

    test('creates the group with JSON member ids, opens it and closes', async () => {
        const onClose = await setup();
        mockHttp.post.mockResolvedValue({ data: { data: team() } });

        fireEvent.change(screen.getByPlaceholderText('Group name'), { target: { value: ' Team ' } });
        fireEvent.click(screen.getByText('amy'));
        fireEvent.click(screen.getByText('bob'));
        expect(screen.getByText('2 selected')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Create group'));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        const [url, form] = mockHttp.post.mock.calls[0];
        expect(url).toBe('/chats/groups');
        expect(form.get('name')).toBe('Team');
        expect(JSON.parse(form.get('memberIds'))).toEqual(['amy', 'bob']);
        expect(useLayoutStore.getState().selectedContact).toMatchObject({ _id: 'g1', isGroup: true });
    });

    test('a server error is shown and the dialog stays open', async () => {
        const onClose = await setup();
        mockHttp.post.mockRejectedValue({ response: { data: { Message: 'Too many members' } } });
        fireEvent.change(screen.getByPlaceholderText('Group name'), { target: { value: 'Team' } });
        fireEvent.click(screen.getByText('amy'));
        fireEvent.click(screen.getByText('Create group'));
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Too many members'));
        expect(onClose).not.toHaveBeenCalled();
    });
});

// ---------------------------------------------------------------------------------------------
describe('ChatInfoPanel', () => {
    test('group admin can add members, change roles and remove people', async () => {
        const conv = team();
        seedStores({ conversations: [conv] });
        render(<ChatInfoPanel contact={{ _id: 'g1', isGroup: true }} conversation={conv} onClose={jest.fn()} />);

        expect(screen.getByText('3 members')).toBeInTheDocument();
        expect(screen.getByText('Add members')).toBeInTheDocument();
        expect(screen.getAllByText('Make admin')).toHaveLength(2);

        mockHttp.delete.mockResolvedValue({ data: { data: team({ participants: [ME, AMY] }) } });
        fireEvent.click(screen.getAllByText('Remove')[1]);
        await waitFor(() => expect(mockHttp.delete).toHaveBeenCalledWith('/chats/groups/g1/members/bob'));

        mockHttp.put.mockResolvedValue({ data: { data: team({ admins: ['me', 'amy'] }) } });
        // the buttons are disabled while the previous request is still finishing
        await waitFor(() => expect(screen.getAllByText('Make admin')[0]).not.toBeDisabled());
        fireEvent.click(screen.getAllByText('Make admin')[0]);
        await waitFor(() => expect(mockHttp.put).toHaveBeenCalledWith('/chats/groups/g1/admins', { userId: 'amy', isAdmin: true }));
    });

    test('adding members posts the chosen ids and hides people already in the group', async () => {
        const conv = team();
        seedStores({ conversations: [conv] });
        render(<ChatInfoPanel contact={{ _id: 'g1', isGroup: true }} conversation={conv} onClose={jest.fn()} />);

        fireEvent.click(screen.getByText('Add members'));
        expect(await screen.findByText('cat')).toBeInTheDocument();
        // amy and bob are already members, so only the member list shows them (not the picker)
        expect(screen.getAllByText('amy')).toHaveLength(1);

        mockHttp.post.mockResolvedValue({ data: { data: team() } });
        fireEvent.click(screen.getByText('cat'));
        fireEvent.click(screen.getByRole('button', { name: /^Add 1/ }));
        await waitFor(() => expect(mockHttp.post).toHaveBeenCalledWith('/chats/groups/g1/members', { userIds: ['cat'] }));
    });

    test('a regular member can only view and exit', () => {
        const conv = team({ admins: ['amy'] });
        seedStores({ conversations: [conv] });
        render(<ChatInfoPanel contact={{ _id: 'g1', isGroup: true }} conversation={conv} onClose={jest.fn()} />);

        expect(screen.queryByText('Add members')).toBeNull();
        expect(screen.queryByText('Make admin')).toBeNull();
        expect(screen.queryByText('Remove')).toBeNull();
        expect(screen.queryByLabelText('Change group photo')).toBeNull();
        expect(screen.getByText('Exit group')).toBeInTheDocument();
        expect(screen.getByText('Admin')).toBeInTheDocument();
    });

    test('exit group asks first, then leaves and closes', async () => {
        const conv = team();
        seedStores({ conversations: [conv] });
        const onClose = jest.fn();
        window.confirm = jest.fn(() => true);
        mockHttp.post.mockResolvedValue({ data: {} });
        render(<ChatInfoPanel contact={{ _id: 'g1', isGroup: true }} conversation={conv} onClose={onClose} />);

        fireEvent.click(screen.getByText('Exit group'));
        await waitFor(() => expect(mockHttp.post).toHaveBeenCalledWith('/chats/groups/g1/leave'));
        expect(onClose).toHaveBeenCalled();

        mockHttp.post.mockClear();
        window.confirm = jest.fn(() => false);
        fireEvent.click(screen.getByText('Exit group'));
        expect(mockHttp.post).not.toHaveBeenCalled();
    });

    test('renaming a group sends only when something changed', async () => {
        const conv = team();
        seedStores({ conversations: [conv] });
        render(<ChatInfoPanel contact={{ _id: 'g1', isGroup: true }} conversation={conv} onClose={jest.fn()} />);

        expect(screen.queryByText('Save')).toBeNull();
        fireEvent.change(screen.getByPlaceholderText('Group name'), { target: { value: 'Team B' } });
        mockHttp.put.mockResolvedValue({ data: { data: team({ name: 'Team B' }) } });
        fireEvent.click(screen.getByText('Save'));
        await waitFor(() => expect(mockHttp.put).toHaveBeenCalled());
        const [url, form] = mockHttp.put.mock.calls[0];
        expect(url).toBe('/chats/groups/g1');
        expect(form.get('name')).toBe('Team B');
    });

    test('contact info: block, then report with a reason', async () => {
        seedStores({ conversations: [dm('c1', AMY)] });
        render(<ChatInfoPanel contact={AMY} conversation={dm('c1', AMY)} onClose={jest.fn()} />);

        mockHttp.post.mockResolvedValue({ data: { data: { ...ME, blocked: ['amy'] } } });
        fireEvent.click(screen.getByText('Block amy'));
        await waitFor(() => expect(mockHttp.post).toHaveBeenCalledWith('/auth/block/amy'));
        expect(useUserStore.getState().user.blocked).toEqual(['amy']);
        expect(await screen.findByText('Unblock amy')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Report amy'));
        fireEvent.click(screen.getByText('Send report'));
        expect(toast.error).toHaveBeenCalledWith('Tell us what is wrong');

        mockHttp.post.mockResolvedValue({ data: { status: 'success' } });
        fireEvent.change(screen.getByPlaceholderText('Why are you reporting this contact?'), { target: { value: 'spam' } });
        fireEvent.click(screen.getByText('Send report'));
        await waitFor(() => expect(mockHttp.post).toHaveBeenCalledWith('/auth/report/amy', { reason: 'spam' }));
    });
});

// ---------------------------------------------------------------------------------------------
describe('Calls page', () => {
    const call = (id, extra = {}) => ({
        _id: id, callType: 'video', isGroup: false, status: 'answered', duration: 75,
        caller: ME, receiver: AMY, startedAt: now(), createdAt: now(), ...extra,
    });

    const renderCalls = async (calls) => {
        seedStores({ conversations: [team()] });
        mockHttp.get.mockImplementation((url) =>
            Promise.resolve({ data: { data: url === '/chats/calls' ? calls : url === '/chats/conversations' ? [team()] : [] } })
        );
        render(<MemoryRouter><Calls /></MemoryRouter>);
        await waitFor(() => expect(mockHttp.get).toHaveBeenCalledWith('/chats/calls'));
    };

    test('describes outgoing, missed, declined, no-answer and group calls from my point of view', async () => {
        await renderCalls([
            call('1'),
            call('2', { caller: AMY, receiver: ME, status: 'missed', duration: 0 }),
            call('3', { caller: AMY, receiver: ME, status: 'rejected', duration: 0 }),
            call('4', { status: 'missed', duration: 0 }),
            call('5', { isGroup: true, groupName: 'Team', conversation: 'g1', receiver: null, callType: 'audio' }),
        ]);
        // call 1 (video to amy) and call 5 (group) are both answered outgoing calls of 1:15
        expect(await screen.findAllByText(/Outgoing · 1:15/)).toHaveLength(2);
        expect(screen.getByText(/^Missed/)).toBeInTheDocument();
        expect(screen.getByText(/^Declined/)).toBeInTheDocument();
        expect(screen.getByText(/^No answer/)).toBeInTheDocument();
        expect(screen.getByText('Team')).toBeInTheDocument();
    });

    test('empty state', async () => {
        await renderCalls([]);
        expect(await screen.findByText(/No calls yet/)).toBeInTheDocument();
    });

    test('calling back a person starts a 1:1 call; a group starts a group call', async () => {
        await renderCalls([call('1'), call('5', { isGroup: true, groupName: 'Team', conversation: 'g1', receiver: null })]);
        const initiateCall = jest.fn();
        useVideoCallStore.setState({ initiateCall });
        const startCall = jest.fn();
        useGroupCallStore.setState({ startCall });

        const buttons = await screen.findAllByLabelText('Voice call');
        fireEvent.click(buttons[0]);
        expect(initiateCall).toHaveBeenCalledWith(expect.objectContaining({ receiverId: 'amy', callType: 'audio' }));

        fireEvent.click(buttons[1]);
        expect(startCall).toHaveBeenCalledWith(expect.objectContaining({ _id: 'g1' }), 'audio');
    });
});
