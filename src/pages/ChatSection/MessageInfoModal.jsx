import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { FaCheckDouble } from 'react-icons/fa';
import Modal from '../../components/Modal';
import { useChatStore } from '../../store/chatStore';

const fmt = (value) => {
  const d = value ? new Date(value) : null;
  return d && !isNaN(d) ? format(d, 'dd MMM, HH:mm') : '';
};

const Row = ({ entry }) => (
  <li className="flex items-center justify-between gap-3 py-1.5">
    <span className="flex items-center gap-2 min-w-0">
      <img src={entry.user?.profilePicture || '/logo192.png'} alt="" className="w-8 h-8 rounded-full object-cover" />
      <span className="truncate">{entry.user?.username || 'Unknown'}</span>
    </span>
    <span className="text-xs opacity-70 shrink-0">{fmt(entry.at)}</span>
  </li>
);

// Who has received / read my message, and when.
const MessageInfoModal = ({ message, onClose }) => {
  const fetchMessageInfo = useChatStore((s) => s.fetchMessageInfo);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchMessageInfo(message._id)
      .then((data) => { if (alive) setInfo(data); })
      .catch((e) => { if (alive) setError(e?.response?.data?.Message || 'Could not load message info'); });
    return () => { alive = false; };
  }, [message._id, fetchMessageInfo]);

  const reads = info?.read || [];
  const readIds = new Set(reads.map((r) => String(r.user?._id || r.user)));
  // the server's "delivered" list also contains the people who read it; they are shown under "Read by"
  const delivered = (info?.delivered || []).filter((d) => !readIds.has(String(d.user?._id || d.user)));
  const pending = info?.pending || [];

  return (
    <Modal title="Message info" onClose={onClose}>
      {error && <p className="text-red-500">{error}</p>}
      {!info && !error && <p className="opacity-60">Loading…</p>}
      {info && (
        <div className="space-y-4">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-blue-500"><FaCheckDouble /> Read by</h3>
            {reads.length === 0
              ? <p className="text-sm opacity-60 mt-1">Not read yet</p>
              : <ul>{reads.map((r, i) => <Row key={i} entry={r} />)}</ul>}
          </div>
          <div>
            <h3 className="flex items-center gap-2 font-semibold"><FaCheckDouble className="opacity-60" /> Delivered to</h3>
            {delivered.length === 0
              ? <p className="text-sm opacity-60 mt-1">{pending.length ? 'Nobody else yet' : reads.length ? 'Everyone has read it' : 'Not delivered yet'}</p>
              : <ul>{delivered.map((d, i) => <Row key={i} entry={d} />)}</ul>}
          </div>
          {pending.length > 0 && (
            <div>
              <h3 className="font-semibold opacity-80">Not delivered yet</h3>
              <ul>
                {pending.map((u) => (
                  <li key={u._id} className="flex items-center gap-2 py-1.5">
                    <img src={u.profilePicture || '/logo192.png'} alt="" className="w-8 h-8 rounded-full object-cover" />
                    <span className="truncate">{u.username || 'Unknown'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

export default MessageInfoModal;
