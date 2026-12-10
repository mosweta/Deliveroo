// frontend/src/App.jsx
import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { fetchCurrentUser } from './redux/slices/authSlice';

// Public Pages
import LandingPage from './pages/LandingPage';
import Login from './pages/Auth/Login';
import Register from './pages/Auth/Register';
import ForgotPassword from './pages/Auth/ForgotPassword';
import ResetPassword from './pages/Auth/ResetPassword'; // CHANGED: Added import
import About from './pages/About';
import Contact from './pages/Contact';
import NotFound from './pages/PageNotFound';
import Activate from './pages/Auth/Activate';

// Layouts
import MainLayout from './layouts/MainLayout';
import NavbarLayout from './layouts/NavbarLayout';

// Protected Pages
import AdminDashboard from './pages/Admin/AdminDashboard';
import CustomerDashboard from './pages/Customer/CustomerDashboard';
import RiderDashboard from './components/rider/RiderDashboard';
import ProtectedRoute from './routes/ProtectedRoute';

function App() {
  const dispatch = useDispatch();
  const { token } = useSelector((state) => state.auth);

  // CHANGED: Bootstrap user data on refresh if a token exists.
  // This ensures the Sidebar and ProtectedRoute have the latest user role
  // immediately, fixing the "inconsistent sidebar" bug.
  useEffect(() => {
    if (token) {
      dispatch(fetchCurrentUser());
    }
  }, [dispatch, token]);

  return (
    <Router>
      <Routes>
        {/* Public Routes with Main Layout (Header + Footer) */}
        <Route element={<MainLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
        </Route>

        {/* Auth Routes (No Navbar, centered standalone pages) */}
        {/* CHANGED: Moved out of NavbarLayout so the public navbar doesn't clutter the login forms */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path ="/activate" element={<Activate/>}/>
        
        {/* CHANGED: Fixed path from /forgotpassword to /forgot-password to match backend/links */}
        <Route path="/forgot-password" element={<ForgotPassword />} />
        {/* CHANGED: Added the new reset password route */}
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* Protected Dashboard Routes */}
        <Route
          path="/admin/*"
          element={
            <ProtectedRoute requiredRole="admin">
              <AdminDashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/customer/*"
          element={
            <ProtectedRoute requiredRole="customer">
              <CustomerDashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/rider/*"
          element={
            <ProtectedRoute requiredRole="driver">
              <RiderDashboard />
            </ProtectedRoute>
          }
        />

        {/* Catch-all route for 404s */}
        {/* CHANGED: Moved this to the very bottom of the router so it doesn't swallow auth routes */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Router>
  );
}

export default App;