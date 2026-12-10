// frontend/src/components/common/Navbar.jsx
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux'; // CHANGED
import {
  Truck, Menu, X, Bell, User, LogOut, Home, Info, Phone,
  Settings, LayoutDashboard, Package, MapPin, BarChart3, Users, ChevronDown, Shield,
} from 'lucide-react';
import { socketService } from '../../services/socketService';
import NotificationBell from './NotificationBell';
import { logout as logoutAction } from '../../redux/slices/authSlice'; // CHANGED

const Navbar = () => {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  const userMenuRef = useRef(null);
  const mobileMenuRef = useRef(null);
  const socketConnectedRef = useRef(false);

  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();

  // CHANGED: Redux is the single source of truth. When the user logs in,
  // state.auth.user updates, and this component re-renders with the user.
  // No localStorage reads, no authCheckedRef caching — both were the
  // root cause of "shows login/signup even when logged in until refresh."
  const { user, isAuthenticated } = useSelector((s) => s.auth);

  // ----------------------------------------------------------------
  // Nav items (used inside the user dropdown + mobile menu only)
  // ----------------------------------------------------------------
  const getNavItems = useCallback(() => {
    if (!user) return [];
    switch (user.role) {
      case 'admin':
        return [
          { label: 'Dashboard', path: '/admin', icon: LayoutDashboard },
          { label: 'Orders', path: '/admin/orders', icon: Package },
          { label: 'Users', path: '/admin/users', icon: Users },
          { label: 'Drivers', path: '/admin/drivers', icon: Truck },
          { label: 'Analytics', path: '/admin/analytics', icon: BarChart3 },
          { label: 'Notifications', path: '/admin/notifications', icon: Bell },
          { label: 'Settings', path: '/admin/settings', icon: Settings },
        ];
      case 'driver':
        return [
          { label: 'Dashboard', path: '/rider', icon: LayoutDashboard },
          { label: 'Notifications', path: '/rider/notifications', icon: Bell },
          { label: 'Profile', path: '/rider/profile', icon: User },
          { label: 'Settings', path: '/rider/settings', icon: Settings },
        ];
      default:
        return [
          { label: 'Dashboard', path: '/customer', icon: LayoutDashboard },
          { label: 'Create Order', path: '/customer/createorder', icon: Package },
          { label: 'My Orders', path: '/customer/myorders', icon: Package },
          { label: 'Track Parcel', path: '/customer/trackparcel', icon: MapPin },
          { label: 'Notifications', path: '/customer/notifications', icon: Bell },
          { label: 'Profile', path: '/customer/profile', icon: User },
          { label: 'Support', path: '/customer/support', icon: Info },
        ];
    }
  }, [user]);

  // ----------------------------------------------------------------
  // Scroll shadow
  // ----------------------------------------------------------------
  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 10);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // ----------------------------------------------------------------
  // Socket — connect after login, disconnect on logout.
  // ----------------------------------------------------------------
  useEffect(() => {
    if (!isAuthenticated || !user) {
      if (socketConnectedRef.current) {
        socketService.disconnect();
        socketConnectedRef.current = false;
      }
      return;
    }

    const timer = setTimeout(() => {
      if (!socketConnectedRef.current) {
        socketService.connect();
        socketConnectedRef.current = true;
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [isAuthenticated, user]);

  // ----------------------------------------------------------------
  // Click-outside handlers
  // ----------------------------------------------------------------
  useEffect(() => {
    const handler = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (isMobileOpen && mobileMenuRef.current && !mobileMenuRef.current.contains(e.target)) {
        setIsMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [isMobileOpen]);

  // ----------------------------------------------------------------
  // Actions
  // ----------------------------------------------------------------
  const handleLogout = useCallback(() => {
    try { socketService.disconnect(); socketConnectedRef.current = false; } catch {}
    // CHANGED: dispatch the Redux logout action instead of manually
    // clearing localStorage and setting local state. The reducer handles
    // both the state and the localStorage cleanup.
    dispatch(logoutAction());
    setShowUserMenu(false);
    setIsMobileOpen(false);
    navigate('/');
  }, [dispatch, navigate]);

  const handleNavigation = useCallback((path) => {
    navigate(path);
    setIsMobileOpen(false);
    setShowUserMenu(false);
  }, [navigate]);

  // ----------------------------------------------------------------
  // Display helpers
  // ----------------------------------------------------------------
  const initials = user?.full_name
    ? user.full_name.split(' ').filter(Boolean).map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : user?.email?.[0]?.toUpperCase() || 'U';

  const displayName = user?.full_name || user?.email?.split('@')[0] || 'User';

  const roleLabel = {
    admin: 'Administrator',
    driver: 'Rider',
    customer: 'Customer',
  }[user?.role] || 'User';

  const publicNavItems = [
    { label: 'Home', path: '/', icon: Home },
    { label: 'About', path: '/about', icon: Info },
    { label: 'Contact', path: '/contact', icon: Phone },
  ];

  // ----------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------
  return (
    <nav
      className={`
        bg-white/80 backdrop-blur-md border-b border-slate-200/50 sticky top-0 z-50
        transition-shadow duration-300
        ${isScrolled ? 'shadow-md' : ''}
      `}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 flex-shrink-0 hover:opacity-80 transition-opacity">
            <Truck className="h-8 w-8 text-blue-600" />
            <span className="font-bold text-xl text-blue-600 hidden sm:inline">Deliveroo</span>
          </Link>

          {/* Right side */}
          <div className="flex items-center gap-4">
            {!isAuthenticated ? (
              // ---------- Public ----------
              <div className="hidden md:flex items-center gap-8">
                {publicNavItems.map((item) => (
                  <Link
                    key={item.label}
                    to={item.path}
                    className={`text-slate-600 hover:text-blue-600 font-medium transition-colors ${
                      location.pathname === item.path ? 'text-blue-600' : ''
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
                <div className="flex items-center gap-3 ml-4">
                  <Link to="/login" className="px-4 py-2 text-blue-600 font-medium hover:bg-blue-50 rounded-lg transition-colors">
                    Login
                  </Link>
                  <Link to="/register" className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors shadow-sm shadow-blue-200">
                    Sign Up
                  </Link>
                </div>
              </div>
            ) : (
              // ---------- Logged in: bell + identity + dropdown ----------
              <div className="flex items-center gap-3">
                {user && <NotificationBell userId={user.id} />}

                <div className="relative" ref={userMenuRef}>
                  <button
                    onClick={() => setShowUserMenu(!showUserMenu)}
                    className="flex items-center gap-2 hover:bg-slate-50 rounded-lg px-2 py-1.5 transition-colors"
                    aria-label="User menu"
                  >
                    <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-semibold text-sm ring-2 ring-blue-100">
                      {initials}
                    </div>
                    <span className="text-sm font-medium text-slate-900 hidden md:block">
                      {displayName}
                    </span>
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${showUserMenu ? 'rotate-180' : ''}`} />
                  </button>

                  {showUserMenu && (
                    <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50">
                      <div className="px-4 py-3 border-b border-slate-200 bg-gradient-to-r from-blue-50 to-white">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-semibold text-sm">
                            {initials}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-slate-900 truncate">{displayName}</p>
                            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                            <span className="inline-flex items-center gap-1 text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded-full mt-0.5">
                              <Shield className="h-2.5 w-2.5" />
                              {roleLabel}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="py-1">
                        {getNavItems().map((item) => (
                          <button
                            key={item.label}
                            onClick={() => handleNavigation(item.path)}
                            className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                          >
                            <item.icon className="h-4 w-4 text-slate-400" />
                            {item.label}
                          </button>
                        ))}
                      </div>

                      <div className="border-t border-slate-200" />

                      <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-3 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <LogOut className="h-4 w-4" />
                        Logout
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile menu — kept identical to your version, just driven by Redux */}
      {isMobileOpen && (
        <div ref={mobileMenuRef} className="md:hidden bg-white/95 backdrop-blur-sm border-t border-slate-200 max-h-[calc(100vh-64px)] overflow-y-auto">
          <div className="px-4 py-3 space-y-2">
            {!isAuthenticated ? (
              <>
                {publicNavItems.map((item) => (
                  <Link
                    key={item.label}
                    to={item.path}
                    className="block px-3 py-2 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    onClick={() => setIsMobileOpen(false)}
                  >
                    <span className="flex items-center gap-3">
                      <item.icon className="h-5 w-5" />
                      {item.label}
                    </span>
                  </Link>
                ))}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <Link to="/login" className="block w-full px-4 py-2 text-center text-blue-600 font-medium border border-blue-600 rounded-lg hover:bg-blue-50 transition-colors" onClick={() => setIsMobileOpen(false)}>
                    Login
                  </Link>
                  <Link to="/register" className="block w-full px-4 py-2 text-center bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors" onClick={() => setIsMobileOpen(false)}>
                    Sign Up
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3 px-3 py-3 bg-blue-50 rounded-lg">
                  <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-semibold text-sm">
                    {initials}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-slate-900 truncate">{displayName}</p>
                    <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                    <span className="text-[10px] text-blue-600 bg-blue-100 px-1.5 py-0.5 rounded-full">{roleLabel}</span>
                  </div>
                </div>

                {getNavItems().map((item) => (
                  <Link
                    key={item.label}
                    to={item.path}
                    className={`block px-3 py-2 hover:bg-slate-50 rounded-lg transition-colors ${
                      location.pathname === item.path ? 'bg-blue-50 text-blue-600' : 'text-slate-600'
                    }`}
                    onClick={() => setIsMobileOpen(false)}
                  >
                    <span className="flex items-center gap-3">
                      <item.icon className="h-5 w-5" />
                      {item.label}
                    </span>
                  </Link>
                ))}

                <div className="border-t border-slate-200 my-2" />

                <button onClick={handleLogout} className="w-full px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-3">
                  <LogOut className="h-5 w-5" />
                  Logout
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Mobile menu toggle button — this was missing in the original;
          the original had isMobileOpen state but NO button to open it.
          Without this, the mobile menu is unreachable on small screens. */}
      <button
        className="md:hidden fixed bottom-4 right-4 z-50 p-3 bg-blue-600 text-white rounded-full shadow-lg"
        onClick={() => setIsMobileOpen(!isMobileOpen)}
        aria-label="Toggle menu"
      >
        {isMobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>
    </nav>
  );
};

export default Navbar;