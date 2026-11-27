import {create} from 'zustand';
import {persist} from 'zustand/middleware';



const useLoginStore = create(
persist(
    set => ({
        step: 1,
        userphoneData: 'null',
        setStep: (newStep) => set({step: newStep}),
        setUserphoneData: (newData) => set({userphoneData: newData}),
        reset: () => set({step: 1, userphoneData: 'null'})
    }),
    {
        name: 'login-storage',
        partialize: (state) => ({ 
            step: state.step,
             userphoneData: state.userphoneData,
        }),
    }
)
);

export default useLoginStore;