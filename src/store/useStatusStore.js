import { create } from "zustand";
import { getsocket } from "../services/chat.services";
import axiosInstance from "../services/url.services";

const errorMessage = (error, fallback) =>
    error?.response?.data?.Message || error?.message || fallback;

const useStatusStore = create((set, get) => ({
    //state
    statuses: [],
    loading: false,
    error: null,

    //Active
    setStatuses: (statuses) => set({ statuses }),
    setLoading: (loading) => set({ loading }),
    setError: (error) => set({ error }),

    //Initilize the socket listerners
    initializeSocket: () => {
        const socket = getsocket();
        if (!socket) return;

        // remove first: calling this twice used to stack duplicate listeners
        socket.off("new_status");
        socket.off("status_deleted");
        socket.off("status_viewed");

        //Real- time status events
        // (the server emits "new_status"; this used to listen for "new_Status" and cleanup removed
        // "new_status", so neither side ever matched)
        socket.on("new_status", (newStatus) => {
            set((state) => ({
                statuses: state.statuses.some((s) => s._id === newStatus._id)
                    ? state.statuses : [newStatus, ...state.statuses]
            }))
        });

        socket.on("status_deleted", (statusId) => {
            set((state) => ({
                statuses: state.statuses.filter((s) => s._id !== statusId),
            }))
        });

        // the server sends one object: { statusId, viewerId, totalViews, viewers }
        socket.on("status_viewed", ({ statusId, viewers }) => {
            set((state) => ({
                statuses: state.statuses.map((status) =>
                    status._id === statusId ? { ...status, viewers } : status
                ),
            }));
        });
    },

    cleanupSocket: () => {
        const socket = getsocket();
        if (socket) {
            socket.off("new_status");
            socket.off("status_deleted");
            socket.off("status_viewed");
        }
    },


    //fetch status
    fetchStatuses: async () => {
        set({ loading: true, error: null })
        try {
            const { data } = await axiosInstance.get("/status");
            set({ statuses: data.data || [], loading: false })
        } catch (error) {
            console.error("Error fetching status", error)
            set({ error: errorMessage(error, "Failed to load statuses"), loading: false })
        }
    },

    //create status
    createStatus: async (statusData) => {
        set({ loading: true, error: null });
        try {
            const formData = new FormData();

            if (statusData.file) {
                formData.append("media", statusData.file)
            }

            if (statusData.content?.trim()) {
                formData.append("content", statusData.content)
            }

            // No manual Content-Type: the browser must add the multipart boundary itself
            const { data } = await axiosInstance.post('/status', formData);

            //add to status in local state
            // (loading was never set back to false on success, so the page stayed on "Creating..." forever)
            set((state) => ({
                loading: false,
                statuses: !data.data || state.statuses.some((s) => s._id === data.data._id)
                    ? state.statuses : [data.data, ...state.statuses]
            }))

            return data.data;
        } catch (error) {
            console.error("Error creating status", error)
            set({ error: errorMessage(error, "Failed to create status"), loading: false })
            throw error
        }
    },


    //view status
    // Runs in the background while a status is playing, so it deliberately doesn't touch the page-level
    // `loading`/`error` state (it used to set loading=true and never clear it, hiding the whole list).
    viewStatus: async (statusId) => {
        try {
            const { data } = await axiosInstance.put(`/status/${statusId}/view`);
            const viewers = data?.data?.viewers;
            if (viewers) {
                set((state) => ({
                    statuses: state.statuses.map((status) =>
                        status._id === statusId ? { ...status, viewers } : status
                    ),
                }));
            }
        } catch (error) {
            console.error("Error marking status as viewed", error);
        }
    },

    deleteStatus: async (statusId) => {
        try {
            set({ loading: true, error: null });
            await axiosInstance.delete(`/status/${statusId}`);
            set((state) => ({
                loading: false,
                statuses: state.statuses.filter((s) => s._id !== statusId),
            }));
        } catch (error) {
            console.error("Error deleting status", error);
            set({ error: errorMessage(error, "Failed to delete status"), loading: false });
            throw error;
        }
    },


    getStatusViewers: async (statusId) => {
        try {
            const { data } = await axiosInstance.get(`/status/${statusId}/viewers`)
            return data.data;
        } catch (error) {
            console.error("Error getting status viewers", error);
            set({ error: errorMessage(error, "Failed to load viewers") });
            throw error;
        }
    },

    //helper function for grouped status: { [userId]: { id, name, avatar, statuses: oldest -> newest } }
    getGroupedStatus: () => {
        const { statuses } = get();
        const grouped = statuses.reduce((acc, status) => {
            const statusUserId = status.user?._id;
            if (!statusUserId) return acc;

            if (!acc[statusUserId]) {
                acc[statusUserId] = {
                    id: statusUserId,
                    name: status?.user?.username,
                    avatar: status?.user?.profilePicture,
                    statuses: []
                }
            }

            acc[statusUserId].statuses.push({
                id: status._id,
                media: status.content,
                contentType: status.contentType,
                timestamp: status.createdAt,
                viewers: status.viewers || [],
            });
            return acc;
        }, {});

        // The server returns newest first, so statuses[length - 1] was the *oldest* one: the list showed
        // the wrong "last updated" time and the preview played newest-first. Play oldest -> newest.
        Object.values(grouped).forEach((group) =>
            group.statuses.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
        );

        return grouped;
    },


    getUserStatuses: (userId) => {
        const groupedStatus = get().getGroupedStatus();
        return userId ? groupedStatus[userId] : null;
    },


    getOtherStatuses: (userId) => {
        const groupedStatus = get().getGroupedStatus();
        const latest = (group) => new Date(group.statuses[group.statuses.length - 1].timestamp);
        return Object.values(groupedStatus)
            // (was `contact.Id`, which doesn't exist, so your own statuses showed up under "Recent updates")
            .filter((contact) => contact.id !== userId)
            .sort((a, b) => latest(b) - latest(a));
    },

    //clear error
    clearError: () => set({ error: null }),

    reset: () =>
        set({
            statuses: [],
            loading: false,
            error: null,
        }),
}));


export default useStatusStore;
