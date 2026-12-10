// frontend/src/pages/Customer/CustomerDashboard.jsx
import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import CustomerSidebar from '../../components/customer/Sidebar';
import MobileBottomNav from '../../components/customer/MobileBottomNav';
import Dashboard from '../../components/customer/Dashboard';
import CreateOrder from '../../components/customer/CreateOrder';
import MyOrders from '../../components/customer/MyOrders';
import TrackParcel from '../../components/customer/TrackParcel';
import Settings from '../../components/customer/Settings';
import FAQ from '../../components/customer/FAQ';
import Header from '../../components/common/Header';
const PATH_TO_TAB = {
  '/customer':             'dashboard',
  '/customer/':            'dashboard',
  '/customer/dashboard':   'dashboard',
  '/customer/create':      'createorder',
  '/customer/createorder': 'createorder',
  '/customer/myorders':    'myorders',
  '/orders':               'myorders', 
  '/customer/track':       'trackparcel',
  '/customer/trackparcel': 'trackparcel',
  '/customer/profile':     'profile',
  '/customer/support':     'support',
};

const TAB_TO_PATH = {
  dashboard:   '/customer',
  createorder: '/customer/create',
  myorders:    '/customer/myorders',
  trackparcel: '/customer/track',
  profile:     '/customer/profile',
  support:     '/customer/support',
};

const CustomerDashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const activePage = PATH_TO_TAB[location.pathname] || 'dashboard';

  const setActivePage = (tab) => {
    navigate(TAB_TO_PATH[tab] || '/customer');
  };

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':   return <Dashboard onNavigate={setActivePage} />;
      case 'createorder': return <CreateOrder />;
      case 'myorders':    return <MyOrders />;
      case 'trackparcel': return <TrackParcel />;
      case 'profile':     return <Settings />;
      case 'support':     return <FAQ />;
      default:            return <Dashboard onNavigate={setActivePage} />;
    }
  };

return (
  <div className="min-h-screen bg-slate-50">
    <Header />
    <CustomerSidebar />
    <main className="lg:ml-64  p-4 md:p-6 lg:p-8 pb-24 lg:pb-8 min-h-screen">
      {renderPage()}
    </main>
    <MobileBottomNav />
  </div>
);
}

export default CustomerDashboard;