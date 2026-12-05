// Desktop notifications, message sound and the unread count in the tab title.

const BASE_TITLE = (typeof document !== "undefined" && document.title) || "WhatsApp";

export const notificationsSupported = () => typeof window !== "undefined" && "Notification" in window;

export const requestNotificationPermission = async () => {
    if (!notificationsSupported() || Notification.permission !== "default") return;
    try {
        await Notification.requestPermission();
    } catch (_) {
        /* older browsers use a callback form; nothing useful to do on failure */
    }
};

let audioCtx = null;

// Short two-tone "pop" generated with WebAudio (no audio asset needed).
export const playMessageSound = () => {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = audioCtx || new Ctx();
        if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});

        const now = audioCtx.currentTime;
        [880, 1175].forEach((freq, i) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = "sine";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, now + i * 0.09);
            gain.gain.exponentialRampToValueAtTime(0.15, now + i * 0.09 + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.12);
            osc.connect(gain).connect(audioCtx.destination);
            osc.start(now + i * 0.09);
            osc.stop(now + i * 0.09 + 0.13);
        });
    } catch (_) {
        /* autoplay policy or no audio device: stay silent */
    }
};

// Show a desktop notification only when the user is not looking at the app.
export const showMessageNotification = ({ title, body, icon, tag, onClick }) => {
    if (!notificationsSupported() || Notification.permission !== "granted") return null;
    if (typeof document !== "undefined" && document.visibilityState === "visible" && document.hasFocus()) {
        return null;
    }
    try {
        const n = new Notification(title, { body, icon: icon || "/logo192.png", tag, renotify: !!tag });
        n.onclick = () => {
            window.focus();
            if (onClick) onClick();
            n.close();
        };
        return n;
    } catch (_) {
        return null;
    }
};

export const setTabUnreadCount = (count) => {
    if (typeof document === "undefined") return;
    document.title = count > 0 ? `(${count > 99 ? "99+" : count}) ${BASE_TITLE}` : BASE_TITLE;
};
