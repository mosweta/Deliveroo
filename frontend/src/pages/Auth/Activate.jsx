// frontend/src/pages/Auth/Activate.jsx
import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { Loader2, CheckCircle, XCircle } from 'lucide-react';
import api from '../../services/api';

const Activate = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    if (!token) { setStatus('error'); return; }

    api.post('/auth/activate', { token })
      .then(() => {
        setStatus('success');
        setTimeout(() => navigate('/login'), 3000);
      })
      .catch(() => setStatus('error'));
  }, [token, navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="max-w-md w-full bg-white p-8 rounded-xl shadow-sm border border-slate-200 text-center">
        {status === 'loading' && (
          <>
            <Loader2 className="h-10 w-10 text-blue-600 animate-spin mx-auto mb-4" />
            <h2 className="text-xl font-bold text-slate-900">Activating your account...</h2>
          </>
        )}
        {status === 'success' && (
          <>
            <CheckCircle className="h-12 w-12 text-green-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-slate-900 mb-2">Account Activated!</h2>
            <p className="text-slate-600 mb-4">Redirecting to login...</p>
            <Link to="/login" className="text-blue-600 font-medium hover:underline">Go now</Link>
          </>
        )}
        {status === 'error' && (
          <>
            <XCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-slate-900 mb-2">Activation Failed</h2>
            <p className="text-slate-600 mb-4">
              The activation link is invalid or has expired. Please register again 
              or request a new activation email.
            </p>
            <Link to="/login" className="text-blue-600 font-medium hover:underline">
              Back to login
            </Link>
          </>
        )}
      </div>
    </div>
  );
};

export default Activate;