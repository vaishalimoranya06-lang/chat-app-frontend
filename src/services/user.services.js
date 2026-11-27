import axiosInstance from "./url.services";



export const sendOtp = async (phoneNumber, phoneSuffix,email) => {
    try {
        const response = await axiosInstance.post('/auth/send-otp', { phoneNumber, phoneSuffix,email });
        return response.data;
    } catch (error) {
        throw error.response ? error.response.data : error.message;
    }
};


export const verifyOtp = async (phoneNumber, phoneSuffix, otp, email) => {
    try {
        const response = await axiosInstance.post('/auth/verify-otp', {
            phoneNumber,
            phoneSuffix,
            otp,
            email
        });

        return response.data;
    } catch (error) {
        throw error.response ? error.response.data : error.message;
    }
};


export const updateProfile = async (updateData) => {
    try {
        const response = await axiosInstance.put(
            '/auth/update-profile',
            updateData
        );
        return response.data;
    } catch (error) {
        throw error.response ? error.response.data : error.message;
    }
};


export const checkUserAuth = async () => {
    try {
        const response = await axiosInstance.get('/auth/check-auth');
        console.log("response", response)
        if (response.data.status === 'success') {
            return {isAuthenticated: true, user: response?.data?.data};
        }else {
            return {isAuthenticated: false};
        }  
    } catch (error) {
        throw error.response ? error.response.data : error.message;
    }
};


export const logoutUser = async () => {
    try {
        const response = await axiosInstance.get('/auth/logout');
        return response.data;
    } catch (error) {
        throw error.response ? error.response.data : error.message;
    }
}; 


export const getAllUsers = async () => {
    console.log("call api to get users ")
    try {
        const response = await axiosInstance.get('/auth/users');
        return response.data;
    } catch (error) {
        throw error.response ? error.response.data : error.message;
    }
};