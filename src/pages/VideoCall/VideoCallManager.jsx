import React, { useEffect } from "react";
import useVideoCallStore from "../../store/videoCallStore";
import useUserStore from "../../store/useUserStore";
// import Video from "twilio/lib/rest/Video";
import VideoCallModel from "./VideoCallModel";


const VideoCallManager = ({socket}) => {
    const { setCurrentCall, setIncomingCall, setCallType, setCallModelOpen, setCallStatus ,endCall} = useVideoCallStore();

    const { user } = useUserStore();

    useEffect(() => {
        if (!user) return;

        //Handle incoming call event
        const handleIncomingCall = ({ callerId, callerName, callerAvatar, callType, callId }) => {
            setIncomingCall({
                callerId,
                callerName,
                callerAvatar,
                callId,
            });

            setCallType(callType);
            setCallModelOpen(true);
            setCallStatus("ringing");
        }

        const handleCallEnded = ({ reason }) => {
            setCallStatus("failed")
            setTimeout(() => {
                endCall();
            }, 2000);
        }

        socket.on("incoming_call", handleIncomingCall)
        socket.on("call_ended", handleCallEnded)

        return () => {
            socket.off("incoming_call", handleIncomingCall)
            socket.off("call_ended", handleCallEnded)
        }
    },[
        socket,
        setIncomingCall,
        setCallType,
        setCallModelOpen,
        setCallStatus,
        endCall,
    ]);

    //Memozed function to initiate a call
    const initiateCall = React.useCallback(({ receiverId, receiverName, callType="video", receiverAvatar }) => {
        const callId=`${user?.id}-${Date.now()}`;

        const callData = {
            callId,
            participants: receiverId,
            participantsName: receiverName,
            participantsAvatar: receiverAvatar,
        }


        setCurrentCall(callData);
        setCallType(callType);
        setCallModelOpen(true);
        setCallStatus("calling");


        //Emit the call initiation 
        socket.emit("initiate_call", {
            callerId: user?.id,
            receiverId,
            callType,
            CallerNameInfo: {
                username: user?.username,
                profilePicture: user?.profilePicture,
            },
        });
    }, [
        user,
        setCurrentCall,
        setCallType,
        setCallModelOpen,
        setCallStatus,
    ])


    //expose the initiateCall function to store 
    useEffect(() => {
        useVideoCallStore.setState({ initiateCall });
    }, [initiateCall]);

    return <VideoCallModel socket={socket}/>;

};

export default VideoCallManager;
