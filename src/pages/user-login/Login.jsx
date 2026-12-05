import React, { useState } from "react";
import useLoginStore from "../../store/useLoginStore";
import countries from "../../utils/countries";
import * as yup from "yup";
import { yupResolver } from "@hookform/resolvers/yup";
import avatar0 from "../../images/avatar.png";
import avatar1 from "../../images/girl.png";
import avatar2 from "../../images/avatar2.png";
import avatar3 from "../../images/man.png";
import avatar4 from "../../images/avatar1.png";
import avatar5 from "../../images/woman.png";
import { useForm } from "react-hook-form";
import userThemeStore from "../../store/themeStore";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import useUserStore from "../../store/useUserStore";
import { FaArrowLeft, FaChevronDown, FaPlus, FaSpinner, FaUser, FaWhatsapp } from "react-icons/fa";

import { toast } from "react-toastify";

import { sendOtp, updateProfile, verifyOtp } from "../../services/user.services";
import Spinner from "../../utils/Spinner";

// Login validation
const loginValidationSchema = yup
  .object()
  .shape({
    phoneNumber: yup
      .string()
      .notRequired()
      .matches(/^\d+$/, "Phone number must be a valid number")
      .transform((value, originalValue) => {
        return originalValue?.trim() === "" ? undefined : value;
      }),

    email: yup
      .string()
      .nullable()
      .notRequired()
      .email("Invalid email address")
      .transform((value, originalValue) => {
        return originalValue?.trim() === "" ? undefined : value;
      }),

  })
  .test(
    "at-least-one",
    "Either phone number or email is required",
    function (value) {
      return !!(value?.phoneNumber || value?.email);
    }
  );

// OTP validation
const otpValidationSchema = yup.object().shape({
  otp: yup
    .string()
    .length(6, "OTP must be 6 characters long")
    .required("OTP is required"),
});

// Profile validation
const profileValidationSchema = yup.object().shape({
  username: yup.string().required("Username is required"),

  agreed: yup
    .bool()
    .oneOf([true], "You must agree to the terms"),
});

const avatars = [
  avatar0,
  avatar1,
  avatar2,
  avatar3,
  avatar4,
  avatar5,
];

