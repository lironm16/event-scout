/* PWA install + Play Protect help — patterns from my-hollaween-app */
(function () {
  "use strict";

  function isAndroid() {
    return /android/i.test(navigator.userAgent);
  }
  function isIos() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent);
  }
  function isStandalone() {
    const nav = navigator;
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean(nav.standalone)
    );
  }

  let deferredPrompt = null;

  window.addEventListener("beforeinstallprompt", (e) => {
    if (isIos()) return;
    e.preventDefault();
    deferredPrompt = e;
    updateInstallBtn();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    updateInstallBtn();
    try {
      localStorage.setItem("es-pwa-installed", "1");
    } catch (_) {}
  });

  function installSheet() {
    return document.getElementById("pwaInstallSheet");
  }
  function installBackdrop() {
    return document.getElementById("pwaInstallBackdrop");
  }

  function openInstallSheet() {
    const sheet = installSheet();
    const back = installBackdrop();
    if (!sheet || !back) return;
    sheet.hidden = false;
    back.hidden = false;
    document.body.classList.add("pwa-sheet-open");
    const androidBlock = sheet.querySelector("[data-pwa-android]");
    const iosBlock = sheet.querySelector("[data-pwa-ios]");
    const playBlock = sheet.querySelector("[data-pwa-play-protect]");
    if (androidBlock) androidBlock.hidden = !isAndroid();
    if (iosBlock) iosBlock.hidden = !isIos();
    if (playBlock) playBlock.hidden = !isAndroid();
  }

  function closeInstallSheet() {
    const sheet = installSheet();
    const back = installBackdrop();
    if (sheet) sheet.hidden = true;
    if (back) back.hidden = true;
    document.body.classList.remove("pwa-sheet-open");
  }

  async function tryNativeInstall() {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      deferredPrompt = null;
      updateInstallBtn();
      if (choice.outcome === "accepted") {
        closeInstallSheet();
        return true;
      }
    } catch (_) {
      deferredPrompt = null;
    }
    return false;
  }

  async function onInstallClick() {
    // Android: prefer the help sheet (manual A2HS + Play Protect) — native WebAPK
    // install is what triggers many Play Protect blocks.
    if (isAndroid()) {
      openInstallSheet();
      return;
    }
    if (isIos()) {
      openInstallSheet();
      return;
    }
  await tryNativeInstall();
  }

  function updateInstallBtn() {
    const btn = document.getElementById("pwaInstallBtn");
    if (!btn) return;
    const installed = isStandalone() || localStorage.getItem("es-pwa-installed") === "1";
    btn.hidden = installed || (typeof window.Telegram?.WebApp?.initData === "string" && window.Telegram.WebApp.initData);
  }

  function wire() {
    const btn = document.getElementById("pwaInstallBtn");
    if (btn) btn.addEventListener("click", () => void onInstallClick());
    const close = document.getElementById("pwaInstallClose");
    if (close) close.addEventListener("click", closeInstallSheet);
    const back = installBackdrop();
    if (back) back.addEventListener("click", closeInstallSheet);
    const nativeBtn = document.getElementById("pwaTryNativeInstall");
    if (nativeBtn) {
      nativeBtn.addEventListener("click", () => {
        void tryNativeInstall().then((ok) => {
          if (!ok) openInstallSheet();
        });
      });
    }
    updateInstallBtn();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wire);
  } else {
    wire();
  }

  window.openEventScoutInstallHelp = openInstallSheet;
})();