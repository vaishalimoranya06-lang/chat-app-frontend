import {create} from 'zustand';
import {persist} from 'zustand/middleware';



const useUserStore = create(
persist(
    set => ({
        step: 1,
        user: 'null',
        isAuthenticated: false,
        setUser : (userData) => set({user: userData, isAuthenticated: true}),
        clearUser: () => set({user: 'null', isAuthenticated: false})
    }),
    {
        name: 'user-storage',
        getStorage: () => localStorage,
        }
    ),
);

export default useUserStore;