import { io } from 'socket.io-client';

let socket = null;

// The server authenticates the socket from the httpOnly auth cookie (sent because of
// `withCredentials`), so the client no longer has to announce which user it is.
export const initializeSocket = () => {
    if (socket) return socket;

    const BACKEND_URL = process.env.REACT_APP_API_URL;

    socket = io(BACKEND_URL, {
        withCredentials: true,
        transports: ["websocket", "polling"],
        // Keep retrying (the old config gave up for good after 5 attempts, 10s apart).
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
    });

    // Connection events
    socket.on("connect", () => {
        console.log("socket connected", socket?.id);
    });

    socket.on("connect_error", (error) => {
        console.error("socket connection error", error.message);

        // Session expired / not logged in: retrying can't help, and the stale socket must be
        // dropped so the next login creates a fresh one.
        if (error.message === "unauthorized") {
            disconnectSocket();
        }
    });

    // Disconnected event
    socket.on("disconnect", (reason) => {
        console.log("socket disconnected", reason);
    });

    return socket;
};

export const getsocket = () => {
    if (!socket) {
        return initializeSocket();
    }
    return socket;
};

export const disconnectSocket = () => {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
};
