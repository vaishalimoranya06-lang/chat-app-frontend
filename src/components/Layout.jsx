
import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import userThemeStore from "../store/themeStore";
import Sidebar from "./Sidebar";
import { AnimatePresence, motion } from "framer-motion";
import useLayoutStore from "../store/layoutStore";
import ChatWindow from "../pages/ChatSection/ChatWindow";
import VideoCallManager from "../pages/VideoCall/VideoCallManager";
import { getsocket } from "../services/chat.services";

const Layout = ({
  children,
  isThemeDialogOpne,
  toggleThemeDialog,
  isStatusPreviewOpne,
  isStatusPreviewContent,
}) => {
  const selectedContact = useLayoutStore(
    (state) => state.selectedContact
  );

  const setSelectedContact = useLayoutStore(
    (state) => state.setSelectedContact
  );

  const location = useLocation();

  const [isMobile, setIsMobile] = useState(
    window.innerWidth < 768
  );

  const { theme, setTheme } = userThemeStore();

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  useEffect(() => {
    setSelectedContact(null);
  }, [location.pathname, setSelectedContact]);

  return (
    <div
      className={`min-h-screen ${
        theme === "dark"
          ? "bg-[#111b21] text-white"
          : "bg-gray-100 text-black"
      } flex relative`}
    >
      {!isMobile && <Sidebar />}

      <div
        className={`flex-1 flex overflow-hidden ${
          isMobile ? "flex-col" : ""
        }`}
      >
        <AnimatePresence initial={false} mode="wait">
          {(!selectedContact || !isMobile) && (
            <motion.div
              key="chatlist"
              initial={{ x: isMobile ? "-100%" : 0 }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "tween" }}
              className={`w-full md:w-2/5 h-full ${
                isMobile ? "pb-16" : ""
              }`}
            >
              {children}
            </motion.div>
          )}

          {(selectedContact || !isMobile) && (
            <motion.div
              key="chatWindow"
              initial={{ x: isMobile ? "100%" : 0 }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "tween" }}
              className="w-full h-full"
            >
              <ChatWindow
                selectedContact={selectedContact}
                setSelectedContact={setSelectedContact}
                isMobile={isMobile}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {isMobile && <Sidebar />}

      {/* Theme dialog */}
      {isThemeDialogOpne && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/50 z-50 p-4">
          <div
            className={`${
              theme === "dark"
                ? "bg-[#202c33] text-white"
                : "bg-white text-black"
            } p-6 rounded-lg shadow-lg max-w-sm w-full`}
          >
            <h2 className="text-2xl font-semibold mb-4">
              Choose a theme
            </h2>

            <div className="space-y-4">
              <label className="flex items-center space-x-3 cursor-pointer">
                <input
                  type="radio"
                  name="theme"
                  value="light"
                  checked={theme === "light"}
                  onChange={() => setTheme("light")}
                  className="form-radio text-blue-600"
                />
                <span>Light</span>
              </label>

              <label className="flex items-center space-x-3 cursor-pointer">
                <input
                  type="radio"
                  name="theme"
                  value="dark"
                  checked={theme === "dark"}
                  onChange={() => setTheme("dark")}
                  className="form-radio text-blue-600"
                />
                <span>Dark</span>
              </label>
            </div>

            <button
              onClick={toggleThemeDialog}
              className="mt-6 w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 transition duration-200"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Status preview */}
      {isStatusPreviewOpne && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/50 z-50">
          {isStatusPreviewContent}
        </div>
      )}

      {/* Always mounted so incoming calls are received on every page / with no chat open */}
      <VideoCallManager socket={getsocket()} />
    </div>
  );
};

export default Layout;
