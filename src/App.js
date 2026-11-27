// import logo from './logo.svg';
import React, { useEffect } from 'react';
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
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
import { disconnectSocket, initializeSocket } from './services/chat.services';
import { useChatStore } from './store/chatStore';
// import { disconnect } from 'mongoose';


function App() {
  const {user} = useUserStore();
  const {setCurrentUser,initsocketListners,cleanup} = useChatStore();

  useEffect (() => {
    if(user?._id) {
      const socket = initializeSocket();

      if(socket) {
        setCurrentUser(user);

        initsocketListners();
      }

    }

    return () => {
      cleanup();
      disconnectSocket();
    }

  },[user,setCurrentUser,initsocketListners,cleanup])
  return (
    <>
    <ToastContainer position='top-right' autoClose={3000}/>
    <Router>
      <Routes>
        <Route element={<PublicRoute/>}>
                <Route path='/user-login' element={<Login/>}/>
          </Route>

          <Route element={<ProtectedRoute/>}>
           <Route path="/" element={<HomePage/>}/>
           <Route path="/user-profile" element={<UserDetails/>}/> 
           <Route path="/status" element={<Status/>}/>
           <Route path="/setting" element={<Setting/>}/>
        </Route>
      </Routes>
    </Router>
    </>
  );
}

export default App;
