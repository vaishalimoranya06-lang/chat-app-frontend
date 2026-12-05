import { create } from 'zustand';
import { persist } from 'zustand/middleware';



const useLoginStore = create(
    persist(
        set => ({
            step: 1,
            userphoneData: null,
            setStep: (newStep) => set({ step: newStep }),
            setUserphoneData: (newData) => set({ userphoneData: newData }),
            reset: () => set({ step: 1, userphoneData: null })
        }),
        {
            name: 'login-storage',
            version: 1,
            partialize: (state) => ({
                step: state.step,
                userphoneData: state.userphoneData,
            }),
            // old versions stored the string 'null'
            migrate: (persisted) => {
                if (!persisted || typeof persisted !== 'object') return persisted;
                return {
                    ...persisted,
                    userphoneData: typeof persisted.userphoneData === 'object' ? persisted.userphoneData : null,
                };
            },
        }
    )
);

export default useLoginStore;
