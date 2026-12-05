import React from 'react'
import formatTimestamp from '../../utils/formatTime';

// Green ring split into one segment per status (WhatsApp style). A single circle with a dash pattern
// is enough; the old code drew N identical overlapping circles with an invalid `rotate(` transform.
export const StatusRing = ({ count, className }) => {
    const circumference = 2 * Math.PI * 48;
    const gap = count > 1 ? 6 : 0;
    const segment = circumference / Math.max(count, 1);

    return (
        <svg className={className} viewBox="0 0 100 100">
            <circle
                cx="50"
                cy="50"
                r="48"
                fill="none"
                stroke="#25D366"
                strokeWidth="4"
                strokeDasharray={`${segment - gap} ${gap}`}
                transform="rotate(-90 50 50)"
            />
        </svg>
    );
};

const StatusList = ({ contact, onPreview, theme }) => {
    const lastStatus = contact.statuses[contact.statuses.length - 1];

    return (
        <div className='flex items-center space-x-4 py-2 cursor-pointer'
            onClick={onPreview}>
            <div className='relative'>
                <img src={contact.avatar || '/logo192.png'}
                    alt={contact?.name} className='h-14 w-14 rounded-full object-cover' />
                <StatusRing count={contact.statuses.length} className="absolute top-0 left-0 w-14 h-14" />
            </div>
            <div>
                <p className="font-semibold">{contact?.name}</p>
                <p className={`text-sm ${theme === 'dark' ? "text-gray-400" : "text-gray-500"}`}>
                    {formatTimestamp(lastStatus.timestamp)}
                </p>
            </div>
        </div>
    );
};

export default StatusList
