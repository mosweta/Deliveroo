import React from 'react';
import { Link } from 'react-router-dom'; // Swap for <a href="/"> if not using React Router

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-900 text-center px-6 py-12">
      <div className="max-w-md w-full">
        {/* Large Crying Emoji */}
        <span
          className="block text-8xl leading-none mb-4 select-none"
          role="img"
          aria-hidden="true"
        >
          😢
        </span>

        {/* Headline */}
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mb-3">
          Page Not Found
        </h1>

        {/* Supporting Message */}
        <p className="text-base text-gray-600 leading-relaxed mb-7">
          Sorry, we couldn&apos;t find the page you&apos;re looking for. It may
          have been moved or deleted.
        </p>

        {/* Primary CTA */}
        <Link
          to="/"
          className="inline-block bg-gray-900 hover:bg-gray-700 text-white font-semibold px-7 py-3 rounded-lg transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:ring-offset-2"
        >
          Go to Home
        </Link>
      </div>
    </main>
  );
}
