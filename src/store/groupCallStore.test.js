// Group-call store: ringing, joining as the newcomer (offers to everyone already there), signalling, leaving.
// WebRTC and getUserMedia are stubbed (jsdom has neither).

const mockSocket = { on: jest.fn(), off: jest.fn(), emit: jest.fn() };
jest.mock('../services/chat.services', () => ({ getsocket: () => mockSocket }));
jest.mock('react-toastify', () => ({ toast: { error: jest.fn(), info: jest.fn(), success: jest.fn() } }));

const { toast } = require('react-toastify');
const useGroupCallStore = require('./groupCallStore').default;
const useVideoCallStore = require('./videoCallStore').default;
const useUserStore = require('./useUserStore').default;

const instances = [];
class FakePC {
    constructor() {
        this.signalingState = 'stable';
        this.remoteDescription = null;
        this.tracks = [];
        this.addedCandidates = [];
        this.closed = false;
        instances.push(this);
    }
    addTrack(t) { this.tracks.push(t); }
    async createOffer() { return { type: 'offer', sdp: 'o' }; }
    async createAnswer() { return { type: 'answer', sdp: 'a' }; }
    async setLocalDescription(d) { this.signalingState = d.type === 'offer' ? 'have-local-offer' : 'stable'; this.local = d; }
    async setRemoteDescription(d) { this.remoteDescription = d; this.signalingState = 'stable'; }
    async addIceCandidate(c) { this.addedCandidates.push(c); }
    close() { this.closed = true; this.signalingState = 'closed'; }
}

const fakeStream = (video = true) => {
    const tracks = [{ kind: 'audio', enabled: true, stop: jest.fn() }];
    if (video) tracks.push({ kind: 'video', enabled: true, stop: jest.fn() });
    return {
        getTracks: () => tracks,
        getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
        getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
        tracks,
    };
};

const store = () => useGroupCallStore.getState();
const conversation = { _id: 'g1', name: 'Team' };
const ring = { callId: 'call1', conversationId: 'g1', groupName: 'Team', callerId: 'amy', callerName: 'Amy', callerAvatar: 'a.png', callType: 'video' };
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeAll(() => {
    global.RTCPeerConnection = FakePC;
    global.RTCSessionDescription = function (d) { return d; };
    global.RTCIceCandidate = function (c) { return c; };
    global.MediaStream = function (tracks) { return { getTracks: () => tracks, getVideoTracks: () => [] }; };
});

beforeEach(() => {
    jest.clearAllMocks();
    instances.length = 0;
    store().reset();
    useVideoCallStore.getState().endCall();
    useUserStore.setState({ user: { _id: 'me' } });
    navigator.mediaDevices = { getUserMedia: jest.fn().mockResolvedValue(fakeStream()) };
});

describe('ringing', () => {
    test('an incoming group call is shown, and ignored when I am already busy', () => {
        store().onIncoming(ring);
        expect(store().incoming.callId).toBe('call1');

        store().declineIncoming();
        expect(store().incoming).toBeNull();

        useVideoCallStore.setState({ currentCall: { callId: 'x' } }); // in a 1:1 call
        store().onIncoming(ring);
        expect(store().incoming).toBeNull();
    });

    test('my own ring (I started it) is ignored', () => {
        store().onIncoming({ ...ring, callerId: 'me' });
        expect(store().incoming).toBeNull();
    });

    test('group_call_ended closes the ringing screen', () => {
        store().onIncoming(ring);
        store().onEnded({ callId: 'call1' });
        expect(store().incoming).toBeNull();
    });
});

