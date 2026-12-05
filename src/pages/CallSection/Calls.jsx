import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { FaPhoneAlt, FaVideo } from 'react-icons/fa';
import { MdCallMade, MdCallMissed, MdCallReceived } from 'react-icons/md';
import Layout from '../../components/Layout';
import axiosInstance from '../../services/url.services';
import useThemeStore from '../../store/themeStore';
import useUserStore from '../../store/useUserStore';
import { useChatStore } from '../../store/chatStore';
import useVideoCallStore from '../../store/videoCallStore';
import useGroupCallStore from '../../store/groupCallStore';
import formatTimestamp from '../../utils/formatTime';
import { formatDuration, idOf, sameId } from '../../utils/chatHelpers';

// Describe one call from my point of view
const describe = (call, myId) => {
  const outgoing = sameId(call.caller, myId);
  const other = outgoing ? call.receiver : call.caller;
  const group = !!call.isGroup;

  let label;
  let missed = false;
  if (call.status === 'answered') {
    label = `${outgoing ? 'Outgoing' : 'Incoming'}${call.duration ? ` · ${formatDuration(call.duration)}` : ''}`;
  } else if (call.status === 'rejected') {
    label = 'Declined';
  } else if (call.status === 'missed' && !outgoing) {
    label = 'Missed';
    missed = true;
  } else {
    label = outgoing ? 'No answer' : 'Missed';
    missed = !outgoing;
  }

  return {
    outgoing,
    missed,
    label,
    name: group ? call.groupName || 'Group call' : other?.username || 'Unknown user',
    avatar: group ? null : other?.profilePicture,
    otherId: idOf(other),
    other,
  };
};

const Calls = () => {
  const { theme } = useThemeStore();
  const { user } = useUserStore();
  const conversations = useChatStore((s) => s.conversations?.data);
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const isDark = theme === 'dark';

  const load = useCallback(async () => {
    try {
      const { data } = await axiosInstance.get('/chats/calls');
      setCalls(Array.isArray(data?.data) ? data.data : []);
    } catch (error) {
      toast.error(error?.response?.data?.Message || 'Could not load call history');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const callBack = (call, info, callType) => {
    const { currentCall, incomingCall, initiateCall } = useVideoCallStore.getState();
    if (currentCall || incomingCall || useGroupCallStore.getState().call) {
      toast.info('Finish your current call first');
      return;
    }

    if (call.isGroup) {
      const conv = (conversations || []).find((c) => c._id === idOf(call.conversation));
      if (!conv) return toast.error('You are no longer in this group');
      useGroupCallStore.getState().startCall(conv, callType);
      return;
    }

    if (typeof initiateCall !== 'function' || !info.otherId) return;
    initiateCall({
      receiverId: info.otherId,
      receiverName: info.other?.username,
      callType,
      receiverAvatar: info.other?.profilePicture,
    });
  };

  return (
    <Layout>
      <div className={`w-full h-screen flex flex-col border-r ${isDark ? 'bg-[#111b21] border-gray-600 text-white' : 'bg-white border-gray-200 text-black'}`}>
        <div className="p-4">
          <h2 className="text-xl font-semibold">Calls</h2>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading && <p className="p-4 text-center opacity-60">Loading…</p>}
          {!loading && calls.length === 0 && (
            <p className="p-4 text-center opacity-60">No calls yet. Start one from a chat.</p>
          )}

          {calls.map((call) => {
            const info = describe(call, user?._id);
            const Arrow = info.missed ? MdCallMissed : info.outgoing ? MdCallMade : MdCallReceived;

            return (
              <div key={call._id} className={`p-3 flex items-center gap-3 ${isDark ? 'hover:bg-gray-800' : 'hover:bg-gray-100'}`}>
                {info.avatar || !call.isGroup ? (
                  <img src={info.avatar || '/logo192.png'} alt="" className="w-12 h-12 rounded-full object-cover shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-gray-500/40 flex items-center justify-center shrink-0 text-lg">👥</div>
                )}

                <div className="flex-1 min-w-0">
                  <p className={`font-semibold truncate ${info.missed ? 'text-red-500' : ''}`}>{info.name}</p>
                  <p className="text-sm opacity-70 flex items-center gap-1">
                    <Arrow className={info.missed ? 'text-red-500' : 'text-green-500'} />
                    {info.label}
                    <span className="mx-1">·</span>
                    {formatTimestamp(call.startedAt || call.createdAt)}
                  </p>
                </div>

                <button type="button" aria-label="Voice call" title="Voice call" onClick={() => callBack(call, info, 'audio')} className="p-2 text-green-500">
                  <FaPhoneAlt />
                </button>
                <button type="button" aria-label="Video call" title="Video call" onClick={() => callBack(call, info, 'video')} className="p-2 text-green-500">
                  <FaVideo />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </Layout>
  );
};

export default Calls;
