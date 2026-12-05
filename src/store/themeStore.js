import { create } from "zustand";
import { persist } from "zustand/middleware";

const userThemeStore = create(
    persist(
        (set) => ({
            theme: 'light',
            setTheme: (theme) => set({ theme }),
        }),
        {
            name: "theme-storage",
        }
    )
);

export default userThemeStore;