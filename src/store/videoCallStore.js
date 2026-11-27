import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'

const initialCallState = {
    currentCall: null,
    incomingCall: null,
    isCallActive: false,
    callType: null, // 'video' or 'audio'

    localStream: null,
    remoteStream: null,
    isVideoEnabled: true,
    isAudioEnabled: true,

    peerConnection: null,
    iceCandidatesQueue: [], // ICE candidates received before the remote description was set

    isCallModalOpen: false,
    callStatus: null, // 'calling', 'ringing', 'connecting', 'connected', 'failed', 'rejected', 'idle'
};

const useVideoCallStore = create(subscribeWithSelector((set, get) => ({
    ...initialCallState,

    setCurrentCall: (call) => set({ currentCall: call }),
    setIncomingCall: (call) => set({ incomingCall: call }),
    clearIncomingCall: () => set({ incomingCall: null }),
    setCallActive: (isActive) => set({ isCallActive: isActive }),
    setCallType: (type) => set({ callType: type }),
    setLocalStream: (stream) => set({ localStream: stream }),
    setRemoteStream: (stream) => set({ remoteStream: stream }),
    setPeerConnection: (pc) => set({ peerConnection: pc }),
    setCallModalOpen: (open) => set({ isCallModalOpen: open }),
    setCallStatus: (status) => set({ callStatus: status }),

    addIceCandidate: (candidate) => {
        set((state) => ({
            iceCandidatesQueue: [...state.iceCandidatesQueue, candidate],
        }));
    },

    processQueuedIceCandidates: async () => {
        const { peerConnection, iceCandidatesQueue } = get();

        if (peerConnection && peerConnection.remoteDescription && iceCandidatesQueue.length > 0) {
            // Clear first so candidates arriving while we await aren't dropped or re-added
            set({ iceCandidatesQueue: [] });
            for (const candidate of iceCandidatesQueue) {
                try {
                    await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
                } catch (error) {
                    console.error("Error adding queued ICE candidate:", error);
                }
            }
        }
    },

    toggleVideo: () => {
        const { localStream, isVideoEnabled } = get();
        const videoTrack = localStream?.getVideoTracks()[0];
        if (videoTrack) {
            videoTrack.enabled = !isVideoEnabled;
            set({ isVideoEnabled: !isVideoEnabled });
        }
    },

    toggleAudio: () => {
        const { localStream, isAudioEnabled } = get();
        const audioTrack = localStream?.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !isAudioEnabled;
            set({ isAudioEnabled: !isAudioEnabled });
        }
    },

    // Tears down media + connection locally and resets all call state.
    endCall: () => {
        const { localStream, remoteStream, peerConnection } = get();

        localStream?.getTracks().forEach((track) => track.stop());
        remoteStream?.getTracks().forEach((track) => track.stop());

        if (peerConnection) {
            peerConnection.onicecandidate = null;
            peerConnection.ontrack = null;
            peerConnection.onconnectionstatechange = null;
            peerConnection.close();
        }

        set({ ...initialCallState, callStatus: "idle" });
    },
})));

export default useVideoCallStore;
