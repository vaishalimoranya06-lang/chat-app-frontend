
import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FaWhatsapp } from "react-icons/fa";
import {
  MdCall,
  MdDonutLarge,
  MdPerson,
  MdSettings,
} from "react-icons/md";
import { motion } from "framer-motion";

import userThemeStore from "../store/themeStore";
import useUserStore from "../store/useUserStore";
import useLayoutStore from "../store/layoutStore";
import { useChatStore } from "../store/chatStore";
import { totalUnread } from "../utils/chatHelpers";

const Sidebar = () => {
  const location = useLocation();

  const [isMobile, setIsMobile] = useState(
    window.innerWidth < 768
  );

  const { theme } = userThemeStore();
  const { user } = useUserStore();
  const unread = useChatStore((state) => totalUnread(state.conversations?.data));

  const {
    activeTab,
    setActiveTab,
    selectedContact,
  } = useLayoutStore();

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
    const pathToTab = {
      "/": "chats",
      "/status": "status",
      "/calls": "calls",
      "/user-profile": "profile",
      "/setting": "setting",
    };

    setActiveTab(pathToTab[location.pathname] || "chats");
  }, [location.pathname, setActiveTab]);

  if (isMobile && selectedContact) {
    return null;
  }

  const links = [
    {
      to: "/",
      tab: "chats",
      icon: FaWhatsapp,
      label: "Chats",
    },
    {
      to: "/status",
      tab: "status",
      icon: MdDonutLarge,
      label: "Status",
    },
    {
      to: "/calls",
      tab: "calls",
      icon: MdCall,
      label: "Calls",
    },
    {
      to: "/user-profile",
      tab: "profile",
      icon: MdPerson,
      label: "Profile",
    },
    {
      to: "/setting",
      tab: "setting",
      icon: MdSettings,
      label: "Settings",
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className={`
        ${
          isMobile
            ? "fixed bottom-0 left-0 right-0 h-16"
            : "w-16 h-screen border-r"
        }
        ${
          theme === "dark"
            ? "bg-gray-800 border-gray-600"
            : "bg-[rgb(239,242,254)] border-gray-300"
        }
        flex items-center py-4 shadow-lg z-40
        ${
          isMobile
            ? "flex-row justify-around"
            : "flex-col justify-between"
        }
      `}
    >
      <div
        className={`flex items-center ${
          isMobile
            ? "flex-row justify-around w-full"
            : "flex-col gap-8"
        }`}
      >
        {links.map(({ to, tab, icon: Icon, label }) => (
          <Link
            key={tab}
            to={to}
            aria-label={label}
            title={label}
            onClick={() => setActiveTab(tab)}
            className={`
              relative p-2 rounded-full transition-colors
              ${
                activeTab === tab
                  ? theme === "dark"
                    ? "bg-gray-200 text-gray-900"
                    : "bg-gray-300 text-gray-900"
                  : theme === "dark"
                    ? "text-gray-300 hover:bg-gray-700"
                    : "text-gray-600 hover:bg-gray-200"
              }
            `}
          >
            <Icon className="h-6 w-6" />
            {tab === "chats" && unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-green-500 text-white text-[10px] font-semibold">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
        ))}
      </div>

      {!isMobile && (
        <div
          className={`mb-4 ${
            theme === "dark" ? "text-white" : "text-gray-800"
          }`}
          title={user?.username || "User"}
        >
          <MdPerson className="h-6 w-6" />
        </div>
      )}
    </motion.div>
  );
};

export default Sidebar;
