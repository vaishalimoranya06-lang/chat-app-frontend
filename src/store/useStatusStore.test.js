// Regression tests for the status store (the Status page was unusable because of these bugs).

const mockHttp = { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() };
jest.mock('../services/url.services', () => ({ __esModule: true, default: mockHttp }));

const mockSocket = { on: jest.fn(), off: jest.fn(), emit: jest.fn() };
jest.mock('../services/chat.services', () => ({ getsocket: () => mockSocket }));

const useStatusStore = require('./useStatusStore').default;

const status = (id, userId, createdAt, extra = {}) => ({
    _id: id,
    user: { _id: userId, username: userId, profilePicture: `${userId}.png` },
    content: `content-${id}`,
    contentType: 'text',
    createdAt,
    viewers: [],
    ...extra,
});

beforeEach(() => {
    jest.clearAllMocks();
    useStatusStore.getState().reset();
});

describe('grouping', () => {
    test('statuses play oldest -> newest (the server sends newest first)', () => {
        useStatusStore.setState({
            statuses: [
                status('s3', 'amy', '2026-01-03T00:00:00Z'),
                status('s1', 'amy', '2026-01-01T00:00:00Z'),
                status('s2', 'amy', '2026-01-02T00:00:00Z'),
            ],
        });
        const amy = useStatusStore.getState().getGroupedStatus().amy;
        expect(amy.statuses.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    });

    test('"recent updates" excludes my own statuses and puts the freshest contact first (it compared contact.Id)', () => {
        useStatusStore.setState({
            statuses: [
                status('a', 'me', '2026-01-05T00:00:00Z'),
                status('b', 'amy', '2026-01-01T00:00:00Z'),
                status('c', 'bob', '2026-01-04T00:00:00Z'),
            ],
        });
        const others = useStatusStore.getState().getOtherStatuses('me');
        expect(others.map((c) => c.id)).toEqual(['bob', 'amy']);
        expect(useStatusStore.getState().getUserStatuses('me').statuses).toHaveLength(1);
    });

    test('statuses with no user are skipped instead of crashing', () => {
        useStatusStore.setState({ statuses: [{ _id: 'x', content: 'c', createdAt: '2026-01-01T00:00:00Z' }] });
        expect(useStatusStore.getState().getGroupedStatus()).toEqual({});
    });
});

describe('loading flag (it was left true after success, hiding the whole list)', () => {
    test('createStatus resets loading and adds the status', async () => {
        mockHttp.post.mockResolvedValue({ data: { data: status('n1', 'me', '2026-01-01T00:00:00Z') } });
        await useStatusStore.getState().createStatus({ content: 'hello' });
        expect(useStatusStore.getState().loading).toBe(false);
        expect(useStatusStore.getState().statuses.map((s) => s._id)).toEqual(['n1']);
    });

    test('createStatus does not force a multipart Content-Type header', async () => {
        mockHttp.post.mockResolvedValue({ data: { data: status('n2', 'me', '2026-01-01T00:00:00Z') } });
        await useStatusStore.getState().createStatus({ content: 'hello' });
        expect(mockHttp.post.mock.calls[0]).toHaveLength(2);
    });

    test('deleteStatus resets loading and removes the status', async () => {
        useStatusStore.setState({ statuses: [status('d1', 'me', '2026-01-01T00:00:00Z')] });
        mockHttp.delete.mockResolvedValue({});
        await useStatusStore.getState().deleteStatus('d1');
        expect(useStatusStore.getState().loading).toBe(false);
        expect(useStatusStore.getState().statuses).toEqual([]);
    });

    test('failed create surfaces the server message and clears loading', async () => {
        mockHttp.post.mockRejectedValue({ response: { data: { Message: 'Unsupported file type' } } });
        await expect(useStatusStore.getState().createStatus({ content: 'x' })).rejects.toBeDefined();
        expect(useStatusStore.getState().loading).toBe(false);
        expect(useStatusStore.getState().error).toBe('Unsupported file type');
    });

    test('viewStatus never touches the page-level loading flag, and calls the right URL', async () => {
        useStatusStore.setState({ statuses: [status('v1', 'amy', '2026-01-01T00:00:00Z')] });
        mockHttp.put.mockResolvedValue({ data: { data: { statusId: 'v1', viewers: [{ _id: 'me', username: 'me' }] } } });

        await useStatusStore.getState().viewStatus('v1');

        expect(mockHttp.put).toHaveBeenCalledWith('/status/v1/view');
        expect(useStatusStore.getState().loading).toBe(false);
        // viewers come back from the server (the old code looked up `status._Id` and never updated anything)
        expect(useStatusStore.getState().statuses[0].viewers).toEqual([{ _id: 'me', username: 'me' }]);
    });
});

describe('socket events', () => {
    const handler = (event) => mockSocket.on.mock.calls.filter(([e]) => e === event).pop()[1];

    beforeEach(() => useStatusStore.getState().initializeSocket());

    test('listens for the event name the server actually emits: new_status', () => {
        const events = mockSocket.on.mock.calls.map(([e]) => e);
        expect(events).toEqual(expect.arrayContaining(['new_status', 'status_deleted', 'status_viewed']));
        expect(events).not.toContain('new_Status');
    });

    test('new_status is added once, newest first', () => {
        const s = status('n', 'amy', '2026-01-01T00:00:00Z');
        handler('new_status')(s);
        handler('new_status')(s);
        expect(useStatusStore.getState().statuses).toHaveLength(1);
    });

    test('status_viewed receives ONE object { statusId, viewers } (the handler took two arguments)', () => {
        useStatusStore.setState({ statuses: [status('v', 'me', '2026-01-01T00:00:00Z')] });
        handler('status_viewed')({ statusId: 'v', viewerId: 'amy', totalViews: 1, viewers: [{ _id: 'amy' }] });
        expect(useStatusStore.getState().statuses[0].viewers).toEqual([{ _id: 'amy' }]);
    });

    test('status_deleted removes it', () => {
        useStatusStore.setState({ statuses: [status('x', 'amy', '2026-01-01T00:00:00Z')] });
        handler('status_deleted')('x');
        expect(useStatusStore.getState().statuses).toEqual([]);
    });

    test('initializeSocket removes previous listeners first (no duplicates when called twice)', () => {
        mockSocket.off.mockClear();
        useStatusStore.getState().initializeSocket();
        expect(mockSocket.off.mock.calls.map(([e]) => e)).toEqual(
            expect.arrayContaining(['new_status', 'status_deleted', 'status_viewed'])
        );
    });
});
