 import React from 'react';
 import {motion} from 'framer-motion';
 import {FaWhatsapp} from 'react-icons/fa';


 export default function Loader({ progress = 0 }) {
    return (
        <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-50">
            <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.5, type: 'spring', stiffness: 260, damping: 20 }}
                className="w-24 h-24 flex items-center justify-center bg-black rounded-full shadow-lg"
            >
                <FaWhatsapp className="text-green-500 text-6xl" />
            </motion.div>
            <div className="w-64 bg-white bg-opacity-20 rounded-full mt-4 overflow-hidden">
                <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${progress}%` }}
                    transition={{ duration: 0.5 }}
                    className="h-2 bg-green-500"
                />
            </div>
            <p className="text-white text-lg font-semibold">Loading... {progress}%</p>
        </div>
    );
}