/* Firebase Auth for standalone web (not Telegram Mini App). */
(function () {
  "use strict";

  let auth = null;
  let config = null;
  let readyPromise = null;

  function isTelegramContext() {
    const tg = window.Telegram?.WebApp;
    if (tg?.initData) return true;
    for (const raw of [window.location.hash.slice(1), window.location.search.slice(1)]) {
      if (!raw) continue;
      if (new URLSearchParams(raw).get("tgWebAppData")) return true;
    }
    return false;
  }

  async function loadConfig() {
    const res = await fetch("/api/auth/config", { cache: "no-store" });
    return res.json();
  }

  async function initFirebase() {
    if (isTelegramContext()) return { enabled: false, telegram: true };
    config = await loadConfig();
    if (!config?.enabled || typeof firebase === "undefined") return { enabled: false };
    if (!firebase.apps.length) firebase.initializeApp(config.firebase);
    auth = firebase.auth();
    auth.useDeviceLanguage();
    auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    return { enabled: true, auth };
  }

  function ready() {
    if (!readyPromise) readyPromise = initFirebase();
    return readyPromise;
  }

  async function getIdToken() {
    await ready();
    if (!auth?.currentUser) return null;
    return auth.currentUser.getIdToken();
  }

  async function signInWithGoogle() {
    await ready();
    if (!auth) throw new Error("התחברות לא זמינה בשרת");
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await auth.signInWithPopup(provider);
    return getIdToken();
  }

  async function sendSignInLink(email) {
    await ready();
    if (!auth) throw new Error("התחברות לא זמינה בשרת");
    const url = `${window.location.origin}${window.location.pathname}`;
    const actionCodeSettings = { url, handleCodeInApp: true };
    await auth.sendSignInLinkToEmail(email, actionCodeSettings);
    window.localStorage.setItem("es-email-signin", email);
    return true;
  }

  async function completeEmailLinkIfPresent() {
    await ready();
    if (!auth) return false;
    if (!auth.isSignInWithEmailLink(window.location.href)) return false;
    let email = window.localStorage.getItem("es-email-signin");
    if (!email) {
      email = window.prompt("הזינו את האימייל שאליו נשלח הקישור:");
    }
    if (!email) return false;
    await auth.signInWithEmailLink(email, window.location.href);
    window.localStorage.removeItem("es-email-signin");
    const clean = window.location.pathname + window.location.search.replace(/[?&]oobCode=[^&]+/, "").replace(/^&/, "?");
    window.history.replaceState({}, "", clean || "/");
    return true;
  }

  async function signOut() {
    await ready();
    if (auth) await auth.signOut();
  }

  function onAuthChanged(cb) {
    ready().then(() => {
      if (!auth) return;
      auth.onAuthStateChanged(cb);
    });
  }

  window.EventScoutWebAuth = {
    ready,
    isTelegramContext,
    getIdToken,
    signInWithGoogle,
    sendSignInLink,
    completeEmailLinkIfPresent,
    signOut,
    onAuthChanged,
    isEnabled: () => Boolean(config?.enabled),
    currentUser: () => auth?.currentUser || null,
  };
})();