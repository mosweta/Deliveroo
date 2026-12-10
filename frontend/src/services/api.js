// frontend/src/services/api.js
import axios from "axios";

// CHANGED: added a fallback. The original had `const API_URL = import.meta.env.VITE_API_URL;`
// with no default — if the env var isn't set (e.g. a fresh clone, or Vercel
// missing the var), `API_URL` is `undefined`, and every request goes to
// "undefined/parcels" which fails confusingly. The fallback makes local dev
// work out of the box.
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const api = axios.create({
  baseURL: API_URL,
  headers: { "Content-Type": "application/json" },
});

// CHANGED: request interceptor. Same behavior as before, but the
// misindented/possibly-unbalanced braces are fixed. This function attaches
// the access token to every request made through this instance.
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// CHANGED: response interceptor. The original just cleared storage and
// did a full page reload on any 401. That's wrong for two reasons:
//
// 1. It kills the page on *every* 401, including the 401 returned by
//    /auth/refresh when the refresh token itself is expired — which
//    would cause a redirect loop.
//
// 2. It logs the user out instead of trying to refresh. With the new
//    /auth/refresh endpoint, the interceptor can get a fresh access
//    token and retry the original request — so the user never sees
//    a login screen just because their access token expired mid-session.
//
// The new logic:
//   - On 401, if we haven't already retried this request AND we have a
//     refresh token, try POST /auth/refresh once.
//   - If refresh succeeds, update localStorage.token, retry the original
//     request, and return its response as if nothing happened.
//   - If refresh fails (or there's no refresh token), clear storage and
//     redirect to /login — but only if we're not already on /login.
//   - A concurrent 401 while a refresh is in flight falls through to
//     the rejection path. (A proper queue would replay it after the
//     refresh completes; this simpler version means one of two parallel
//     requests may fail. Acceptable for now — see the note below.)
let isRefreshing = false;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const hasRefreshToken = !!localStorage.getItem("refresh_token");
    const isAuthEndpoint =
      original?.url?.includes("/auth/refresh") ||
      original?.url?.includes("/auth/login");

    // CHANGED: skip refresh for the auth endpoints themselves — retrying
    // /auth/login with a refresh token makes no sense, and retrying
    // /auth/refresh on a 401 would loop forever.
    if (
      error.response?.status === 401 &&
      !original?._retry &&
      hasRefreshToken &&
      !isAuthEndpoint
    ) {
      original._retry = true;

      if (!isRefreshing) {
        isRefreshing = true;
        try {
          // Use raw axios here, NOT `api`, so this request bypasses the
          // request interceptor. Otherwise the expired access token would
          // be attached and would win over the refresh token we set below.
          const refreshToken = localStorage.getItem("refresh_token");
          const res = await axios.post(
            `${API_URL}/auth/refresh`,
            {},
            { headers: { Authorization: `Bearer ${refreshToken}` } }
          );

          // CHANGED: also update Redux so state.auth.token doesn't go stale.
          // We dispatch a custom DOM event rather than importing the store
          // (which would create a circular import: store → slices → services → store).
          // The authSlice reducer listens for this event via a store
          // subscription (see the companion note below).
          localStorage.setItem("token", res.data.access_token);
          window.dispatchEvent(
            new CustomEvent("auth:token-refreshed", {
              detail: { access_token: res.data.access_token },
            })
          );

          original.headers.Authorization = `Bearer ${res.data.access_token}`;
          return api(original);
        } catch {
          // Refresh failed — the refresh token is expired or revoked.
          // The session is genuinely over. Clear storage and redirect,
          // but preserve `theme` (dark mode preference) so the login
          // page still looks the way the user expects.
          localStorage.removeItem("token");
          localStorage.removeItem("refresh_token");
          localStorage.removeItem("user");
          if (!window.location.pathname.includes("/login")) {
            window.location.href = "/login";
          }
        } finally {
          isRefreshing = false;
        }
      }
    }

    // Anything we didn't handle (non-401, already retried, no refresh
    // token, or auth endpoint) falls through to the original rejection.
    // Must return this — an interceptor that swallows the error would
    // make the request hang forever.
    return Promise.reject(error);
  }
);

export default api;