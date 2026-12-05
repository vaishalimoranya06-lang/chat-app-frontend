import {
    canEditMessage, contactFromConversation, contentTypeOfFile, conversationAvatar, conversationTitle,
    EDIT_WINDOW_MS, formatDuration, formatFileSize, isGroupAdmin, messagePreview, otherParticipantIds,
    prefsOf, totalUnread, normalizeConversation,
} from './chatHelpers';
import { renderText } from '../pages/ChatSection/MessageBubble';

const ME = 'me';
const dm = { _id: 'c1', participants: [{ _id: ME, username: 'me' }, { _id: 'amy', username: 'Amy', profilePicture: 'amy.png' }] };
const team = { _id: 'g1', isGroup: true, name: 'Team', groupPicture: 'team.png', admins: [ME], participants: [{ _id: ME }, { _id: 'amy' }, { _id: 'bob' }] };

describe('conversation helpers', () => {
    test('title / avatar come from the other person, or the group', () => {
        expect(conversationTitle(dm, ME)).toBe('Amy');
        expect(conversationAvatar(dm, ME)).toBe('amy.png');
        expect(conversationTitle(team, ME)).toBe('Team');
        expect(conversationAvatar(team, ME)).toBe('team.png');
        expect(conversationAvatar({ ...team, groupPicture: '' }, ME)).toBe('/logo192.png');
    });

    test('contactFromConversation returns a group pseudo-contact or the other user', () => {
        expect(contactFromConversation(dm, ME)._id).toBe('amy');
        expect(contactFromConversation(team, ME)).toMatchObject({ _id: 'g1', isGroup: true, username: 'Team', profilePicture: 'team.png' });
    });

    test('otherParticipantIds excludes me; isGroupAdmin handles ids and objects', () => {
        expect(otherParticipantIds(team, ME)).toEqual(['amy', 'bob']);
        expect(isGroupAdmin(team, ME)).toBe(true);
        expect(isGroupAdmin({ admins: [{ _id: 'amy' }] }, 'amy')).toBe(true);
        expect(isGroupAdmin(team, 'amy')).toBe(false);
    });

    test('prefsOf fills in defaults', () => {
        expect(prefsOf(null)).toEqual({ archived: false, pinned: false, muted: false });
        expect(prefsOf({ myPreferences: { pinned: true } }).pinned).toBe(true);
    });

    test('totalUnread ignores muted chats', () => {
        expect(totalUnread([
            { unreadCount: 2 },
            { unreadCount: 5, myPreferences: { muted: true } },
            { unreadCount: 1, myPreferences: { muted: false } },
            {},
        ])).toBe(3);
        expect(totalUnread(undefined)).toBe(0);
    });
});

describe('normalizeConversation', () => {
    test('maps the server field names and leaves everything else alone', () => {
        expect(normalizeConversation({ _id: 'g', groupName: 'T', groupDescription: 'D', x: 1 }))
            .toEqual({ _id: 'g', groupName: 'T', groupDescription: 'D', name: 'T', description: 'D', x: 1 });
        expect(normalizeConversation({ _id: 'g', name: 'Old' })).toEqual({ _id: 'g', name: 'Old' });
        expect(normalizeConversation(null)).toBeNull();
    });
});

