import { create } from "zustand";
import { persist } from "zustand/middleware";

const useLayoutStore = create(
    persist(
        (set) => ({
            // (the initial key was `active` while everything reads/writes `activeTab`)
            activeTab: 'chats',
            selectedContact: null,
            setSelectedContact: (contact) => set({ selectedContact: contact }),
            setActiveTab: (tab) => set({ activeTab: tab }),
        }),
        {
            name: "layout-storage",
            // Don't persist the selected contact: it goes stale (and Layout clears it on load anyway)
            partialize: (state) => ({ activeTab: state.activeTab }),
        }
    )
);

export default useLayoutStore;