const Login = () => {
  const {
    step,
    setStep,
    userphoneData,
    setUserphoneData,
    reset: resetLoginState,
  } = useLoginStore();

  const [phoneNumber, setPhoneNumber] = useState("");
  const [selectedCountryCode, setSelectedCountry] = useState(countries[0]);
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [email, setEmail] = useState("");
  const [profilePicture, setProfilePicture] = useState(null);

  const [selectedAvatar, setSelectedAvatar] = useState(avatars[0]);
  const [profilePictureFile, setProfilePictureFile] = useState(null);
  const [showDropDown, setShowDropDown] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState("");

  const navigate = useNavigate();

  const { setUser } = useUserStore();

  const { theme } = userThemeStore();
  const [loading, setLoading] = useState(false);

  // Login form
  const {
    register: loginRegister,
    handleSubmit: handleLoginSubmit,
    formState: { errors: loginErrors },
  } = useForm({
    resolver: yupResolver(loginValidationSchema),
  });

  // The phone/email inputs are controlled (we need their values for the OTP request), but they must
  // ALSO forward changes to react-hook-form. Overriding `onChange` after spreading register() dropped
  // RHF's handler, so validation only worked by accident through onBlur.
  const phoneField = loginRegister("phoneNumber");
  const emailField = loginRegister("email");

  // OTP form
  const {
    handleSubmit: handleOtpSubmit,
    formState: { errors: otpErrors },
    setValue: setOtpValue,
  } = useForm({
    resolver: yupResolver(otpValidationSchema),
  });

  // Profile form
  const {
    register: profileRegister,
    handleSubmit: handleProfileSubmit,
    formState: { errors: profileErrors },
    watch,
  } = useForm({
    resolver: yupResolver(profileValidationSchema),
  });

  const filterCountries = countries.filter(
    (Country) =>
      Country.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      Country.dialCode.includes(searchTerm)
  );

  // The "phone OR email" rule belongs to the whole form, so no field shows it; surface it at the top.
  const onLoginInvalid = (errs) => {
    if (!errs.phoneNumber && !errs.email) {
      setError("Enter a phone number or an email address");
    }
  };

  const onLoginSubmit = async () => {
    try {
      setError("");
      setLoading(true);
      if (email) {
        const respose = await sendOtp(null, null, email);
        if (respose.status === 'success') {
          toast.info("OTP is send to your email");
          setUserphoneData({email:email});
          setStep(2)
        }
      } else {
        const response = await sendOtp(phoneNumber, selectedCountryCode.dialCode);
        if (response.status === 'success') {
          toast.info("OTP is send to phone numberr");
          setUserphoneData({ phoneNumber, phoneSuffix: selectedCountryCode.dialCode });
          setStep(2)
        }
      }
    } catch (error) {
      console.log(error);
      setError(error.message || "Failed to send OTP")
    } finally {
      setLoading(false)
    }
  }


  const onOtpSubmit = async () => {
    try {
      setError("");
      setLoading(true);
      if (!userphoneData) {
        throw new Error("phone or email data is missing")
      };
      const otpString = otp.join("");
      let response;

      console.log("email....", userphoneData)
      if (userphoneData?.email) {
        response = await verifyOtp(null, null, otpString, userphoneData.email)
      } else {
        response = await verifyOtp(
          userphoneData.phoneNumber,
          userphoneData.phoneSuffix,
          otpString,
          null
        );
      }

      if (response.status === 'success') {
        toast.success("OTP verify successfully")
        const user = response.data?.user;
        if (user?.username && user?.profilePicture) {
          setUser(user);
          toast.success("Welcome back to WhatsApp");
          // Without this the persisted wizard stayed on the OTP step, so after logging out the login
          // page opened on "enter OTP" with the previous person's number.
          resetLoginState();
          navigate('/');
        } else {
          setStep(3);
        }
      }
    } catch (error) {
      console.log(error)
      setError(error.message || "Failed to verify OTP")
    } finally {
      setLoading(false)
    }

  }

  const handleFileChnage = (e) => {
    const file = e.target.files[0];
    if (file) {
      setProfilePictureFile(file);
      setProfilePicture(URL.createObjectURL(file))
    }
  }

  const onProfileSubmit = async (data) => {
    try {
      setLoading(true);
      const formData = new FormData();
      formData.append("username", data.username)
      formData.append("agreed", data.agreed)
      if (profilePictureFile) {
        formData.append("media", profilePictureFile)
      } else {
        formData.append("profilePicture", selectedAvatar)
      }

      const updated = await updateProfile(formData);
      if (updated?.data) setUser(updated.data);
      toast.success("Welcome back to Whatsapp");
      resetLoginState();
      navigate('/')
    } catch (error) {
      console.log(error)
      setError(error.message || "Failed to update user profile ")
    } finally {
      setLoading(false)
    }

  }

  const handleOtpChange = (index, value) => {
    const digit = value.replace(/\D/g, "").slice(-1); // digits only
    const newOtp = [...otp];
    newOtp[index] = digit;
    setOtp(newOtp);
    setOtpValue("otp", newOtp.join(""));
    if (digit && index < 5) {
      document.getElementById(`otp-${index + 1}`)?.focus();
    }
  }

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      document.getElementById(`otp-${index - 1}`)?.focus();
    }
  }

  const handleOtpPaste = (e) => {
    const digits = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!digits) return;
    e.preventDefault();
    const newOtp = ["", "", "", "", "", ""];
    digits.split("").forEach((digit, i) => { newOtp[i] = digit; });
    setOtp(newOtp);
    setOtpValue("otp", newOtp.join(""));
    document.getElementById(`otp-${Math.min(digits.length, 5)}`)?.focus();
  }

  // Progress bar

  const ProgressBar = () => (
    <div
      className={`w-full ${theme === "dark"
        ? "bg-gray-700"
        : "bg-gray-200"
        } rounded-full h-2.5 mb-4`}
    >
      <div
        className="bg-green-500 h-2.5 rounded-full transition-all duration-500 ease-in-out"
        style={{
          width: `${(step / 3) * 100}%`,
        }}
      />
    </div>
  );

  const handleBack = () => {
    setStep(1);
    setUserphoneData(null);
    setOtp(["", "", "", "", "", ""]);
    setError("")
  }

  return (
    <div
      className={`min-h-screen ${theme === "dark"
        ? "bg-gray-900"
        : "bg-gradient-to-br from-green-400 to-blue-500"
        } flex items-center justify-center p-4 overflow-hidden`}
    >
      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className={`${theme === "dark"
          ? "bg-gray-800 text-white"
          : "bg-white"
          } p-6 rounded-lg shadow-lg w-full max-w-md`}
      >
        <motion.div
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: 0.2,
            type: "spring",
            stiffness: 100,
            damping: 20,
          }}
          className="w-24 h-24 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4"
        >
          <FaWhatsapp className="w-16 h-16 text-white" />
        </motion.div>

        <h1
          className={`text-2xl font-bold text-center mb-4 ${theme === "dark"
            ? "text-white"
            : "text-gray-800"
            }`}
        >
          Welcome to WhatsApp
        </h1>

        <ProgressBar />

        {error && (
          <p className="text-red-500 text-center mb-4">
            {error}
          </p>
        )}
        {step === 1 && (
          <form
            className="space-y-4" onSubmit={handleLoginSubmit(onLoginSubmit, onLoginInvalid)}
          >

            <p className={`text-center ${theme === "dark" ? "text-gray-300" : "text-gray-600"} mb-4`}>
              Enter your phone number to receive an otp
            </p>

            <div className="relative">
              <div className="flex">
                <div className="relative w-1/3">
                  <button
                    type="button"
                    className={`flex-shrink-0 z-10 inline-flex items-center py-2.5 px-4 text-sm font-medium text-center ${theme === 'dark' ? "text-white bg-gray-700 border-gray-600 " : "text-gray-900 bg-gray-100 border-gray-300"} border rounded-l-lg hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-gray-100`}
                    onClick={() => setShowDropDown(!showDropDown)}
                  >
                    <span>
                      {selectedCountryCode.flag} {selectedCountryCode.dialCode}
                    </span>
                    <FaChevronDown className="ml-2" />
                  </button>

                  {showDropDown && (
                    <div
                      className={`absolute z-10 w-full mt-1 ${theme === "dark"
                        ? "bg-gray-700 border-gray-600"
                        : "bg-white border-gray-300 "
                        } border rounded-md shadow-lg max-h-60 overflow-auto`}
                    >
                      <div className={`sticky top-0 ${theme === 'dark' ? "bg-gray-700" : "bg-white"} p-2`}>
                        <input
                          type="text"
                          placeholder="Search countries..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          className={`w-full px-2 py-1 border ${theme === "dark"
                            ? "bg-gray-600 border-gray-300 text-white"
                            : "bg-white border-gray-300"
                            } rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-green-500`}
                        />
                      </div>
                      {filterCountries.map((Country) => (
                        <button
                          key={Country.alpha2}
                          type="button"
                          className={`w-full text-left px-3 py-2 ${theme === 'dark' ? "hover:bg-gray-600" : "hover:bg-gray-100"} focus:outline-none focus:bg-gray-100`}
                          onClick={() => {
                            setSelectedCountry(Country)
                            setShowDropDown(false)
                          }}
                        >
                          {Country.flag} ({Country.dialCode}) {Country.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <input
                  type="text"
                  {...phoneField}
                  value={phoneNumber}
                  onChange={(e) => {
                    phoneField.onChange(e);
                    setPhoneNumber(e.target.value);
                  }}
                  placeholder="phone Number"
                  className={`w-2/3 px-4 py-2 border ${theme === "dark"
                    ? "bg-gray-700 border-gray-600 text-white"
                    : "bg-white border-gray-300"
                    } rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 ${loginErrors.phoneNumber ? "border-red-500" : ""}`}
                ></input>
              </div>
              {loginErrors.phoneNumber && (
                <p className="text-red-500 text-sm">{loginErrors.phoneNumber.message}</p>
              )}
            </div>


            {/* diverder with or */}

            <div className="flex items-center my-4">
              <div className="flex-grow h-px bg-gray-300" />
              <span className="mx-3 text-gray-500 text-sm font-medium">or</span>
              <div className="flex-grow h-px bg-gray-300" />
            </div>


            {/*  Email  input box  */}


            <div
              className={`flex items-center border rounded-md px-3 py-2 ${theme === "dark"
                ? "bg-gray-700 border-gray-600"
                : "bg-white border-gray-300"
                }`}
            >

              <FaUser className={`mr-2 text-gray-400 ${theme === 'dark' ? "text-gray-400" : "text-gray-500"}`} />
              <input
                type="email"
                {...emailField}
                value={email}
                onChange={(e) => {
                  emailField.onChange(e);
                  setEmail(e.target.value);
                }}
                placeholder="Email (optional)"
                className={`w-full bg-transparent focus:outline-none  ${theme === "dark"
                  ? "text-white"
                  : "text-black"
                  } ${loginErrors.email ? "border-red-500" : ""
                  }`}
              />

              {loginErrors.email && (
                <p className="text-red-500 text-sm">
                  {loginErrors.email.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-green-500 text-white py-2 rounded-md hover:bg-green-600 transition disabled:opacity-50 flex items-center justify-center">
              {loading ? <FaSpinner className="animate-spin" /> : "Send OTP"}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleOtpSubmit(onOtpSubmit)} className="space-y-4">
            <p className={`text-center ${theme === 'dark' ? "text-gray-300" : "text-gray-600"} mb-4`}
            >
              Please enter the 6-digit OTP sent to{" "}
              {userphoneData?.email
                ? userphoneData.email
                : `${userphoneData?.phoneSuffix ?? ""} ${userphoneData?.phoneNumber ?? ""}`}
            </p>

            <div className="flex justify-between" onPaste={handleOtpPaste}>
              {otp.map((digit, index) => (
                <input
                  key={index}
                  id={`otp-${index}`}
                  type="text"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpChange(index, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(index, e)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className={`w-12 h-12 text-center border ${theme === "dark"
                    ? "bg-gray-700 border-gray-600 text-white"
                    : "bg-white border-gray-300 text-gray-500" 
                    } rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 ${otpErrors.otp ? "border-red-500" : ""}`}
                />
              ))}
            </div>

            {otpErrors.otp && (
              <p className="text-red-500 text-sm">{otpErrors.otp.message}</p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-green-500 text-white py-2 rounded-md hover:bg-green-600 transition disabled:opacity-50 flex items-center justify-center">
              {loading ? <FaSpinner className="animate-spin" /> : "Verify OTP"}
            </button>


            <button
              type="button"
              onClick={handleBack}
              className={`w-full  mt-2 ${theme === 'dark' ? "bg-gray-700 text-gray-300" : "bg-gray-200 text-gray-700"} py-2 rounded-md hover:bg-green-300 transition flex items-center justify-center `}
            >
              <FaArrowLeft className="mr-2" />
              Wrong number ? Go back
            </button>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={handleProfileSubmit(onProfileSubmit)} className="space-y-4">

            <div className="flex flex-col items-center mb-4">
              <div className="relative w-24 h-24 mb-2">
                <img
                  src={profilePicture || selectedAvatar}
                  alt="profile"
                  className="w-full h-full rounded-full object-cover"
                />
                <label
                  htmlFor="profile-picture"
                  className="absolute bottom-0 right-0 bg-green-500 text-white p-2 rounded-full cursor-pointer hover:bg-green-600  transition duration-500"
                >
                  <FaPlus className="w-4 h-4" />
                </label>
                <input
                  type="file"
                  id="profile-picture"
                  accept="image/*"
                  onChange={handleFileChnage}
                  className="hidden"
                />
              </div>

              <p className={`text-sm ${theme === 'dark' ? "text-gray-300" : "text-gray-500"} mb-2`}>
                Choose an avatar
              </p>

              <div className="flex flex-wrap justify-center gap-2">
                {avatars.map((avatar, index) => (
                  <img
                    key={index}
                    src={avatar}
                    alt={`Avatar ${index + 1}`}
                    className={`w-12 h-12 rounded-full cursor-pointer transition duration-300 ease-in-out transform hover:scale-110 ${selectedAvatar === avatar ? "ring-2 ring-green-500" : ""
                      }`}
                    onClick={() => setSelectedAvatar(avatar)}
                  />
                ))}
              </div>
            </div>
            <div className="relative">
              <FaUser
                className={`absolute left-3 top-1/2 transform -translate-y-1/2 ${theme === "dark" ? "text-gray-400" : "text-gray-400"
                  }`}
              />

              <input
                {...profileRegister("username")}
             
                type="text"
                placeholder="username"
                className={`w-full pl-10 pr-3 py-2 border ${theme === 'dark' ? "bg-gray-700 border-gray-600 text-white" : "bg-white border-gray-300"} rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 text-lg`}
              />

              {profileErrors.username && (
                <p className="text-red-500 text-sm mt-1">
                  {profileErrors.username.message}
                </p>
              )}


            </div>

            <div className="flex items-center space-x-2">
              <input
                {...profileRegister('agreed')}
                id="terms"
                type="checkbox"
                className={`rounded ${theme === 'dark' ? "text-green-500 bg-gray-700" : "text-green-500"} focus:ring-green-500`}
              />

              <label
                htmlFor="terms"
                className={`text-sm ${theme === 'dark' ? "text-gray-300" : "text-gray-700"}`}
              >
                I agree to the {" "}
                <button type="button" className="text-red-500 hover:underline">
                  Terms and Condition
                </button>

              </label>
            </div>
            {profileErrors.agreed && (
              <p className="text-red-500 text-sm mt-1">
                {profileErrors.agreed.message}
              </p>
            )}



            <button
              type="submit"
              disabled={!watch("agreed") || loading}
              className={`w-full bg-green-500 text-white font-bold py-3 px-4 rounded-md transition duration-300 ease-in-out transform hover:scale-105 flex items-center justify-center text-lg
                ${loading ? "opacity-50 cursor-not-allowed" : ""}
                `}
            >
              {loading ? <Spinner /> : "Create Profile"}
            </button>

          </form>
        )}
      </motion.div>

    </div>

  );
};

export default Login;