import React, { useEffect } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import './App.css';
import Login from './pages/user-login/Login';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { ProtectedRoute, PublicRoute } from './Protected';
import HomePage from './components/HomePage';
import UserDetails from './components/UserDetails';
import Status from './pages/StatusSection/Status';
import Setting from './pages/SettingSection/Setting';
import useUserStore from './store/useUserStore';
import { disconnectSocket, getsocket, initializeSocket } from './services/chat.services';
import { useChatStore } from './store/chatStore';
import VideoCallManager from './pages/VideoCall/VideoCallManager';
import GroupCall from './pages/VideoCall/GroupCall';
import Calls from './pages/CallSection/Calls';
import { requestNotificationPermission, setTabUnreadCount } from './utils/notifications';
import { totalUnread } from './utils/chatHelpers';


function App() {
  const user = useUserStore((state) => state.user);
  const userId = user?._id;
  const { setCurrentUser, initsocketListners, cleanup } = useChatStore();
  const unread = useChatStore((state) => totalUnread(state.conversations?.data));

  // "(3) WhatsApp" in the browser tab while there are unread messages in unmuted chats
  useEffect(() => {
    setTabUnreadCount(userId ? unread : 0);
  }, [unread, userId]);

  // ask once (after login) to show desktop notifications for new messages
  useEffect(() => {
    if (userId) requestNotificationPermission();
  }, [userId]);

  // Messages that arrived in the open chat while the tab was hidden count as read once you come back
  useEffect(() => {
    if (!userId) return undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') useChatStore.getState().maskMessagesAsRead();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [userId]);

  // Keyed on the user's *id*, not the user object. ProtectedRoute calls setUser() with a fresh object
  // on every mount, which used to tear the socket down and rebuild it (and React StrictMode did the
  // same in development) -- leaving components holding a dead socket.
  useEffect(() => {
    if (!userId) {
      // logged out: drop the connection and any cached chat data
      disconnectSocket();
      cleanup();
      return;
    }

    const socket = initializeSocket(); // idempotent: returns the existing socket if there is one
    if (socket) {
      setCurrentUser(useUserStore.getState().user);
      initsocketListners(); // removes its previous listeners first, so calling it again is safe
    }
  }, [userId, setCurrentUser, initsocketListners, cleanup]);

  return (
    <>
      <ToastContainer position='top-right' autoClose={3000} />

      {/* Mounted once for the whole session (not per page), so an incoming call is never missed while
          navigating, and an active call survives route changes. */}
      {userId && <VideoCallManager socket={getsocket()} />}
      {userId && <GroupCall socket={getsocket()} />}

      <Router>
        <Routes>
          <Route element={<PublicRoute />}>
            <Route path='/user-login' element={<Login />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/user-profile" element={<UserDetails />} />
            <Route path="/status" element={<Status />} />
            <Route path="/calls" element={<Calls />} />
            <Route path="/setting" element={<Setting />} />
          </Route>

          {/* unknown URLs (e.g. the Settings page's "/help" link) used to render a blank page */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </>
  );
}

export default App;
