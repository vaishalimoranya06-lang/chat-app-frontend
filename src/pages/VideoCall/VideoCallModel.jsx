/* eslint-disable react-hooks/exhaustive-deps */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import useVideoCallStore from '../../store/videoCallStore'
import useThemeStore from "../../store/themeStore";
import useUserStore from "../../store/useUserStore";
import { FaMicrophone, FaMicrophoneSlash, FaPhoneAlt, FaPhoneSlash, FaVideo, FaVideoSlash } from "react-icons/fa";

const rtcConfiguration = {
    iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: "stun:stun2.l.google.com:19302" },
    ],
};

// Always read the latest call state from the store inside async/socket/WebRTC callbacks,
// so they never act on stale React closures.
const getCall = () => useVideoCallStore.getState();

const VideoCallModel = ({ socket }) => {
    const localVideoRef = useRef(null);
    const remoteVideoRef = useRef(null);

    const {
        currentCall,
        incomingCall,
        isCallActive,
        localStream,
        callType,
        remoteStream,
        isVideoEnabled,
        isAudioEnabled,
        isCallModalOpen,
        callStatus,
        toggleVideo,
        toggleAudio,
    } = useVideoCallStore();

    const { theme } = useThemeStore();
    const [callError, setCallError] = useState(null);

    // Clear any error once the call is fully torn down
    useEffect(() => {
        if (callStatus === "idle") setCallError(null);
    }, [callStatus]);

    // Who we are talking to / being called by
    const displayInfo = useMemo(() => {
        if (incomingCall && !isCallActive) {
            return { name: incomingCall.callerName, avatar: incomingCall.callerAvatar };
        } else if (currentCall) {
            return { name: currentCall.participantName, avatar: currentCall.participantAvatar };
        }
        return null;
    }, [incomingCall, currentCall, isCallActive]);

    const showIncomingUI = !!incomingCall && !isCallActive;

    // Attach streams to <video> elements. The elements mount/unmount with the UI state, so
    // re-run when the UI changes too, not just when the stream changes.
    useEffect(() => {
        if (localStream && localVideoRef.current) {
            localVideoRef.current.srcObject = localStream;
        }
    }, [localStream, callStatus, isCallActive, showIncomingUI]);

    useEffect(() => {
        if (remoteStream && remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = remoteStream;
        }
    }, [remoteStream, callStatus, isCallActive, showIncomingUI]);

    const initializeMedia = async (video = true) => {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error("Camera/microphone are unavailable. Open the app over https:// or http://localhost.");
        }

        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: video ? { width: 650, height: 480 } : false,
                audio: true,
            });
        } catch (error) {
            // Camera missing, busy (e.g. used by the other tab/app) or denied: continue audio-only
            if (!video) throw error;
            console.warn("Video unavailable, falling back to audio only:", error.name, error.message);
            stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
        }

        getCall().setLocalStream(stream);
        return stream;
    };

    const describeError = (error) =>
        error?.name === "NotAllowedError" ? "Camera/microphone permission was denied"
            : error?.name === "NotFoundError" ? "No microphone found"
                : error?.name === "NotReadableError" ? "Microphone is in use by another app"
                    : error?.message || "Could not start the call";

    // Tell the other side (if any), then tear everything down locally.
    const handleEndCall = () => {
        const { currentCall, incomingCall } = getCall();

        if (incomingCall) {
            socket.emit("reject_call", { callerId: incomingCall.callerId, callId: incomingCall.callId });
        } else if (currentCall) {
            socket.emit("end_call", { participantId: currentCall.participantId, callId: currentCall.callId });
        }

        getCall().endCall();
    };

    // Show "failed" briefly, then hang up — but only if it's still the same call.
    const failCall = () => {
        const callId = getCall().currentCall?.callId;
        getCall().setCallStatus("failed");
        setTimeout(() => {
            if (getCall().currentCall?.callId === callId) handleEndCall();
        }, 2000);
    };

    const createPeerConnection = (stream, role) => {
        const pc = new RTCPeerConnection(rtcConfiguration);

        stream?.getTracks().forEach((track) => pc.addTrack(track, stream));

        pc.onicecandidate = (event) => {
            if (!event.candidate) return;
            const { currentCall } = getCall();
            if (currentCall?.participantId) {
                socket.emit("webrtc_ice_candidate", {
                    candidate: event.candidate,
                    receiverId: currentCall.participantId,
                    callId: currentCall.callId,
                });
            }
        };

        pc.ontrack = (event) => {
            const remote = event.streams?.[0] || new MediaStream([event.track]);
            getCall().setRemoteStream(remote);
        };

        pc.onconnectionstatechange = () => {
            console.log(`${role} connection state:`, pc.connectionState);
            if (pc.connectionState === 'connected') {
                getCall().setCallStatus("connected");
                getCall().setCallActive(true);
            } else if (pc.connectionState === 'failed') {
                failCall();
            }
        };

        getCall().setPeerConnection(pc);
        return pc;
    };

    // Caller: runs once the receiver accepted
    const initializeCallerCall = async () => {
        try {
            const { currentCall, callType } = getCall();
            if (!currentCall) return;

            getCall().setCallStatus("connecting");

            const stream = await initializeMedia(callType === 'video');
            const pc = createPeerConnection(stream, "CALLER");

            const offer = await pc.createOffer({
                offerToReceiveAudio: true,
                offerToReceiveVideo: callType === "video",
            });
            await pc.setLocalDescription(offer);

            socket.emit("webrtc_offer", {
                offer,
                receiverId: currentCall.participantId,
                callId: currentCall.callId,
            });
        } catch (error) {
            console.error("Caller error", error);
            setCallError(describeError(error));
            failCall();
        }
    };

    // Receiver: user pressed "answer"
    const handleAnswerCall = async () => {
        const { incomingCall, callType } = getCall();
        if (!incomingCall) return;

        try {
            getCall().setCallStatus("connecting");

            const stream = await initializeMedia(callType === 'video');
            // Create the peer connection BEFORE telling the caller we accepted,
            // so it's ready when the offer arrives.
            createPeerConnection(stream, "RECEIVER");

            getCall().setCurrentCall({
                callId: incomingCall.callId,
                participantId: incomingCall.callerId,
                participantName: incomingCall.callerName,
                participantAvatar: incomingCall.callerAvatar,
            });
            getCall().clearIncomingCall();

            const user = useUserStore.getState().user;
            socket.emit("accept_call", {
                callerId: incomingCall.callerId,
                callId: incomingCall.callId,
                receiverInfo: {
                    username: user?.username,
                    profilePicture: user?.profilePicture,
                },
            });
        } catch (error) {
            console.error("Receiver error:", error);
            // Couldn't start: decline so the caller isn't left hanging, and tell the user why
            socket.emit("reject_call", { callerId: incomingCall.callerId, callId: incomingCall.callId });
            setCallError(describeError(error));
            getCall().clearIncomingCall();
            getCall().setCallStatus("failed");
            setTimeout(() => getCall().endCall(), 3500);
        }
    };

    const handleRejectCall = () => handleEndCall();

    // Socket signaling listeners (registered once per socket; all state is read via getCall())
    useEffect(() => {
        if (!socket) return;

        const handleCallAccepted = ({ callId }) => {
            const { currentCall } = getCall();
            if (currentCall && currentCall.callId === callId) {
                initializeCallerCall();
            }
        };

        const handleCallRejected = () => {
            getCall().setCallStatus("rejected");
            setTimeout(() => getCall().endCall(), 2000);
        };

        const handleCallEnded = () => {
            getCall().endCall();
        };

        const handleWebRTCOffer = async ({ offer, senderId, callId }) => {
            const pc = getCall().peerConnection;
            if (!pc || pc.signalingState === 'closed') return;

            try {
                await pc.setRemoteDescription(new RTCSessionDescription(offer));
                await getCall().processQueuedIceCandidates();

                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);

                socket.emit("webrtc_answer", { answer, receiverId: senderId, callId });
            } catch (error) {
                console.error("Receiver offer error", error);
                failCall();
            }
        };

        const handleWebRTCAnswer = async ({ answer }) => {
            const pc = getCall().peerConnection;
            if (!pc || pc.signalingState !== 'have-local-offer') return;

            try {
                await pc.setRemoteDescription(new RTCSessionDescription(answer));
                await getCall().processQueuedIceCandidates();
            } catch (error) {
                console.error("Caller answer error", error);
                failCall();
            }
        };

        const handleWebRTCIceCandidate = async ({ candidate }) => {
            const pc = getCall().peerConnection;
            if (!pc || pc.signalingState === 'closed') return;

            if (pc.remoteDescription) {
                try {
                    await pc.addIceCandidate(new RTCIceCandidate(candidate));
                } catch (error) {
                    console.error("ICE candidate error", error);
                }
            } else {
                getCall().addIceCandidate(candidate); // queue until remote description is set
            }
        };

        socket.on("call_accepted", handleCallAccepted);
        socket.on("call_rejected", handleCallRejected);
        socket.on("call_ended", handleCallEnded);
        socket.on("webrtc_offer", handleWebRTCOffer);
        socket.on("webrtc_answer", handleWebRTCAnswer);
        socket.on("webrtc_ice_candidate", handleWebRTCIceCandidate);

        return () => {
            socket.off("call_accepted", handleCallAccepted);
            socket.off("call_rejected", handleCallRejected);
            socket.off("call_ended", handleCallEnded);
            socket.off("webrtc_offer", handleWebRTCOffer);
            socket.off("webrtc_answer", handleWebRTCAnswer);
            socket.off("webrtc_ice_candidate", handleWebRTCIceCandidate);
        };
    }, [socket]);

    if (!isCallModalOpen && !incomingCall) return null;

    const statusText =
        callStatus === 'calling' ? `Calling ${displayInfo?.name ?? ""}...`
            : callStatus === 'connecting' ? "Connecting..."
                : callStatus === 'failed' ? "Connection failed"
                    : callStatus === 'rejected' ? "Call declined"
                        : displayInfo?.name;

    const textMain = theme === 'dark' ? "text-white" : "text-gray-900";
    const textSub = theme === 'dark' ? "text-gray-300" : "text-gray-600";

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-75">
            <div className={`relative w-full h-full max-w-4xl rounded-lg overflow-hidden ${theme === 'dark' ? "bg-gray-900" : "bg-white"}`}>

                {/* Incoming call UI */}
                {showIncomingUI && (
                    <div className="flex flex-col items-center justify-center h-full p-8">
                        <div className="text-center mb-8">
                            <div className="w-32 h-32 rounded-full bg-gray-300 mx-auto mb-4 overflow-hidden">
                                <img
                                    src={displayInfo?.avatar}
                                    alt={displayInfo?.name}
                                    className="w-full h-full object-cover"
                                    onError={(e) => { e.target.src = "/placeholder.svg" }}
                                />
                            </div>
                            <h2 className={`text-2xl font-semibold mb-2 ${textMain}`}>{displayInfo?.name}</h2>
                            <p className={`text-lg ${textSub}`}>Incoming {callType === 'video' ? 'video' : 'voice'} call...</p>
                        </div>

                        <div className="flex space-x-6">
                            <button
                                onClick={handleRejectCall}
                                className="w-16 h-16 bg-red-500 hover:bg-red-600 rounded-full flex items-center justify-center text-white transition-colors"
                            >
                                <FaPhoneSlash className="w-6 h-6" />
                            </button>
                            <button
                                onClick={handleAnswerCall}
                                className="w-16 h-16 bg-green-500 hover:bg-green-600 rounded-full flex items-center justify-center text-white transition-colors"
                            >
                                {callType === 'video' ? <FaVideo className="w-6 h-6" /> : <FaPhoneAlt className="w-6 h-6" />}
                            </button>
                        </div>
                    </div>
                )}

                {/* Active / outgoing call UI */}
                {!showIncomingUI && (
                    <div className="relative w-full h-full">
                        {/* Remote media. Always mounted (hidden when no video) so audio-only calls still play. */}
                        <video
                            ref={remoteVideoRef}
                            autoPlay
                            playsInline
                            className={`w-full h-full object-cover bg-gray-800 ${remoteStream && callType === "video" ? "block" : "hidden"}`}
                        />

                        {/* Avatar / status when there is no remote video */}
                        {(!remoteStream || callType !== "video") && (
                            <div className="absolute inset-0 bg-gray-800 flex items-center justify-center">
                                <div className="text-center">
                                    <div className="w-32 h-32 rounded-full bg-gray-600 mx-auto mb-4 overflow-hidden">
                                        <img
                                            src={displayInfo?.avatar}
                                            alt={displayInfo?.name}
                                            className="w-full h-full object-cover"
                                            onError={(e) => { e.target.src = "/placeholder.svg" }}
                                        />
                                    </div>
                                    <p className="text-white text-xl">{statusText}</p>
                                    {callError && <p className="text-red-400 text-sm mt-2">{callError}</p>}
                                </div>
                            </div>
                        )}

                        {/* Local video (picture in picture) */}
                        {callType === 'video' && localStream && (
                            <div className="absolute top-4 right-4 w-48 h-36 bg-gray-800 rounded-lg overflow-hidden border-2 border-white">
                                <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                            </div>
                        )}

                        {/* Call status */}
                        <div className="absolute top-4 left-4">
                            <div className={`px-4 py-2 rounded-full ${theme === 'dark' ? "bg-gray-800" : "bg-white"} bg-opacity-75`}>
                                <p className={`text-sm ${theme === 'dark' ? "text-white" : "text-gray-600"}`}>
                                    {callStatus === "connected" ? "Connected" : callStatus}
                                </p>
                            </div>
                        </div>

                        {/* Call controls */}
                        <div className="absolute bottom-8 left-1/2 transform -translate-x-1/2">
                            <div className="flex space-x-4">
                                {callType === 'video' && (
                                    <button
                                        onClick={toggleVideo}
                                        className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${isVideoEnabled
                                            ? "bg-gray-600 hover:bg-gray-700 text-white"
                                            : "bg-red-500 hover:bg-red-600 text-white"}`}
                                    >
                                        {isVideoEnabled ? <FaVideo className="w-5 h-5" /> : <FaVideoSlash className="w-5 h-5" />}
                                    </button>
                                )}

                                <button
                                    onClick={toggleAudio}
                                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${isAudioEnabled
                                        ? "bg-gray-600 hover:bg-gray-700 text-white"
                                        : "bg-red-500 hover:bg-red-600 text-white"}`}
                                >
                                    {isAudioEnabled ? <FaMicrophone className="w-5 h-5" /> : <FaMicrophoneSlash className="w-5 h-5" />}
                                </button>

                                <button
                                    onClick={handleEndCall}
                                    className="w-12 h-12 bg-red-500 hover:bg-red-600 rounded-full flex items-center justify-center text-white transition-colors"
                                >
                                    <FaPhoneSlash className="w-5 h-5" />
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default VideoCallModel;
