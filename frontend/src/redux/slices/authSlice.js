// frontend/src/redux/slices/authSlice.js
import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import {
  loginRequest,
  registerRequest,
  fetchCurrentUserRequest,
  logoutRequest,
} from "../../services/authService";
// CHANGED: import the api client so verifyMfa can use it
import api from "../../services/api";

export const loginUser = createAsyncThunk(
  "auth/login",
  async ({ email, password }, { rejectWithValue }) => {
    try {
      const data = await loginRequest(email, password);
      return data;
    } catch (err) {
      return rejectWithValue(
        err.response?.data?.error ||
        err.response?.data?.message ||
        "Invalid email or password"
      );
    }
  }
);

export const verifyMfa = createAsyncThunk(
  "auth/verifyMfa",
  async ({ otp, mfaToken }, { rejectWithValue }) => {
    // CHANGED: fail loudly if mfaToken is missing, instead of sending "Bearer null"
    if (!mfaToken) {
      return rejectWithValue(
        "Session expired. Please log in again to receive a new code."
      );
    }
    try {
      const res = await api.post(
        "/auth/mfa/verify",
        { otp: String(otp).trim() },
        { headers: { Authorization: `Bearer ${mfaToken}` } }
      );
      return res.data;
    } catch (err) {
      return rejectWithValue(
        err.response?.data?.error || "Invalid OTP"
      );
    }
  }
);

export const registerUser = createAsyncThunk(
  "auth/register",
  async ({ firstName, lastName, email, phoneNumber, password, role, driverFields }, { rejectWithValue }) => {
    try {
      // CHANGED: pass role and driver fields to the API if provided
      return await registerRequest(
        firstName, lastName, email, phoneNumber, password, role, driverFields
      );
    } catch (err) {
      return rejectWithValue(err.response?.data?.error || "Registration failed");
    }
  }
);

export const fetchCurrentUser = createAsyncThunk(
  "auth/fetchCurrentUser",
  async (_, { rejectWithValue }) => {
    try {
      const data = await fetchCurrentUserRequest();
      return data.user;
    } catch (err) {
      return rejectWithValue(err.response?.data?.error || "Not authenticated");
    }
  }
);

export const logoutUser = createAsyncThunk("auth/logout", async () => {
  try {
    await logoutRequest();
  } catch {
    // Best effort
  }
});


const storedUser = localStorage.getItem("user");
const storedToken = localStorage.getItem("token");

const initialState = {
  user: storedUser ? JSON.parse(storedUser) : null,
  token: storedToken || null,
  isAuthenticated: !!storedToken,
  loading: false,
  error: null,
  // CHANGED: declare these in initialState so the state shape is stable
  mfaPending: false,
  mfaToken: null,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    clearAuthError: (state) => {
      state.error = null;
    },
    logout: (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.error = null;
      state.mfaPending = false;
      state.mfaToken = null;
      localStorage.removeItem("token");
      localStorage.removeItem("refresh_token");
      localStorage.removeItem("user");
    }
  },
  extraReducers: (builder) => {
    builder
      // Login
      .addCase(loginUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        const { access_token, refresh_token, user, mfa_required, mfa_token } = action.payload;
        
        state.loading = false;
        
        if (mfa_required) {
          // Don't log them in yet — store the temp token so the login page can call /mfa/verify
          state.mfaPending = true;
          state.mfaToken = mfa_token;
          return;
        }
        
        state.isAuthenticated = true;
        state.user = user;
        state.token = access_token;
        state.mfaPending = false;
        state.mfaToken = null;
        localStorage.setItem("token", access_token);
        localStorage.setItem("refresh_token", refresh_token);
        localStorage.setItem("user", JSON.stringify(user));
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
        state.isAuthenticated = false;
        state.user = null;
        state.token = null;
        state.mfaPending = false;
        state.mfaToken = null;
        localStorage.removeItem("token");
        localStorage.removeItem("refresh_token");
        localStorage.removeItem("user");
      })
      // Verify MFA
      .addCase(verifyMfa.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(verifyMfa.fulfilled, (state, action) => {
        const { access_token, refresh_token, user } = action.payload;
        state.isAuthenticated = true;
        state.user = user;
        state.token = access_token;
        state.mfaPending = false;
        state.mfaToken = null;
        state.loading = false;
        state.error = null;
        localStorage.setItem("token", access_token);
        localStorage.setItem("refresh_token", refresh_token);
        localStorage.setItem("user", JSON.stringify(user));
      })
      .addCase(verifyMfa.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
        // Note: don't clear mfaPending here — let the user retry with the same token
      })
      // Register
      .addCase(registerUser.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(registerUser.fulfilled, (state) => {
        state.loading = false;
        state.error = null;
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      // Fetch Current User
      .addCase(fetchCurrentUser.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchCurrentUser.fulfilled, (state, action) => {
        state.loading = false;
        state.user = action.payload;
        localStorage.setItem("user", JSON.stringify(action.payload));
      })
      .addCase(fetchCurrentUser.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
        state.isAuthenticated = false;
        state.user = null;
        state.token = null;
        localStorage.removeItem("token");
        localStorage.removeItem("refresh_token");
        localStorage.removeItem("user");
      })
      // Logout
      .addCase(logoutUser.fulfilled, (state) => {
        state.user = null;
        state.token = null;
        state.isAuthenticated = false;
        state.error = null;
        state.mfaPending = false;
        state.mfaToken = null;
        localStorage.removeItem("token");
        localStorage.removeItem("refresh_token");
        localStorage.removeItem("user");
      });
  },
});

export const { clearAuthError, logout } = authSlice.actions;
export default authSlice.reducer;