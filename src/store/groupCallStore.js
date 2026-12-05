import { create } from 'zustand';
import { toast } from 'react-toastify';
import { getsocket } from '../services/chat.services';
import useVideoCallStore from './videoCallStore';
import useUserStore from './useUserStore';

// Group calls use a full mesh: every participant holds one RTCPeerConnection to every other one.
// Whoever joins LATER sends the offers (to everyone already in the call), so two people never offer
// to each other at the same time. Signalling goes through the server as `group_call_signal`.

const rtcConfiguration = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
    ],
};

// RTCPeerConnections and early ICE candidates are not React state: keep them out of the store.
const pcs = new Map();           // userId -> RTCPeerConnection
const pendingCandidates = new Map(); // userId -> RTCIceCandidateInit[]

const initial = {
    call: null,      // { callId, conversationId, groupName, callType, status: 'starting'|'joining'|'connected' }
    incoming: null,  // { callId, conversationId, groupName, callerId, callerName, callerAvatar, callType }
    localStream: null,
    peers: {},       // userId -> { stream: MediaStream | null }
    isAudioEnabled: true,
    isVideoEnabled: true,
};

const describeError = (error) =>
    error?.name === 'NotAllowedError' ? 'Camera/microphone permission was denied'
        : error?.name === 'NotFoundError' ? 'No microphone found'
            : error?.name === 'NotReadableError' ? 'Microphone is in use by another app'
                : error?.message || 'Could not start the call';

const acquireMedia = async (video) => {
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera/microphone are unavailable. Open the app over https:// or http://localhost.');
    }
    try {
        return await navigator.mediaDevices.getUserMedia({ video: video ? { width: 640, height: 480 } : false, audio: true });
    } catch (error) {
        if (!video) throw error;
        // camera missing / busy / denied: carry on with audio only
        return navigator.mediaDevices.getUserMedia({ video: false, audio: true });
    }
};