describe('starting a call', () => {
    test('asks for the camera, emits group_call_start and stores the call id from the ack', async () => {
        await store().startCall(conversation, 'video');
        expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: true, video: expect.anything() }));

        const [event, payload, ack] = mockSocket.emit.mock.calls.find(([e]) => e === 'group_call_start');
        expect(event).toBe('group_call_start');
        expect(payload).toEqual({ conversationId: 'g1', callType: 'video' });

        ack({ ok: true, callId: 'call9' });
        expect(store().call).toMatchObject({ callId: 'call9', conversationId: 'g1', status: 'joining', callType: 'video' });
        expect(store().localStream).not.toBeNull();
    });

    test('a voice call does not request video', async () => {
        navigator.mediaDevices.getUserMedia.mockResolvedValue(fakeStream(false));
        await store().startCall(conversation, 'audio');
        expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ video: false, audio: true });
    });

    test('server refusal tears everything down, releases the mic and tells the user', async () => {
        const stream = fakeStream();
        navigator.mediaDevices.getUserMedia.mockResolvedValue(stream);
        await store().startCall(conversation, 'video');
        const ack = mockSocket.emit.mock.calls.find(([e]) => e === 'group_call_start')[2];

        ack({ ok: false, error: 'Only members can start calls' });
        expect(store().call).toBeNull();
        expect(stream.tracks.every((t) => t.stop.mock.calls.length === 1)).toBe(true);
        expect(toast.error).toHaveBeenCalledWith('Only members can start calls');
    });

    test('permission denied: no call is left half-open', async () => {
        navigator.mediaDevices.getUserMedia.mockRejectedValue(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
        await store().startCall(conversation, 'audio');
        expect(store().call).toBeNull();
        expect(mockSocket.emit).not.toHaveBeenCalledWith('group_call_start', expect.anything(), expect.anything());
        expect(toast.error).toHaveBeenCalledWith('Camera/microphone permission was denied');
    });

    test('camera unavailable falls back to audio-only for a video call', async () => {
        const audioOnly = fakeStream(false);
        navigator.mediaDevices.getUserMedia
            .mockRejectedValueOnce(Object.assign(new Error('busy'), { name: 'NotReadableError' }))
            .mockResolvedValueOnce(audioOnly);
        await store().startCall(conversation, 'video');
        expect(store().localStream).toBe(audioOnly);
        expect(store().isVideoEnabled).toBe(false);
    });

    test('cannot start while another call is active', async () => {
        store().onIncoming(ring);
        await store().startCall(conversation, 'video');
        expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    });
});

describe('joining as the newcomer', () => {
    const join = async (participants) => {
        store().onIncoming(ring);
        await store().acceptIncoming();
        const [event, payload, ack] = mockSocket.emit.mock.calls.find(([e]) => e === 'group_call_join');
        expect(event).toBe('group_call_join');
        expect(payload).toEqual({ callId: 'call1' });
        await ack({ ok: true, participants });
    };

    test('sends one offer to each participant already in the call', async () => {
        await join(['amy', 'bob']);
        const offers = mockSocket.emit.mock.calls.filter(([e, p]) => e === 'group_call_signal' && p.type === 'offer');
        expect(offers.map(([, p]) => p.to).sort()).toEqual(['amy', 'bob']);
        expect(offers[0][1]).toMatchObject({ callId: 'call1', data: { type: 'offer' } });
        expect(instances).toHaveLength(2);
        // local tracks were added to each connection
        expect(instances[0].tracks.length).toBe(2);
        expect(Object.keys(store().peers).sort()).toEqual(['amy', 'bob']);
    });

    test('joining an empty call (everyone already left) sends no offers', async () => {
        await join([]);
        expect(instances).toHaveLength(0);
        expect(store().call.callId).toBe('call1');
    });

    test('an ended call at join time is reported and cleaned up', async () => {
        store().onIncoming(ring);
        await store().acceptIncoming();
        const ack = mockSocket.emit.mock.calls.find(([e]) => e === 'group_call_join')[2];
        await ack({ ok: false, error: 'Call not found' });
        expect(store().call).toBeNull();
        expect(toast.error).toHaveBeenCalledWith('Call not found');
    });
});