describe('messagePreview', () => {
    const base = { sender: { _id: 'amy', username: 'Amy' } };

    test('describes each content type', () => {
        expect(messagePreview({ ...base, contentType: 'text', content: 'hi' })).toBe('hi');
        expect(messagePreview({ ...base, contentType: 'image' })).toBe('📷 Photo');
        expect(messagePreview({ ...base, contentType: 'image', content: 'sunset' })).toBe('📷 sunset');
        expect(messagePreview({ ...base, contentType: 'video' })).toBe('🎥 Video');
        expect(messagePreview({ ...base, contentType: 'audio' })).toBe('🎤 Voice message');
        expect(messagePreview({ ...base, contentType: 'document', fileName: 'cv.pdf' })).toBe('📄 cv.pdf');
        expect(messagePreview({ ...base, contentType: 'text', content: 'secret', deletedForEveryone: true })).toBe('🚫 This message was deleted');
    });

    test('group previews are prefixed with the sender ("You" for me), system messages are not', () => {
        expect(messagePreview({ ...base, contentType: 'text', content: 'hi' }, { myId: ME, isGroup: true })).toBe('Amy: hi');
        expect(messagePreview({ sender: { _id: ME, username: 'me' }, contentType: 'text', content: 'yo' }, { myId: ME, isGroup: true })).toBe('You: yo');
        expect(messagePreview({ ...base, contentType: 'system', content: 'Amy added Bob' }, { myId: ME, isGroup: true })).toBe('Amy added Bob');
        expect(messagePreview(null)).toBe('');
    });
});

describe('canEditMessage', () => {
    const now = Date.now();
    const mine = { _id: 'm', contentType: 'text', sender: { _id: ME }, createdAt: new Date(now - 60 * 1000).toISOString() };

    test('own text message inside the 15 minute window', () => {
        expect(canEditMessage(mine, ME, now)).toBe(true);
    });

    test('not after the window, not for others, media, deleted or pending messages', () => {
        expect(canEditMessage({ ...mine, createdAt: new Date(now - EDIT_WINDOW_MS - 1000).toISOString() }, ME, now)).toBe(false);
        expect(canEditMessage({ ...mine, sender: { _id: 'amy' } }, ME, now)).toBe(false);
        expect(canEditMessage({ ...mine, contentType: 'image' }, ME, now)).toBe(false);
        expect(canEditMessage({ ...mine, deletedForEveryone: true }, ME, now)).toBe(false);
        expect(canEditMessage({ ...mine, _id: 'temp-1' }, ME, now)).toBe(false);
        expect(canEditMessage(null, ME, now)).toBe(false);
    });
});

describe('formatting', () => {
    test('file sizes and durations', () => {
        expect(formatFileSize(0)).toBe('');
        expect(formatFileSize(512)).toBe('512 B');
        expect(formatFileSize(2048)).toBe('2.0 KB');
        expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB');
        expect(formatDuration(0)).toBe('0:00');
        expect(formatDuration(65)).toBe('1:05');
        expect(formatDuration(undefined)).toBe('0:00');
    });

    test('contentTypeOfFile', () => {
        expect(contentTypeOfFile(null)).toBe('text');
        expect(contentTypeOfFile({ type: 'image/png' })).toBe('image');
        expect(contentTypeOfFile({ type: 'video/mp4' })).toBe('video');
        expect(contentTypeOfFile({ type: 'audio/webm' })).toBe('audio');
        expect(contentTypeOfFile({ type: 'application/pdf' })).toBe('document');
        expect(contentTypeOfFile({ type: 'application/pdf' }, 'voice')).toBe('audio');
    });
});

describe('renderText (links + search highlight)', () => {
    test('links become safe anchors, other text stays text', () => {
        const nodes = renderText('see https://example.com/a?b=1 now', '');
        const anchor = nodes.find((n) => n.type === 'a');
        expect(anchor.props.href).toBe('https://example.com/a?b=1');
        expect(anchor.props.target).toBe('_blank');
        expect(anchor.props.rel).toContain('noopener');
    });

    test('javascript: URLs are never turned into links', () => {
        const nodes = renderText('click javascript:alert(1)', '');
        expect(nodes.some((n) => n && n.type === 'a')).toBe(false);
    });

    test('search terms are highlighted case-insensitively, regex characters are literal', () => {
        const nodes = renderText('Hello (world)', '(WORLD)');
        const flat = JSON.stringify(nodes);
        expect(flat).toContain('mark');
        expect(() => renderText('a.b', '.*')).not.toThrow();
    });
});
