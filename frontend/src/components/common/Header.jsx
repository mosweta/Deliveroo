// frontend/src/components/layout/Header.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigate, Link } from 'react-router-dom';
import { Bell, LogOut, User as UserIcon, Settings, Menu, X } from 'lucide-react';
import { logout as logoutAction } from '../../redux/slices/authSlice';
import { socketService } from '../../services/socketService';
import { notificationService } from '../../services/notificationService';

export default function Header() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { user, isAuthenticated } = useSelector((s) => s.auth);

  const [unread, setUnread] = useState(0);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const menuRef = useRef(null);

  // Fetch unread notification count + listen for new ones
  useEffect(() => {
    if (!isAuthenticated) return;
    notificationService.getUnreadCount()
      .then((r) => { if (r?.success) setUnread(r.unread_count); })
      .catch(() => {});
    const handler = () => setUnread((n) => n + 1);
    socketService.on('new_notification', handler);
    return () => socketService.off('new_notification');
  }, [isAuthenticated]);

  // Close dropdown on outside click
  useEffect(() => {
    const h = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const handleLogout = () => {
    try { socketService.disconnect(); } catch {}
    dispatch(logoutAction());
    navigate('/login');
  };

  if (!isAuthenticated || !user) return null;

  const initials = user.full_name
    ? user.full_name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : 'U';

  // Where to send the user from the notifications bell
  const notificationsPath =
    user.role === 'admin' ? '/admin/notifications'
    : user.role === 'driver' ? '/rider/notifications'
    : '/customer/notifications';

  const profilePath = user.role === 'admin' ? '/admin/profile' : '/customer/profile';
  const settingsPath = user.role === 'admin' ? '/admin/settings' : '/customer/settings';

  return (
    <header className="sticky top-0 right-0 left-0 lg:left-64 h-16 z-30 bg-white border-b border-slate-200 flex-shrink-0">
      <div className="flex items-center justify-between h-full px-4 lg:px-6">
        {/* Left side: brand on mobile (desktop has the sidebar brand) */}
        <div className="flex items-center gap-3 lg:hidden pl-12">
          <span className="font-bold text-slate-900">Deliveroo</span>
        </div>

        {/* Spacer on desktop */}
        <div className="hidden lg:block" />

        {/* Right side: notifications + user menu */}
        <div className="flex items-center gap-2">
          {/* Notification bell */}
          <button
            onClick={() => navigate(notificationsPath)}
            className="relative p-2 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Notifications"
          >
            <Bell className="h-5 w-5 text-slate-600" />
            {unread > 0 && (
              <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>

          {/* User menu */}
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setShowUserMenu((v) => !v)}
              className="flex items-center gap-2 p-1 rounded-lg hover:bg-slate-100 transition-colors"
              aria-label="User menu"
            >
              <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-semibold text-xs">
                {initials}
              </div>
              <span className="hidden md:inline text-sm font-medium text-slate-900">
                {user.full_name?.split(' ')[0] || 'User'}
              </span>
            </button>

            {showUserMenu && (
              <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden z-50">
                {/* User info */}
                <div className="px-4 py-3 border-b border-slate-100">
                  <p className="text-sm font-medium text-slate-900 truncate">{user.full_name}</p>
                  <p className="text-xs text-slate-500 truncate">{user.email}</p>
                </div>

                {/* Actions */}
                <button
                  onClick={() => { navigate(profilePath); setShowUserMenu(false); }}
                  className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <UserIcon className="h-4 w-4 text-slate-400" />
                  Profile
                </button>
                <button
                  onClick={() => { navigate(settingsPath); setShowUserMenu(false); }}
                  className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <Settings className="h-4 w-4 text-slate-400" />
                  Settings
                </button>

                <div className="border-t border-slate-100" />

                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4" />
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}