const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;

export default function formatTimestamp(timestamp) {
    const messageDate = new Date(timestamp);
    if (isNaN(messageDate.getTime())) return '';

    const diff = Date.now() - messageDate.getTime();
    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return plural(Math.floor(diff / 60000), 'minute');
    if (diff < 86400000) return plural(Math.floor(diff / 3600000), 'hour');
    if (diff < 604800000) return plural(Math.floor(diff / 86400000), 'day');
    // (this used to call .toLocaleString() on a *number*, printing e.g. "1,700,000,000,000")
    return messageDate.toLocaleString();
}
