/* Web catalog auth — Firebase Bearer only (no Telegram Mini App). */
(function () {
  "use strict";

  const API_PREFIX = "/api";

  async function ensureSession() {
    await window.EventScoutWebAuth?.ready?.();
    await window.EventScoutWebAuth?.completeEmailLinkIfPresent?.();
    return hasSession();
  }

  async function hasSession() {
    await window.EventScoutWebAuth?.ready?.();
    const token = await window.EventScoutWebAuth?.getIdToken?.();
    return Boolean(token);
  }

  async function authHeaders() {
    const token = await window.EventScoutWebAuth?.getIdToken?.();
    if (token) return { Authorization: `Bearer ${token}` };
    return {};
  }

  async function apiFetch(url, init) {
    init = init || {};
    const headers = new Headers(init.headers || {});
    const ah = await authHeaders();
    for (const [k, v] of Object.entries(ah)) headers.set(k, v);
    return fetch(url, { ...init, headers });
  }

  function catalogAuthErrorMessage() {
    if (window.EventScoutWebAuth?.isEnabled?.()) {
      return "התחברו כדי לצפות באירועים ולשמור העדפות בין מכשירים (כפתור 🔐 בראש המסך).";
    }
    return "האתר לא מוגדר להתחברות. בדקו FIREBASE_WEB_API_KEY בשרת.";
  }

  function openSignInSheet() {
    const sheet = document.getElementById("authSheet");
    const back = document.getElementById("authSheetBackdrop");
    if (!sheet || !back) return;
    sheet.hidden = false;
    back.hidden = false;
    document.body.classList.add("pwa-sheet-open");
  }

  function closeSignInSheet() {
    const sheet = document.getElementById("authSheet");
    const back = document.getElementById("authSheetBackdrop");
    if (sheet) sheet.hidden = true;
    if (back) back.hidden = true;
    document.body.classList.remove("pwa-sheet-open");
  }

  function wireAuthUi() {
    const btn = document.getElementById("authSignInBtn");
    const outBtn = document.getElementById("authSignOutBtn");
    const close = document.getElementById("authSheetClose");
    const back = document.getElementById("authSheetBackdrop");
    const google = document.getElementById("authGoogleBtn");
    const facebook = document.getElementById("authFacebookBtn");
    const emailBtn = document.getElementById("authEmailBtn");
    const emailInput = document.getElementById("authEmailInput");

    const refresh = async () => {
      const signed = await hasSession();
      if (btn) btn.hidden = signed;
      if (outBtn) outBtn.hidden = !signed;
      if (signed) closeSignInSheet();
    };

    btn?.addEventListener("click", openSignInSheet);
    close?.addEventListener("click", closeSignInSheet);
    back?.addEventListener("click", closeSignInSheet);
    outBtn?.addEventListener("click", () => {
      void window.EventScoutWebAuth?.signOut?.().then(() => window.location.reload());
    });
    const afterPopupSignIn = (promise) => {
      void promise
        .then(() => {
          closeSignInSheet();
          window.location.reload();
        })
        .catch((e) => alert(e.message || "התחברות נכשלה"));
    };
    google?.addEventListener("click", () => afterPopupSignIn(window.EventScoutWebAuth?.signInWithGoogle?.()));
    facebook?.addEventListener("click", () => afterPopupSignIn(window.EventScoutWebAuth?.signInWithFacebook?.()));
    emailBtn?.addEventListener("click", () => {
      const email = (emailInput?.value || "").trim();
      if (!email) return alert("הזינו אימייל");
      void window.EventScoutWebAuth?.sendSignInLink?.(email)
        .then(() => alert("נשלח קישור התחברות לאימייל. פתחו אותו במכשיר זה."))
        .catch((e) => alert(e.message || "שליחה נכשלה"));
    });

    window.EventScoutWebAuth?.onAuthChanged?.(() => void refresh());
    void window.EventScoutWebAuth?.ready?.().then(async () => {
      await ensureSession();
      await refresh();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireAuthUi);
  } else {
    wireAuthUi();
  }

  window.EventScoutCatalogAuth = {
    ensureSession,
    hasSession,
    apiFetch,
    catalogAuthErrorMessage,
    openSignInSheet,
    closeSignInSheet,
    API_PREFIX,
  };

  window.apiFetch = apiFetch;
})();