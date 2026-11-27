import {create} from 'zustand'
import {subscribeWithSelector} from 'zustand/middleware'


const useVideoCallStore = create(subscribeWithSelector((set, get) => (
    {

        //call state
        currentCall: null,
        incomingCall: null,
        isCallActive: false,
        callType: null, // 'video' or 'audio'

        //media state
        localStream: null,
        remoteStream: null,
        isVideoEnabled: true,
        isAudioEnabled: true,




        // webRTC state
        peerConnection: null,
        iceCandidatesQueue: [],   //Queue for ICE candidates


        
        isCalModalOpen: false,
        callStatus: null, // 'calling', 'inCall', 'ended', 'rejected', 'missed'

        //Actions

        setCurrentCall: (call) => {
            set({ currentCall: call });
        },

        setIncomingCall: (call) => {
            set({ incomingCall: call });
        },

        setCallActive: (isActive) => {
            set({ isCallActive: isActive });
        },

        setCallType: (type) => {
            set({ callType: type });
        },

        setLocalStream: (stream) => {
            set({ localStream: stream });
        },

        setRemoteStream: (stream) => {
            set({ remoteStream: stream });
        },          

        setPeerConnection: (pc) => {
            set({ peerConnection: pc });
        },

        setCallModelOpen : (open)=> set({isCalModalOpen:open}),

        setCallStatus:(status)=> {set({callStatus:status})},

        addIceCandidate:(candidate)=>{
         const {iceCandidatesQueue}=set({iceCandidatesQueue:[...iceCandidatesQueue, candidate]})
        },

        addIceCandidateToQueue: (candidate) => {
            set((state) => ({
                iceCandidatesQueue: [...state.iceCandidatesQueue, candidate],
            }));
        },

        processQueuedIceCandidates: async() => {
            const { peerConnection, iceCandidatesQueue } = get();

            if (peerConnection && peerConnection.remoteDescription && iceCandidatesQueue.length > 0) {
                // Process queued ICE candidates
                for(const candidate of iceCandidatesQueue) {
                    try {
                        await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
                    } catch (error) {
                        console.error("Error adding queued ICE candidate:", error);
                    }
                }
                set ({ iceCandidatesQueue: [] }); // Clear the queue after processing
            }
        },

        toggleVideo: () => {
            const { localStream, isVideoEnabled } = get();
            if (localStream) {
                const videoTrack = localStream.getVideoTracks()[0];
                if (videoTrack) {
                    videoTrack.enabled = !isVideoEnabled;
                    set({ isVideoEnabled: !isVideoEnabled });
                }
            }
        },
        toggleAudio: () => {
            const { localStream, isAudioEnabled } = get();
            if (localStream) {
                const audioTrack = localStream.getAudioTracks()[0];
                if (audioTrack) {
                    audioTrack.enabled = !isAudioEnabled;
                    set({ isAudioEnabled: !isAudioEnabled });
                }
            }
        },

        endCall: () => {
            const { localStream, remoteStream, peerConnection } = get();

            if (localStream) {
                localStream.getTracks().forEach(track => track.stop());
            }   

            if(peerConnection) {
                peerConnection.close();
            }

            if(remoteStream) {
                remoteStream.getTracks().forEach(track => track.stop());
            }
            
            set({
                currentCall: null,
                incomingCall: null,
                isCallActive: false,
                callType: null, 

        
                localStream: null,
                remoteStream: null,
                isVideoEnabled: true,
                isAudioEnabled: true,

    
                peerConnection: null,
                iceCandidatesQueue: [],

                isCalmodalOpen: false,
                callStatus: "idle",
            });

        },
        clearIncomingCall: () => { 
            set({ incomingCall: null });
        }
    }))
);


export default useVideoCallStore;
