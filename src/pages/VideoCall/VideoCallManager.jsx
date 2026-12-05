import React, { useEffect } from "react";
import useVideoCallStore from "../../store/videoCallStore";
import useUserStore from "../../store/useUserStore";
import VideoCallModel from "./VideoCallModel";
import useGroupCallStore from "../../store/groupCallStore";


const VideoCallManager = ({ socket }) => {
    const { user } = useUserStore();

    useEffect(() => {
        if (!user || !socket) return;

        const handleIncomingCall = ({ callerId, callerName, callerAvatar, callType, callId }) => {
            const { currentCall, incomingCall, isCallActive } = useVideoCallStore.getState();

            // Already in / ringing for another call -> auto-decline the new one
            if (currentCall || incomingCall || isCallActive || useGroupCallStore.getState().call) {
                socket.emit("reject_call", { callerId, callId });
                return;
            }

            const store = useVideoCallStore.getState();
            store.setIncomingCall({ callerId, callerName, callerAvatar, callId });
            store.setCallType(callType);
            store.setCallModalOpen(true);
            store.setCallStatus("ringing");
        };

        // Server could not reach the other user
        const handleCallFailed = () => {
            useVideoCallStore.getState().setCallStatus("failed");
            setTimeout(() => useVideoCallStore.getState().endCall(), 2000);
        };

        socket.on("incoming_call", handleIncomingCall);
        socket.on("call_failed", handleCallFailed);

        return () => {
            socket.off("incoming_call", handleIncomingCall);
            socket.off("call_failed", handleCallFailed);
        };
    }, [socket, user]);

    // Start an outgoing call
    const initiateCall = React.useCallback(({ receiverId, receiverName, callType = "video", receiverAvatar }) => {
        if (!user || !socket) return;

        // Don't start a second call while one is in progress
        const { currentCall, incomingCall } = useVideoCallStore.getState();
        if (currentCall || incomingCall) return;

        const callId = `${user._id}-${Date.now()}`;
        const store = useVideoCallStore.getState();

        store.setCurrentCall({
            callId,
            participantId: receiverId,
            participantName: receiverName,
            participantAvatar: receiverAvatar,
        });
        store.setCallType(callType);
        store.setCallModalOpen(true);
        store.setCallStatus("calling");

        socket.emit("initiate_call", {
            callerId: user._id,
            receiverId,
            callType,
            callId,
            callerInfo: {
                username: user.username,
                profilePicture: user.profilePicture,
            },
        });
    }, [user, socket]);

    // Expose initiateCall through the store so other components (ChatWindow) can trigger it
    useEffect(() => {
        useVideoCallStore.setState({ initiateCall });
    }, [initiateCall]);

    return <VideoCallModel socket={socket} />;
};

export default VideoCallManager;
