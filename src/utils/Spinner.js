import React from "react";
import { motion } from "framer-motion";
import { FaSpinner } from "react-icons/fa";

export default function Spinner({ size = 'medium', color = 'text-white' }) {
    const sizeClasses = {
        small: 'w-4 h-4',
        medium: 'w-8 h-8',
        large: 'w-12 h-12'
    };

    return (
        <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
        >
            <FaSpinner className={`${sizeClasses[size]} ${color}`} />
        </motion.div>
    );
}