import React, { useEffect, useRef, useState } from 'react';
import { FaPaperPlane, FaTrash } from 'react-icons/fa';
import { formatDuration } from '../../utils/chatHelpers';

const MAX_SECONDS = 15 * 60;

const pickMimeType = () => {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return candidates.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
};

const extensionFor = (mime) =>
  mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';

// Records from the microphone as soon as it mounts. Calls onSend(file, seconds) or onCancel(error?).
function VoiceRecorder({ theme, onSend, onCancel }) {
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const startedAtRef = useRef(0);
  const sendOnStopRef = useRef(false);
  const doneRef = useRef(false);
  const onSendRef = useRef(onSend);
  const onCancelRef = useRef(onCancel);

  useEffect(() => {
    onSendRef.current = onSend;
    onCancelRef.current = onCancel;
  });

  const releaseMic = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
          throw new Error('Voice recording is not supported in this browser (it needs https:// or localhost).');
        }
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const mimeType = pickMimeType();
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        recorderRef.current = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data?.size) chunksRef.current.push(e.data);
        };
        recorder.onstop = () => {
          releaseMic();
          if (doneRef.current) return;
          doneRef.current = true;
          if (!sendOnStopRef.current || chunksRef.current.length === 0) {
            onCancelRef.current();
            return;
          }
          // strip codec parameters ("audio/webm;codecs=opus" -> "audio/webm") so the server's type check passes
          const baseType = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
          const blob = new Blob(chunksRef.current, { type: baseType });
          const file = new File([blob], `voice-${Date.now()}.${extensionFor(baseType)}`, { type: baseType });
          onSendRef.current(file, Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)));
        };

        startedAtRef.current = Date.now();
        recorder.start(250);
      } catch (error) {
        if (cancelled) return;
        doneRef.current = true;
        onCancelRef.current(
          error?.name === 'NotAllowedError' ? new Error('Microphone permission was denied') : error
        );
      }
    })();

    return () => {
      cancelled = true;
      doneRef.current = true; // leaving the chat discards the recording
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch (_) { /* already stopped */ }
      }
      releaseMic();
    };
  }, []);

  // timer (+ auto-send at the limit)
  useEffect(() => {
    const timer = setInterval(() => {
      if (!startedAtRef.current) return;
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_SECONDS) finish(true);
    }, 250);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = (send) => {
    sendOnStopRef.current = send;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    else if (!doneRef.current) {
      doneRef.current = true;
      onCancelRef.current();
    }
  };

  return (
    <div className="flex-grow flex items-center gap-3">
      <button type="button" aria-label="Discard recording" onClick={() => finish(false)} className="text-red-500 p-2">
        <FaTrash className="h-5 w-5" />
      </button>
      <span className="flex items-center gap-2 flex-grow">
        <span className="inline-block w-3 h-3 rounded-full bg-red-500 animate-pulse" />
        <span className={theme === 'dark' ? 'text-white' : 'text-gray-800'}>{formatDuration(seconds)}</span>
        <span className="text-xs opacity-60">Recording…</span>
      </span>
      <button type="button" aria-label="Send voice message" onClick={() => finish(true)} className="focus:outline-none">
        <FaPaperPlane className="h-6 w-6 text-green-500" />
      </button>
    </div>
  );
}

export default VoiceRecorder;
