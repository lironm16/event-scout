const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const { pwaManifestForUserAgent, isAndroidUserAgent } = require("./pwa-manifest");

describe("pwaManifestForUserAgent", () => {
  it("uses browser display on Android to reduce Play Protect WebAPK blocks", () => {
    const manifest = pwaManifestForUserAgent(
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
    );
    assert.equal(manifest.display, "browser");
    assert.equal(manifest.prefer_related_applications, false);
  });

  it("uses standalone on iPhone for add-to-home-screen", () => {
    const manifest = pwaManifestForUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    );
    assert.equal(manifest.display, "standalone");
  });

  it("detects Android user agents", () => {
    assert.equal(isAndroidUserAgent("Android 14"), true);
    assert.equal(isAndroidUserAgent("iPhone"), false);
  });
});