const useGroupCallStore = create((set, get) => {
    const emitSignal = (to, type, data) => {
        const { call } = get();
        getsocket()?.emit('group_call_signal', { callId: call?.callId, to, type, data });
    };

    const closePeer = (userId) => {
        const pc = pcs.get(userId);
        if (pc) {
            pc.onicecandidate = null;
            pc.ontrack = null;
            pc.onconnectionstatechange = null;
            pc.close();
        }
        pcs.delete(userId);
        pendingCandidates.delete(userId);
        set((state) => {
            const peers = { ...state.peers };
            delete peers[userId];
            return { peers };
        });
    };

    // everything local goes away; the server side is told separately (leave / it ended)
    const teardown = () => {
        get().localStream?.getTracks().forEach((t) => t.stop());
        Array.from(pcs.keys()).forEach(closePeer);
        pcs.clear();
        pendingCandidates.clear();
        set({ ...initial });
    };

    const getOrCreatePeer = (userId) => {
        let pc = pcs.get(userId);
        if (pc && pc.signalingState !== 'closed') return pc;

        pc = new RTCPeerConnection(rtcConfiguration);
        pcs.set(userId, pc);

        get().localStream?.getTracks().forEach((track) => pc.addTrack(track, get().localStream));

        pc.onicecandidate = (event) => {
            if (event.candidate) emitSignal(userId, 'candidate', event.candidate);
        };

        pc.ontrack = (event) => {
            const stream = event.streams?.[0] || new MediaStream([event.track]);
            set((state) => ({ peers: { ...state.peers, [userId]: { ...state.peers[userId], stream } } }));
        };

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'connected') {
                set((state) => (state.call ? { call: { ...state.call, status: 'connected' } } : {}));
            } else if (pc.connectionState === 'failed') {
                // one broken link must not end the call for everybody else
                closePeer(userId);
            }
        };

        set((state) => ({ peers: { ...state.peers, [userId]: state.peers[userId] || { stream: null } } }));
        return pc;
    };

    const flushCandidates = async (userId) => {
        const pc = pcs.get(userId);
        const queued = pendingCandidates.get(userId) || [];
        pendingCandidates.delete(userId);
        for (const candidate of queued) {
            try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (e) { console.error('ICE error', e); }
        }
    };

    const offerTo = async (userId) => {
        const pc = getOrCreatePeer(userId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        emitSignal(userId, 'offer', offer);
    };

    return {
        ...initial,

        // ---- starting / joining ----
        startCall: async (conversation, callType = 'video') => {
            const socket = getsocket();
            if (!socket || get().call || get().incoming) return;
            if (useVideoCallStore.getState().currentCall) return;

            set({ call: { callId: null, conversationId: conversation._id, groupName: conversation.name, callType, status: 'starting' } });

            try {
                const stream = await acquireMedia(callType === 'video');
                // the user may have hung up while the permission prompt was open
                if (!get().call) { stream.getTracks().forEach((t) => t.stop()); return; }
                set({ localStream: stream, isAudioEnabled: true, isVideoEnabled: stream.getVideoTracks().length > 0 });
            } catch (error) {
                teardown();
                toast.error(describeError(error));
                return;
            }

            socket.emit('group_call_start', { conversationId: conversation._id, callType }, (res) => {
                if (!res?.ok) {
                    teardown();
                    toast.error(res?.error || 'Could not start the group call');
                    return;
                }
                if (!get().call) {
                    // hung up before the server answered
                    socket.emit('group_call_leave', { callId: res.callId });
                    return;
                }
                set((state) => ({ call: { ...state.call, callId: res.callId, status: 'joining' } }));
            });
        },

        acceptIncoming: async () => {
            const { incoming } = get();
            const socket = getsocket();
            if (!incoming || !socket || get().call) return;

            set({
                incoming: null,
                call: { callId: incoming.callId, conversationId: incoming.conversationId, groupName: incoming.groupName, callType: incoming.callType, status: 'joining' },
            });

            try {
                const stream = await acquireMedia(incoming.callType === 'video');
                if (!get().call) { stream.getTracks().forEach((t) => t.stop()); return; }
                set({ localStream: stream, isAudioEnabled: true, isVideoEnabled: stream.getVideoTracks().length > 0 });
            } catch (error) {
                teardown();
                toast.error(describeError(error));
                return;
            }

            socket.emit('group_call_join', { callId: incoming.callId }, async (res) => {
                if (!res?.ok) {
                    teardown();
                    toast.error(res?.error || 'The call has already ended');
                    return;
                }
                // I am the newcomer: offer to everyone already in the call
                for (const userId of res.participants || []) {
                    try { await offerTo(userId); } catch (e) { console.error('offer failed', e); closePeer(userId); }
                }
            });
        },

        declineIncoming: () => set({ incoming: null }),

        leaveCall: () => {
            const { call } = get();
            if (call?.callId) getsocket()?.emit('group_call_leave', { callId: call.callId });
            teardown();
        },

        toggleAudio: () => {
            const { localStream, isAudioEnabled } = get();
            const track = localStream?.getAudioTracks()[0];
            if (track) {
                track.enabled = !isAudioEnabled;
                set({ isAudioEnabled: !isAudioEnabled });
            }
        },

        toggleVideo: () => {
            const { localStream, isVideoEnabled } = get();
            const track = localStream?.getVideoTracks()[0];
            if (track) {
                track.enabled = !isVideoEnabled;
                set({ isVideoEnabled: !isVideoEnabled });
            }
        },

        // ---- server events ----
        onIncoming: (payload) => {
            const myId = useUserStore.getState().user?._id;
            if (!payload?.callId || String(payload.callerId) === String(myId)) return;
            const video = useVideoCallStore.getState();
            // busy: ignore (nobody is waiting on a reply for a group ring)
            if (get().call || get().incoming || video.currentCall || video.incomingCall) return;
            set({ incoming: payload });
        },

        onPeerJoined: ({ callId, userId }) => {
            const { call } = get();
            if (!call || call.callId !== callId) return;
            // the newcomer will send us an offer; show an empty tile meanwhile
            set((state) => ({ peers: { ...state.peers, [userId]: state.peers[userId] || { stream: null } } }));
        },

        onPeerLeft: ({ callId, userId }) => {
            const { call } = get();
            if (call && call.callId === callId) closePeer(userId);
        },

        onEnded: ({ callId }) => {
            const { call, incoming } = get();
            if (incoming?.callId === callId) set({ incoming: null });
            if (call?.callId === callId) {
                teardown();
                toast.info('The group call ended');
            }
        },

        onSignal: async ({ callId, from, type, data }) => {
            const { call } = get();
            if (!call || call.callId !== callId || !from) return;

            try {
                if (type === 'offer') {
                    const pc = getOrCreatePeer(from);
                    await pc.setRemoteDescription(new RTCSessionDescription(data));
                    await flushCandidates(from);
                    const answer = await pc.createAnswer();
                    await pc.setLocalDescription(answer);
                    emitSignal(from, 'answer', answer);
                } else if (type === 'answer') {
                    const pc = pcs.get(from);
                    if (pc && pc.signalingState === 'have-local-offer') {
                        await pc.setRemoteDescription(new RTCSessionDescription(data));
                        await flushCandidates(from);
                    }
                } else if (type === 'candidate') {
                    const pc = pcs.get(from);
                    if (pc && pc.remoteDescription) {
                        await pc.addIceCandidate(new RTCIceCandidate(data));
                    } else {
                        pendingCandidates.set(from, [...(pendingCandidates.get(from) || []), data]);
                    }
                }
            } catch (error) {
                console.error(`group call signal (${type}) failed`, error);
                if (type !== 'candidate') closePeer(from);
            }
        },

        // used on logout / socket loss
        reset: teardown,
    };
});

export default useGroupCallStore;
