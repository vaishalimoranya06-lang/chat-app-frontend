export default function formatTimestamp(timestamp) {
    const now = new Date();
    const messageDate = new Date(timestamp).getTime();
    const diff = now - messageDate;
    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)} minutes ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} hours ago`;
    if (diff < 604800000) return `${Math.floor(diff / 86400000)} days ago`;
    return messageDate.toLocaleString();
}