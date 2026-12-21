// Backend API URL configuration for split deployment (Frontend on Vercel, Backend on Render)
// Auto-uses the local backend (same origin) on localhost / private LAN IPs so local testing
// never accidentally reads or modifies the live production tournament.
(function () {
  const host = (window.location.hostname || '').toLowerCase();
  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    /^10\.\d+\.\d+\.\d+$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);

  window.BPL_CONFIG = {
    API_BASE: isLocalHost ? '' : 'https://bpl-score.onrender.com'
  };
})();
