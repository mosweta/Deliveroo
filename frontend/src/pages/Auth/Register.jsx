// frontend/src/pages/Auth/Register.jsx
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Truck, Mail, Lock, User, Phone, Eye, EyeOff,
  AlertCircle, Check, X, MailCheck,
} from 'lucide-react';
import api from '../../services/api';

const Register = () => {
  const [role, setRole] = useState('customer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [success, setSuccess] = useState(false);

  const [formData, setFormData] = useState({
    firstName: '', lastName: '', email: '', phoneNumber: '',
    password: '', confirmPassword: '',
    vehicle_type: 'motorcycle', vehicle_model: '',
    plate: '', license_number: '', license_expiry: '', insurance_expiry: '',
  });

  const [passwordChecks, setPasswordChecks] = useState({
    length: false, uppercase: false, lowercase: false, number: false, symbol: false,
  });

  const isPasswordStrong = Object.values(passwordChecks).every(Boolean);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setError(null);

    if (name === 'password') {
      setPasswordChecks({
        length: value.length >= 8,
        uppercase: /[A-Z]/.test(value),
        lowercase: /[a-z]/.test(value),
        number: /[0-9]/.test(value),
        symbol: /[^A-Za-z0-9]/.test(value),
      });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (formData.password !== formData.confirmPassword) {
      setError("Passwords don't match"); return;
    }
    if (!isPasswordStrong) {
      setError('Password doesn\'t meet all requirements'); return;
    }

    if (role === 'driver') {
      if (!formData.plate || !formData.license_number) {
        setError('Plate and license numbers are required for drivers'); return;
      }
      if (!formData.license_expiry || !formData.insurance_expiry) {
        setError('License and insurance expiry dates are required'); return;
      }
    }

    setLoading(true);
    try {
      const payload = {
        first_name: formData.firstName.trim(),
        last_name: formData.lastName.trim(),
        email: formData.email.trim().toLowerCase(),
        phone_number: formData.phoneNumber.trim(),
        password: formData.password,
        confirm_password: formData.confirmPassword,
        role,
        ...(role === 'driver' ? {
          vehicle_type: formData.vehicle_type,
          vehicle_model: formData.vehicle_model.trim() || null,
          plate: formData.plate.trim().toUpperCase(),
          license_number: formData.license_number.trim(),
          license_expiry: formData.license_expiry,
          insurance_expiry: formData.insurance_expiry,
        } : {}),
      };

      await api.post('/auth/register', payload);
      setSuccess(true);
    } catch (err) {
  const data = err.response?.data;
  setError(
    (typeof data?.error === 'string' ? data.error : null) ||
    data?.message ||
    'Registration failed'
  );
} finally {
      setLoading(false);
    }
  };

  // ---------- Success screen ----------
  if (success) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-8 text-center">
          <div className="h-16 w-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <MailCheck className="h-8 w-8 text-green-600" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Check your email</h1>
          <p className="text-slate-600 text-sm mb-6">
            We sent an activation link to <b>{formData.email}</b>. 
            Click the link to activate your account, then log in.
          </p>
          <Link
            to="/login"
            className="inline-block w-full bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-lg font-medium transition-colors"
          >
            Go to Login
          </Link>
        </div>
      </div>
    );
  }

  // ---------- Registration form ----------
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50 flex items-center justify-center p-4 py-8">
      <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-8">
        <div className="text-center mb-6">
          <div className="flex justify-center mb-3 flex-col items-center">
            <Truck className="h-12 w-12 text-blue-600" />
            <p className="text-xl font-bold text-blue-600">Deliveroo</p>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Create an account</h1>
        </div>

        {/* Role selector */}
        <div className="grid grid-cols-2 gap-3 mb-6">
          <button
            type="button"
            onClick={() => setRole('customer')}
            className={`p-3 rounded-lg border-2 transition-all text-left ${
              role === 'customer'
                ? 'border-blue-500 bg-blue-50'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="font-medium text-sm text-slate-900">I want to send</div>
            <div className="text-xs text-slate-500 mt-0.5">Customer</div>
          </button>
          <button
            type="button"
            onClick={() => setRole('driver')}
            className={`p-3 rounded-lg border-2 transition-all text-left ${
              role === 'driver'
                ? 'border-blue-500 bg-blue-50'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="font-medium text-sm text-slate-900">I want to deliver</div>
            <div className="text-xs text-slate-500 mt-0.5">Rider</div>
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-100 rounded-lg flex items-start gap-2">
            <AlertCircle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Name */}
          <div className="grid grid-cols-2 gap-3">
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                name="firstName"
                placeholder="First name"
                value={formData.firstName}
                onChange={handleChange}
                required
                disabled={loading}
                className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <input
              name="lastName"
              placeholder="Last name"
              value={formData.lastName}
              onChange={handleChange}
              required
              disabled={loading}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* Email */}
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              name="email"
              type="email"
              placeholder="Email address"
              value={formData.email}
              onChange={handleChange}
              required
              disabled={loading}
              className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* Phone */}
          <div className="relative">
            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              name="phoneNumber"
              type="tel"
              placeholder="Phone (e.g. +254712345678)"
              value={formData.phoneNumber}
              onChange={handleChange}
              required
              disabled={loading}
              className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* Password */}
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              name="password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Password"
              value={formData.password}
              onChange={handleChange}
              required
              disabled={loading}
              className="w-full pl-9 pr-10 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              disabled={loading}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {/* Password strength indicator */}
          {formData.password.length > 0 && (
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
              <p className="text-xs font-medium text-slate-700 mb-2">Password strength:</p>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {[
                  ['length', 'At least 8 characters'],
                  ['uppercase', 'Uppercase letter'],
                  ['lowercase', 'Lowercase letter'],
                  ['number', 'Number'],
                  ['symbol', 'Special symbol (!@#$...)'],
                ].map(([key, label]) => (
                  <div
                    key={key}
                    className={`flex items-center gap-1.5 ${
                      passwordChecks[key] ? 'text-green-600' : 'text-slate-500'
                    }`}
                  >
                    {passwordChecks[key]
                      ? <Check className="h-3.5 w-3.5" />
                      : <X className="h-3.5 w-3.5" />}
                    {label}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Confirm */}
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              name="confirmPassword"
              type={showPassword ? 'text' : 'password'}
              placeholder="Confirm password"
              value={formData.confirmPassword}
              onChange={handleChange}
              required
              disabled={loading}
              className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* Driver-only fields */}
          {role === 'driver' && (
            <div className="border-t border-slate-200 pt-4 mt-4 space-y-3">
              <p className="text-sm font-medium text-slate-700">Vehicle &amp; Compliance</p>

              <select
                name="vehicle_type"
                value={formData.vehicle_type}
                onChange={handleChange}
                disabled={loading}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
              >
                <option value="motorcycle">Motorcycle</option>
                <option value="bicycle">Bicycle</option>
                <option value="car">Car</option>
                <option value="van">Van</option>
              </select>

              <input
                name="vehicle_model"
                placeholder="Vehicle model (e.g. Honda CB125) — optional"
                value={formData.vehicle_model}
                onChange={handleChange}
                disabled={loading}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
              />

              <input
                name="plate"
                placeholder="Plate number (e.g. KMD 123X)"
                value={formData.plate}
                onChange={handleChange}
                disabled={loading}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
              />

              <input
                name="license_number"
                placeholder="Driving license number"
                value={formData.license_number}
                onChange={handleChange}
                disabled={loading}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">License expiry</label>
                  <input
                    name="license_expiry"
                    type="date"
                    value={formData.license_expiry}
                    onChange={handleChange}
                    disabled={loading}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Insurance expiry</label>
                  <input
                    name="insurance_expiry"
                    type="date"
                    value={formData.insurance_expiry}
                    onChange={handleChange}
                    disabled={loading}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <p className="text-xs text-slate-500 bg-amber-50 p-2 rounded border border-amber-200">
                After registering, you'll need to upload your driver's license, insurance certificate, 
                and national ID for verification. You'll be able to accept deliveries once approved.
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !isPasswordStrong}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed mt-4"
          >
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p className="text-center text-sm text-slate-600 mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-blue-600 hover:underline font-medium">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Register;