// frontend/src/components/admin/Sidebar.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Menu, X, LogOut, Shield, User as UserIcon, Settings, ChevronDown } from 'lucide-react';
import { socketService } from '../../services/socketService';
import { notificationService } from '../../services/notificationService';
import { NAV_CONFIG } from '../../config/navigation';
import { logout as logoutAction } from '../../redux/slices/authSlice';

const AdminSidebar = () => {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const userMenuRef = useRef(null);

  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  
  const { user, isAuthenticated } = useSelector((s) => s.auth);

  const navItems = NAV_CONFIG.admin;

  // Fetch unread notifications
  useEffect(() => {
    if (!isAuthenticated) return;
    
    notificationService.getUnreadCount()
      .then((res) => { if (res?.success) setUnreadCount(res.unread_count); })
      .catch(() => {});

    const handler = () => setUnreadCount((n) => n + 1);
    socketService.on('new_notification', handler);
    return () => socketService.off('new_notification');
  }, [isAuthenticated]);

  // Close dropdown on outside click
  useEffect(() => {
    const h = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  if (!isAuthenticated || !user) return null;

  const isActive = (item) =>
    location.pathname === item.path ||
    (item.path !== '/' && location.pathname.startsWith(item.path + '/'));

  const handleLogout = () => {
    try { socketService.disconnect(); } catch {}
    dispatch(logoutAction());
    navigate('/login');
  };

  const initials = user.full_name
    ? user.full_name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : 'U';

  return (
    <>
      {/* Mobile Hamburger */}
      <button
        className="lg:hidden fixed top-4 left-4 z-50 p-2 bg-white rounded-lg shadow-md border border-slate-200"
        onClick={() => setIsMobileOpen(!isMobileOpen)}
        aria-label={isMobileOpen ? 'Close menu' : 'Open menu'}
      >
        {isMobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
      </button>

      {/* Sidebar */}
      <aside
        className={`
          fixed top-0 left-0 h-screen bg-white border-r border-slate-200 z-40
          transition-transform duration-300 ease-in-out
          flex flex-col w-64 lg:translate-x-0
          ${isMobileOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        {/* Brand Header */}
        <div className="flex items-center gap-3 px-6 py-6 border-b border-slate-200 flex-shrink-0">
          <div className="h-8 w-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-sm">
            D
          </div>
          <span className="font-bold text-xl text-slate-900">Deliveroo</span>
        </div>

        {/* Scrollable Nav Area */}
        <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            const isNotifications = item.id === 'notifications';

            return (
              <button
                key={item.id}
                onClick={() => {
                  navigate(item.path);
                  setIsMobileOpen(false);
                }}
                className={`
                  w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm transition-colors relative
                  ${active
                    ? 'bg-blue-50 text-blue-600 font-medium'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}
                `}
              >
                <Icon className="h-5 w-5 flex-shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>

                {/* Unread Badge */}
                {isNotifications && unreadCount > 0 && (
                  <span className="bg-red-500 text-white text-[10px] font-bold rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

                {/* User Card + Logout (Always visible at bottom) */}
        <div className="border-t border-slate-200 p-4 flex-shrink-0 bg-white">
          
          {/* User Info (Just displays name and role, no click action) */}
          <div className="flex items-center gap-3 px-2 mb-4">
            <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-semibold text-sm flex-shrink-0">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-slate-900 truncate">{user.full_name}</div>
              <div className="text-xs text-slate-500 truncate">
                {user.role === 'admin' ? 'Administrator' : user.role === 'driver' ? 'Rider' : 'Customer'}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-1">
            
            
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors font-medium"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 bg-black/50 z-30" onClick={() => setIsMobileOpen(false)} />
      )}
    </>
  );
};

export default AdminSidebar;