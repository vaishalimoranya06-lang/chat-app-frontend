import React, { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { RxCross2 } from 'react-icons/rx';
import { FaChevronLeft, FaChevronRight, FaEye, FaTrash } from 'react-icons/fa';
import formatTimestamp from '../../utils/formatTime';

const IMAGE_DURATION_MS = 5000; // how long a text/image status stays on screen
const TICK_MS = 100;

const StatusPreview = ({ contact, currentIndex, onClose, onPrev, onNext, onDelete, theme, currentUser }) => {
    const [progress, setProgress] = useState(0);
    const [showViewers, setShowViewers] = useState(false)

    const currentStatus = contact?.statuses?.[currentIndex];
    // (was `contact.id === currentUser.id`; the user's id is `_id`, so nobody was ever the owner)
    const isOwner = contact?.id === currentUser?._id;
    const isVideo = currentStatus?.contentType === 'video';
    const viewers = currentStatus?.viewers || [];

    // Always call the latest onNext from the timer without restarting the timer on every parent render
    const onNextRef = useRef(onNext);
    useEffect(() => {
        onNextRef.current = onNext;
    });

    // Moving to another status resets the bar and hides the viewers list
    useEffect(() => {
        setProgress(0);
        setShowViewers(false);
    }, [currentStatus?.id]);

    // Auto-advance text/image statuses. Videos advance when they finish playing (see <video> below),
    // and the timer pauses while the viewers list is open.
    useEffect(() => {
        if (!currentStatus || isVideo || showViewers) return;

        let elapsed = 0;
        const timer = setInterval(() => {
            elapsed += TICK_MS;
            setProgress(Math.min(100, (elapsed / IMAGE_DURATION_MS) * 100));
            if (elapsed >= IMAGE_DURATION_MS) {
                clearInterval(timer);
                onNextRef.current();
            }
        }, TICK_MS);

        return () => clearInterval(timer);
        // keyed on the status id on purpose: depending on the whole object would restart the timer each render
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentStatus?.id, isVideo, showViewers]);

    if (!currentStatus) return null;

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 w-full h-full bg-black bg-opacity-90 z-50 flex items-center justify-center"
            style={{ backdropFilter: "blur(5px)" }}
            onClick={onClose} // (was `onclose`, which doesn't exist)
        >

            <div
                className='relative w-full h-full max-w-4xl mx-auto flex justify-center items-center'
                onClick={(e) => e.stopPropagation()}
            >
                <div className={`w-full h-full ${theme === 'dark' ? "bg-[#202c33]" : "bg-gray-800"} relative flex items-center justify-center overflow-hidden`}>

                    {/* progress bars: one per status */}
                    <div className="absolute top-2 left-2 right-2 flex gap-1 z-20">
                        {contact.statuses.map((status, index) => (
                            <div key={status.id} className="flex-1 h-1 bg-gray-500 bg-opacity-60 rounded overflow-hidden">
                                <div
                                    className="h-full bg-white"
                                    style={{
                                        width: index < currentIndex ? "100%" : index === currentIndex ? `${progress}%` : "0%",
                                    }}
                                />
                            </div>
                        ))}
                    </div>

                    {/* header: who + when + actions */}
                    <div className="absolute top-6 left-4 right-4 flex items-center justify-between z-20 text-white">
                        <div className="flex items-center space-x-3">
                            <img
                                src={contact.avatar || '/logo192.png'}
                                alt={contact.name}
                                className="w-10 h-10 rounded-full object-cover"
                            />
                            <div>
                                <p className="font-semibold">{isOwner ? "My status" : contact.name}</p>
                                <p className="text-xs text-gray-300">{formatTimestamp(currentStatus.timestamp)}</p>
                            </div>
                        </div>

                        <div className="flex items-center space-x-4">
                            {isOwner && (
                                <button
                                    onClick={() => onDelete(currentStatus.id)}
                                    title="Delete status"
                                    className="focus:outline-none hover:text-red-400"
                                >
                                    <FaTrash />
                                </button>
                            )}
                            <button onClick={onClose} title="Close" className="focus:outline-none">
                                <RxCross2 className="h-6 w-6" />
                            </button>
                        </div>
                    </div>

                    {/* the status itself */}
                    {currentStatus.contentType === 'text' && (
                        <p className="text-white text-3xl text-center px-10 break-words max-w-full">
                            {currentStatus.media}
                        </p>
                    )}

                    {currentStatus.contentType === 'image' && (
                        <img
                            src={currentStatus.media}
                            alt="status"
                            className="max-w-full max-h-full object-contain"
                        />
                    )}

                    {isVideo && (
                        <video
                            key={currentStatus.id}
                            src={currentStatus.media}
                            autoPlay
                            playsInline
                            className="max-w-full max-h-full object-contain"
                            onTimeUpdate={(e) => {
                                const { currentTime, duration } = e.currentTarget;
                                if (duration) setProgress((currentTime / duration) * 100);
                            }}
                            onEnded={onNext}
                        />
                    )}

                    {/* previous / next */}
                    {currentIndex > 0 && (
                        <button
                            onClick={onPrev}
                            className="absolute left-2 top-1/2 -translate-y-1/2 z-20 text-white bg-black bg-opacity-40 rounded-full p-2"
                            aria-label="Previous status"
                        >
                            <FaChevronLeft />
                        </button>
                    )}
                    <button
                        onClick={onNext}
                        className="absolute right-2 top-1/2 -translate-y-1/2 z-20 text-white bg-black bg-opacity-40 rounded-full p-2"
                        aria-label="Next status"
                    >
                        <FaChevronRight />
                    </button>

                    {/* viewers (owner only) */}
                    {isOwner && (
                        <div className="absolute bottom-4 left-0 right-0 z-20 flex flex-col items-center text-white">
                            {showViewers && (
                                <div className="mb-2 w-72 max-h-48 overflow-y-auto rounded-lg bg-black bg-opacity-70 p-3 space-y-2">
                                    {viewers.length === 0 ? (
                                        <p className="text-sm text-gray-300 text-center">No views yet</p>
                                    ) : (
                                        viewers.map((viewer) => (
                                            <div key={viewer._id || viewer} className="flex items-center space-x-2">
                                                <img
                                                    src={viewer.profilePicture || '/logo192.png'}
                                                    alt={viewer.username}
                                                    className="w-8 h-8 rounded-full object-cover"
                                                />
                                                <span className="text-sm">{viewer.username || "Unknown"}</span>
                                            </div>
                                        ))
                                    )}
                                </div>
                            )}
                            <button
                                onClick={() => setShowViewers((prev) => !prev)}
                                className="flex items-center space-x-2 focus:outline-none"
                            >
                                <FaEye />
                                <span>{viewers.length}</span>
                            </button>
                        </div>
                    )}
                </div>
            </div>

        </motion.div>
    )
}

export default StatusPreview
