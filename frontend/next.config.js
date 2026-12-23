/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emits .next/standalone (self-contained server.js) — the production
  // Dockerfile's runner stage copies exactly that.
  output: 'standalone',
  // Keep Location relative behind a reverse proxy. This cookie check is
  // for navigation only. Account APIs verify sessions against MySQL.
  async redirects() {
    const retired = {
      '/analytics': '/matches', '/billing': '/', '/referral': '/',
      '/watch': '/match/showcase', '/coach': '/setup', '/fantasy': '/setup',
    }
    const account = ['/dashboard', '/leaderboard'].map(path => ({
      source: path + '/:rest*',
      missing: [{ type: 'cookie', key: 'qc_session' }],
      destination: '/auth/login?redirect=' + encodeURIComponent(path),
      permanent: false,
    }))
    return account.concat(Object.entries(retired).map(([source, destination]) => ({
      source, destination, permanent: false,
    })))
  },
  // In production and preview stacks Caddy serves these same-origin paths.
  // A standalone build without a proxy has no multiplayer service.
  async rewrites() {
    if (process.env.NODE_ENV !== 'development') return []
    const sim = process.env.SIM_INTERNAL_URL || 'http://127.0.0.1:8000'
    const mp = process.env.MP_INTERNAL_URL || 'http://127.0.0.1:8001'
    return [
      { source: '/sim/:rest*', destination: sim + '/:rest*' },
      { source: '/mp/:rest*', destination: mp + '/:rest*' },
    ]
  },
  experimental: { esmExternals: 'loose' },
  webpack(config) {
    config.externals = [...(config.externals || []), { canvas: 'canvas' }]
    return config
  },
}
module.exports = nextConfig