describe('signalling', () => {
    const inCall = async () => {
        await store().startCall(conversation, 'video');
        mockSocket.emit.mock.calls.find(([e]) => e === 'group_call_start')[2]({ ok: true, callId: 'call1' });
        mockSocket.emit.mockClear();
    };

    test('an offer from a newcomer is answered, addressed to them', async () => {
        await inCall();
        await store().onSignal({ callId: 'call1', from: 'amy', type: 'offer', data: { type: 'offer', sdp: 'x' } });

        const answer = mockSocket.emit.mock.calls.find(([e, p]) => e === 'group_call_signal' && p.type === 'answer');
        expect(answer[1]).toMatchObject({ callId: 'call1', to: 'amy', data: { type: 'answer' } });
        expect(instances[0].remoteDescription).toEqual({ type: 'offer', sdp: 'x' });
    });

    test('an answer completes the offer I sent', async () => {
        await inCall();
        // create a peer connection through an offer round-trip, then pretend we had sent the offer
        await store().onSignal({ callId: 'call1', from: 'amy', type: 'offer', data: { type: 'offer' } });
        const pc = instances[0];
        pc.signalingState = 'have-local-offer';
        await store().onSignal({ callId: 'call1', from: 'amy', type: 'answer', data: { type: 'answer', sdp: 'z' } });
        expect(pc.remoteDescription).toEqual({ type: 'answer', sdp: 'z' });
    });

    test('ICE candidates that arrive before the offer are queued and applied afterwards', async () => {
        await inCall();
        await store().onSignal({ callId: 'call1', from: 'amy', type: 'candidate', data: { candidate: 'c1' } });
        expect(instances).toHaveLength(0); // nothing to add them to yet

        await store().onSignal({ callId: 'call1', from: 'amy', type: 'offer', data: { type: 'offer' } });
        expect(instances[0].addedCandidates).toEqual([{ candidate: 'c1' }]);

        await store().onSignal({ callId: 'call1', from: 'amy', type: 'candidate', data: { candidate: 'c2' } });
        expect(instances[0].addedCandidates).toHaveLength(2);
    });

    test('signals for a different call are ignored', async () => {
        await inCall();
        await store().onSignal({ callId: 'other', from: 'amy', type: 'offer', data: { type: 'offer' } });
        expect(instances).toHaveLength(0);
    });

    test('peer_joined shows an empty tile, peer_left closes that connection only', async () => {
        await inCall();
        store().onPeerJoined({ callId: 'call1', userId: 'amy' });
        expect(store().peers.amy).toEqual({ stream: null });

        await store().onSignal({ callId: 'call1', from: 'bob', type: 'offer', data: { type: 'offer' } });
        const bobPc = instances[0];
        store().onPeerLeft({ callId: 'call1', userId: 'bob' });
        expect(bobPc.closed).toBe(true);
        expect(store().peers.bob).toBeUndefined();
        expect(store().peers.amy).toBeDefined();
        expect(store().call).not.toBeNull(); // the call itself goes on
    });
});

describe('leaving / ending', () => {
    test('leaveCall tells the server, stops the camera and closes every connection', async () => {
        const stream = fakeStream();
        navigator.mediaDevices.getUserMedia.mockResolvedValue(stream);
        await store().startCall(conversation, 'video');
        mockSocket.emit.mock.calls.find(([e]) => e === 'group_call_start')[2]({ ok: true, callId: 'call1' });
        await store().onSignal({ callId: 'call1', from: 'amy', type: 'offer', data: { type: 'offer' } });

        store().leaveCall();
        expect(mockSocket.emit).toHaveBeenCalledWith('group_call_leave', { callId: 'call1' });
        expect(instances[0].closed).toBe(true);
        expect(stream.tracks.every((t) => t.stop.mock.calls.length === 1)).toBe(true);
        expect(store().call).toBeNull();
        expect(store().peers).toEqual({});
    });

    test('hanging up before the server answered leaves the call as soon as the ack arrives', async () => {
        await store().startCall(conversation, 'video');
        const ack = mockSocket.emit.mock.calls.find(([e]) => e === 'group_call_start')[2];
        store().leaveCall(); // no callId yet => nothing to emit
        expect(mockSocket.emit).not.toHaveBeenCalledWith('group_call_leave', expect.anything());

        ack({ ok: true, callId: 'late' });
        expect(mockSocket.emit).toHaveBeenCalledWith('group_call_leave', { callId: 'late' });
        expect(store().call).toBeNull();
    });

    test('group_call_ended from the server ends my call locally', async () => {
        await store().startCall(conversation, 'video');
        mockSocket.emit.mock.calls.find(([e]) => e === 'group_call_start')[2]({ ok: true, callId: 'call1' });
        store().onEnded({ callId: 'call1' });
        expect(store().call).toBeNull();
        expect(toast.info).toHaveBeenCalledWith('The group call ended');
    });

    test('mute toggles the audio track', async () => {
        const stream = fakeStream();
        navigator.mediaDevices.getUserMedia.mockResolvedValue(stream);
        await store().startCall(conversation, 'video');
        store().toggleAudio();
        expect(stream.getAudioTracks()[0].enabled).toBe(false);
        expect(store().isAudioEnabled).toBe(false);
        store().toggleAudio();
        expect(stream.getAudioTracks()[0].enabled).toBe(true);
    });
});
