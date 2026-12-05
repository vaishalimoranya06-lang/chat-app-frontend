import { create } from 'zustand';
import { persist } from 'zustand/middleware';


// `user` used to default to the *string* 'null', which is truthy: `if (user)` checks passed for
// logged-out users and `user._id` was silently undefined. It is now a real null.
const useUserStore = create(
    persist(
        set => ({
            user: null,
            isAuthenticated: false,
            setUser: (userData) => set({ user: userData, isAuthenticated: true }),
            clearUser: () => set({ user: null, isAuthenticated: false })
        }),
        {
            name: 'user-storage',
            version: 1,
            // Repair state persisted by the old version (zustand v5 persists to localStorage by default)
            migrate: (persisted) => {
                if (!persisted || typeof persisted !== 'object') return persisted;
                return {
                    ...persisted,
                    user: typeof persisted.user === 'object' ? persisted.user : null,
                };
            },
        }
    ),
);

export default useUserStore;
