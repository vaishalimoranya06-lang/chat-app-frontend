import React, { useEffect } from 'react';
import { RxCross2 } from 'react-icons/rx';
import useThemeStore from '../store/themeStore';

// Centered dialog with a dimmed backdrop. Closes on backdrop click and Escape.
const Modal = ({ title, onClose, children, footer, width = 'max-w-md' }) => {
  const { theme } = useThemeStore();
  const isDark = theme === 'dark';

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${width} max-h-[85vh] flex flex-col rounded-lg shadow-xl ${isDark ? 'bg-[#202c33] text-white' : 'bg-white text-black'}`}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-500/30">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="p-1 rounded hover:bg-gray-500/20">
            <RxCross2 className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <div className="px-4 py-3 border-t border-gray-500/30 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
};

export default Modal;
