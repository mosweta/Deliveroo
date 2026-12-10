// frontend/src/services/authService.js
import api from './api';

// CHANGED: Removed the old authService object (login, logout, isAuthenticated, etc.)
// These methods bypassed Redux and caused the "inconsistent sidebar/navbar" bugs.
// We now use Redux Thunks (authSlice.js) for state, and these functions only for raw API calls.

export const requestPasswordReset = async (email) => {
  const res = await api.post('/auth/forgot-password', { email });
  return res.data;
};

export const resetPassword = async (token, newPassword) => {
  const res = await api.post('/auth/reset-password', { token, password: newPassword });
  return res.data;
};

// Redux thunk wrappers (used by authSlice.js)
export const loginRequest = (email, password) =>
  api.post("/auth/login", { email, password }).then((res) => res.data);

export const registerRequest = (firstName, lastName, email, phoneNumber, password) =>
  api
    .post("/auth/register", { 
      first_name: firstName,
      last_name: lastName,
      email: email.toLowerCase(),
      phone_number: phoneNumber,
      password,
      confirm_password: password
    })
    .then((res) => res.data);

export const fetchCurrentUserRequest = () =>
  api.get("/auth/me").then((res) => res.data);

export const logoutRequest = () =>
  api.post("/auth/logout").then((res) => res.data);