// frontend/src/pages/Admin/AdminDashboard.jsx
import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import AdminSidebar from '../../components/admin/Sidebar';
import MobileBottomNav from '../../components/admin/MobileBottomNav';
import Dashboard from '../../components/admin/Dashboard';
import Orders from '../../components/admin/Orders';
import Users from '../../components/admin/Users';
import Drivers from '../../components/admin/Drivers';
import Analytics from '../../components/admin/Analytics';
import Settings from '../../components/admin/Settings';
import Header from '../../components/common/Header';

// CHANGED: URL ↔ tab mapping — matches NAV_CONFIG.admin paths exactly.
// Previously the active tab was stored in useState, which meant a hard
// refresh on /admin/orders showed "Dashboard" as active, and any route
// change without re-mounting left the state stale. Now it's derived from
// the URL, so refresh / deep-link / back-button all work correctly.
const PATH_TO_TAB = {
  '/admin':               'dashboard',
  '/admin/':              'dashboard',
  '/admin/dashboard':     'dashboard',
  '/admin/orders':        'orders',
  '/admin/users':         'users',
  '/admin/drivers':       'drivers',
  '/admin/analytics':     'analytics',
  '/admin/notifications': 'notifications',
  '/admin/settings':      'settings',
};

const TAB_TO_PATH = {
  dashboard:     '/admin',
  orders:        '/admin/orders',
  users:         '/admin/users',
  drivers:       '/admin/drivers',
  analytics:     '/admin/analytics',
  notifications: '/admin/notifications',
  settings:      '/admin/settings',
};

const AdminDashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();

  // CHANGED: derive from URL, not useState.
  const activePage = PATH_TO_TAB[location.pathname] || 'dashboard';

  // CHANGED: setActivePage is now a navigation function. Components that
  // call it (e.g. Dashboard cards that link to Orders) just navigate.
  const setActivePage = (tab) => {
    navigate(TAB_TO_PATH[tab] || '/admin');
  };

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':     return <Dashboard onNavigate={setActivePage} />;
      case 'orders':        return <Orders />;
      case 'users':         return <Users />;
      case 'drivers':       return <Drivers />;
      case 'analytics':     return <Analytics />;
      case 'notifications': return <Dashboard />; // ← placeholder; replace when you have a Notifications component
      case 'settings':      return <Settings />;
      default:              return <Dashboard onNavigate={setActivePage} />;
    }
  };

return (
  <div className="min-h-screen bg-slate-50">
    <Header />
    <AdminSidebar />
    <main className="lg:ml-64  p-4 md:p-6 lg:p-8 pb-24 lg:pb-8 min-h-screen">
      {renderPage()}
    </main>
    <MobileBottomNav />
  </div>
);
}

export default AdminDashboard;