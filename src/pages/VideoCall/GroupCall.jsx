import React, { useEffect, useRef } from 'react';
import { FaMicrophone, FaMicrophoneSlash, FaPhoneAlt, FaPhoneSlash, FaVideo, FaVideoSlash } from 'react-icons/fa';
import useGroupCallStore from '../../store/groupCallStore';
import { useChatStore } from '../../store/chatStore';
import useUserStore from '../../store/useUserStore';

// One participant's tile. The <video> stays mounted even for audio calls so remote audio always plays.
const Tile = ({ stream, name, avatar, muted = false, showVideo }) => {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null;
  }, [stream]);

  const hasVideo = showVideo && stream && stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live');

  return (
    <div className="relative bg-gray-800 rounded-lg overflow-hidden aspect-video flex items-center justify-center">
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={muted}
        className={`w-full h-full object-cover ${hasVideo ? 'block' : 'hidden'}`}
      />
      {!hasVideo && (
        <img src={avatar || '/logo192.png'} alt={name} className="w-20 h-20 rounded-full object-cover" />
      )}
      <span className="absolute bottom-2 left-2 text-xs text-white bg-black/60 rounded px-2 py-0.5">{name}</span>
    </div>
  );
};

const GroupCall = ({ socket }) => {
  const {
    call, incoming, localStream, peers, isAudioEnabled, isVideoEnabled,
    acceptIncoming, declineIncoming, leaveCall, toggleAudio, toggleVideo,
    onIncoming, onPeerJoined, onPeerLeft, onEnded, onSignal, reset,
  } = useGroupCallStore();
  const user = useUserStore((s) => s.user);
  const conversations = useChatStore((s) => s.conversations?.data || []);

  // server events
  useEffect(() => {
    if (!socket) return undefined;

    socket.on('group_call_incoming', onIncoming);
    socket.on('group_call_peer_joined', onPeerJoined);
    socket.on('group_call_peer_left', onPeerLeft);
    socket.on('group_call_signal', onSignal);
    socket.on('group_call_ended', onEnded);

    return () => {
      socket.off('group_call_incoming', onIncoming);
      socket.off('group_call_peer_joined', onPeerJoined);
      socket.off('group_call_peer_left', onPeerLeft);
      socket.off('group_call_signal', onSignal);
      socket.off('group_call_ended', onEnded);
    };
  }, [socket, onIncoming, onPeerJoined, onPeerLeft, onSignal, onEnded]);

  // logging out / unmounting must release the camera and mic
  useEffect(() => () => reset(), [reset]);

  // my own connection dropped: the server removes me from the room, so end locally too
  useEffect(() => {
    if (!socket) return undefined;
    const onDisconnect = () => { if (useGroupCallStore.getState().call) reset(); };
    socket.on('disconnect', onDisconnect);
    return () => socket.off('disconnect', onDisconnect);
  }, [socket, reset]);

  const conversation = conversations.find((c) => c._id === (call?.conversationId || incoming?.conversationId));
  const member = (id) => (conversation?.participants || []).find((p) => String(p._id || p) === String(id));

  // ---- someone is calling the group ----
  if (incoming && !call) {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4">
        <div className="w-full max-w-sm rounded-xl bg-gray-900 text-white p-6 text-center">
          <img src={incoming.callerAvatar || '/logo192.png'} alt="" className="w-24 h-24 rounded-full object-cover mx-auto mb-3" />
          <h2 className="text-xl font-semibold">{incoming.groupName || 'Group'}</h2>
          <p className="text-gray-300 mt-1">{incoming.callerName} is starting a group {incoming.callType} call…</p>
          <div className="flex justify-center gap-6 mt-6">
            <button type="button" aria-label="Decline" onClick={declineIncoming} className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center">
              <FaPhoneSlash />
            </button>
            <button type="button" aria-label="Join call" onClick={acceptIncoming} className="w-14 h-14 rounded-full bg-green-500 hover:bg-green-600 flex items-center justify-center">
              {incoming.callType === 'video' ? <FaVideo /> : <FaPhoneAlt />}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!call) return null;

  const isVideoCall = call.callType === 'video';
  const peerIds = Object.keys(peers);
  const total = peerIds.length + 1;
  const columns = total <= 1 ? 'grid-cols-1' : total <= 4 ? 'grid-cols-2' : 'grid-cols-3';

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-gray-900 text-white">
      <div className="px-4 py-3 flex items-center justify-between">
        <div>
          <h2 className="font-semibold">{call.groupName || 'Group call'}</h2>
          <p className="text-xs text-gray-400">
            {call.status === 'connected' ? `${total} in call` : peerIds.length ? 'Connecting…' : 'Waiting for others to join…'}
          </p>
        </div>
      </div>

      <div className={`flex-1 grid ${columns} gap-2 p-2 overflow-y-auto content-center`}>
        <Tile
          stream={localStream}
          name="You"
          avatar={user?.profilePicture}
          muted
          showVideo={isVideoCall && isVideoEnabled}
        />
        {peerIds.map((id) => (
          <Tile
            key={id}
            stream={peers[id]?.stream}
            name={member(id)?.username || 'Participant'}
            avatar={member(id)?.profilePicture}
            showVideo={isVideoCall}
          />
        ))}
      </div>

      <div className="py-4 flex justify-center gap-4">
        <button
          type="button"
          aria-label={isAudioEnabled ? 'Mute' : 'Unmute'}
          onClick={toggleAudio}
          className={`w-12 h-12 rounded-full flex items-center justify-center ${isAudioEnabled ? 'bg-gray-600 hover:bg-gray-700' : 'bg-red-500 hover:bg-red-600'}`}
        >
          {isAudioEnabled ? <FaMicrophone /> : <FaMicrophoneSlash />}
        </button>

        {isVideoCall && (
          <button
            type="button"
            aria-label={isVideoEnabled ? 'Turn camera off' : 'Turn camera on'}
            onClick={toggleVideo}
            className={`w-12 h-12 rounded-full flex items-center justify-center ${isVideoEnabled ? 'bg-gray-600 hover:bg-gray-700' : 'bg-red-500 hover:bg-red-600'}`}
          >
            {isVideoEnabled ? <FaVideo /> : <FaVideoSlash />}
          </button>
        )}

        <button type="button" aria-label="Leave call" onClick={leaveCall} className="w-12 h-12 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center">
          <FaPhoneSlash />
        </button>
      </div>
    </div>
  );
};

export default GroupCall;
