/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // mysql2 must run on the server only, never bundled for the browser.
  serverExternalPackages: ['mysql2'],
  experimental: {
    serverActions: { bodySizeLimit: '20mb' }, // Excel uploads (Phase 6)
  },
  // Do not fail the Hostinger build on lint; type errors still fail it.
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
