
import React, { useEffect, useState } from "react";
import Layout from "./Layout";
import { motion } from "framer-motion";
import ChatList from "../pages/ChatSection/ChatList";
import { getAllUsers } from "../services/user.services";
import useLayoutStore from "../store/layoutStore";

const HomePage = () => {
  const setSelectedContact = useLayoutStore(
    (state) => state.setSelectedContact
  );

  const [allUsers, setAllUsers] = useState([]);

  const getUser = async () => {
    try {
      const result = await getAllUsers();
      console.log("result in getuser", result)

      if (result.status === "success") {

        console.log("test ....")
        setAllUsers(result.data);
      }
    } catch (error) {
      console.error("Error fetching users:", error);
    }
  };

  useEffect(() => {
    getUser();
  }, []);

  return (
    <Layout>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
        className="h-full"
      >
        <ChatList
          contacts={allUsers}
          setselectedContact={setSelectedContact}
        />
      </motion.div>
    </Layout>
  );
};

export default HomePage;
