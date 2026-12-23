/* Shared catalog auth: Telegram initData OR Firebase Bearer (web PWA). */
(function () {
  "use strict";

  const API_PREFIX = "/miniapp";

  function parseInitDataFromLocation() {
    for (const raw of [window.location.hash.slice(1), window.location.search.slice(1)]) {
      if (!raw) continue;
      const data = new URLSearchParams(raw).get("tgWebAppData");
      if (data) return data;
    }
    return "";
  }

  function readTelegramInitData() {
    const tg = window.Telegram?.WebApp;
    if (tg) {
      try {
        tg.ready();
        tg.expand();
      } catch (_) {}
      if (tg.initData) return tg.initData;
    }
    return parseInitDataFromLocation();
  }

  async function ensureInitData(maxWaitMs) {
    const deadline = Date.now() + (maxWaitMs || 800);
    do {
      const fromTg = readTelegramInitData();
      if (fromTg) return fromTg;
      await window.EventScoutWebAuth?.completeEmailLinkIfPresent?.();
      const token = await window.EventScoutWebAuth?.getIdToken?.();
      if (token) return "";
      await new Promise((r) => setTimeout(r, 50));
    } while (Date.now() < deadline);
    const fromTg = readTelegramInitData();
    if (fromTg) return fromTg;
    const token = await window.EventScoutWebAuth?.getIdToken?.();
    if (token) return "";
    return "";
  }

  async function hasSession() {
    if (readTelegramInitData()) return true;
    const token = await window.EventScoutWebAuth?.getIdToken?.();
    return Boolean(token);
  }

  async function authHeaders() {
    if (readTelegramInitData()) return {};
    const token = await window.EventScoutWebAuth?.getIdToken?.();
    if (token) return { Authorization: `Bearer ${token}` };
    return {};
  }

  async function apiFetch(url, init) {
    init = init || {};
    const headers = new Headers(init.headers || {});
    const initData = readTelegramInitData();
    let finalUrl = url;
    if (initData && typeof finalUrl === "string" && finalUrl.includes(API_PREFIX)) {
      const u = new URL(finalUrl, window.location.origin);
      if (!u.searchParams.has("initData") && (!init.method || init.method === "GET")) {
        u.searchParams.set("initData", initData);
        finalUrl = u.pathname + u.search;
      }
    } else {
      const ah = await authHeaders();
      for (const [k, v] of Object.entries(ah)) headers.set(k, v);
    }
  if (init.body && typeof init.body === "string" && initData) {
      try {
        const j = JSON.parse(init.body);
        if (!j.initData) {
          j.initData = initData;
          init = { ...init, body: JSON.stringify(j) };
        }
      } catch (_) {}
    } else if (init.body && typeof init.body === "string" && !initData) {
      const token = headers.get("Authorization");
      if (token) {
        try {
          const j = JSON.parse(init.body);
          init = { ...init, body: JSON.stringify(j) };
        } catch (_) {}
      }
    }
    return fetch(finalUrl, { ...init, headers });
  }

  function catalogAuthErrorMessage() {
    if (window.EventScoutWebAuth?.isTelegramContext?.()) {
      return (
        "לא התקבלה הזדהות מטלגרם. סגרי את הקטלוג ופתחי שוב מהכפתור בבוט, " +
        "או ודאי שב-BotFather הוגדר דומיין ל-Mini App."
      );
    }
    if (window.EventScoutWebAuth?.isEnabled?.()) {
      return "התחברו כדי לשמור העדפות ולסנכרן בין מכשירים (כפתור התחברות בראש המסך).";
    }
    return "פתחו מתוך טלגרם או הגדירו Firebase Auth בשרת.";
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
    const emailBtn = document.getElementById("authEmailBtn");
    const emailInput = document.getElementById("authEmailInput");

    const refresh = async () => {
      const tg = readTelegramInitData();
      const signed = tg || (await window.EventScoutWebAuth?.getIdToken?.());
      if (btn) btn.hidden = Boolean(tg || signed);
      if (outBtn) outBtn.hidden = Boolean(tg || !signed);
    };

    btn?.addEventListener("click", openSignInSheet);
    close?.addEventListener("click", closeSignInSheet);
    back?.addEventListener("click", closeSignInSheet);
    outBtn?.addEventListener("click", () => {
      void window.EventScoutWebAuth?.signOut?.().then(() => window.location.reload());
    });
    google?.addEventListener("click", () => {
      void window.EventScoutWebAuth?.signInWithGoogle?.()
        .then(() => {
          closeSignInSheet();
          window.location.reload();
        })
        .catch((e) => alert(e.message || "התחברות נכשלה"));
    });
    emailBtn?.addEventListener("click", () => {
      const email = (emailInput?.value || "").trim();
      if (!email) return alert("הזינו אימייל");
      void window.EventScoutWebAuth?.sendSignInLink?.(email)
        .then(() => alert("נשלח קישור התחברות לאימייל. פתחו אותו במכשיר זה."))
        .catch((e) => alert(e.message || "שליחה נכשלה"));
    });

    window.EventScoutWebAuth?.onAuthChanged?.(() => void refresh());
    void window.EventScoutWebAuth?.ready?.().then(refresh);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireAuthUi);
  } else {
    wireAuthUi();
  }

  window.EventScoutCatalogAuth = {
    ensureInitData,
    hasSession,
    apiFetch,
    catalogAuthErrorMessage,
    openSignInSheet,
    readTelegramInitData,
  };

  window.apiFetch = apiFetch;
})();