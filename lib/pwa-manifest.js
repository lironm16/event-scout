// PWA manifest per device — Android uses `display: browser` so home-screen
// shortcuts avoid WebAPK installs that Google Play Protect often blocks.
// (Same approach as my-hollaween-app/docs/TEST_PLAN.md — INS-05/06.)

function isAndroidUserAgent(userAgent) {
  return /android/i.test(String(userAgent || ""));
}

function isIosUserAgent(userAgent) {
  return /iphone|ipad|ipod/i.test(String(userAgent || ""));
}

const ANDROID_ICONS = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icons/icon-192-maskable.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
  { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

const IOS_ICONS = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png", purpose: "any" },
];

function pwaManifestForUserAgent(userAgent) {
  const android = isAndroidUserAgent(userAgent);
  const ios = isIosUserAgent(userAgent);
  return {
    name: "Event Scout — אירועים ברמת גן",
    short_name: "Event Scout",
    description: "אירועים, חוגים וכרטיסים מותאמים לפרופיל שלך — גם בלי טלגרם.",
    id: "/",
    dir: "rtl",
    lang: "he",
    start_url: "/",
    scope: "/",
    // Android: browser = shortcut in Chrome, not a scanned WebAPK (fewer Play Protect blocks).
    // iOS: standalone = full-screen after Share → Add to Home Screen (required for reliable push).
    display: android ? "browser" : "standalone",
    orientation: "portrait",
    background_color: "#0f172a",
    theme_color: "#0f172a",
    prefer_related_applications: false,
    categories: ["lifestyle", "entertainment"],
    icons: android ? ANDROID_ICONS : ios ? IOS_ICONS : ANDROID_ICONS,
  };
}

module.exports = {
  isAndroidUserAgent,
  isIosUserAgent,
  pwaManifestForUserAgent,
};