// frontend/src/pages/PageNotFound.jsx (or wherever this file lives)
import React from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';

export default function NotFound() {
  // CHANGED: Read auth state to decide where "Go Home" should go.
  const { user, isAuthenticated } = useSelector((s) => s.auth);

  // Logged in? Route to the user's dashboard. Guest? Route to the landing page.
  const homePath = !isAuthenticated || !user
    ? '/'
    : user.role === 'admin'
      ? '/admin'
      : user.role === 'driver'
        ? '/rider'
        : '/customer';

  const homeLabel = isAuthenticated ? 'Go to Dashboard' : 'Go to Home';

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-900 text-center px-6 py-12">
      <div className="max-w-md w-full">
        <span
          className="block text-8xl leading-none mb-4 select-none"
          role="img"
          aria-hidden="true"
        >
          😢
        </span>

        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-3">
          Page Not Found
        </h1>

        <p className="text-base text-gray-600 leading-relaxed mb-7">
          Sorry, we couldn&apos;t find the page you&apos;re looking for. It may
          have been moved or deleted.
        </p>

        <Link
          to={homePath}
          className="inline-block bg-gray-900 hover:bg-gray-700 text-white font-semibold px-7 py-3 rounded-lg transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:ring-offset-2"
        >
          {homeLabel}
        </Link>
      </div>
    </main>
  );
}