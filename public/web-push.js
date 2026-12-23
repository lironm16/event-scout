/* Browser Web Push — VAPID + /api/push/* (requires sign-in). */
(function () {
  "use strict";

  function urlBase64ToUint8Array(base64) {
    const padding = "=".repeat((4 - (base64.length % 4)) % 4);
    const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(b64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
    return out;
  }

  async function pushSupported() {
    return (
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window
    );
  }

  async function getRegistration() {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    return reg;
  }

  async function isSubscribed() {
    if (!(await pushSupported())) return false;
    try {
      const reg = await getRegistration();
      const sub = await reg.pushManager.getSubscription();
      return Boolean(sub);
    } catch {
      return false;
    }
  }

  async function subscribe() {
    if (!(await pushSupported())) {
      throw new Error("הדפדפן לא תומך בהתראות דחיפה");
    }
    const auth = window.EventScoutCatalogAuth;
    if (!auth || !(await auth.hasSession())) {
      throw new Error("התחברו קודם כדי לקבל התראות");
    }
    const keyRes = await auth.apiFetch("/api/push/public-key");
    if (!keyRes.ok) throw new Error("התראות לא מוגדרות בשרת (VAPID)");
    const { publicKey } = await keyRes.json();
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("לא אושרו התראות");

    const reg = await getRegistration();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    const json = sub.toJSON();
    const body = {
      endpoint: json.endpoint,
      keys: json.keys,
      topics: ["digest", "low_stock", "reminder"],
    };
    const res = await auth.apiFetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "רישום להתראות נכשל");
    }
    try {
      localStorage.setItem("es-push-on", "1");
    } catch (_) {}
    return true;
  }

  async function unsubscribe() {
    if (!(await pushSupported())) return;
    const reg = await getRegistration();
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      const auth = window.EventScoutCatalogAuth;
      if (auth) {
        await auth.apiFetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
      }
      await sub.unsubscribe();
    }
    try {
      localStorage.removeItem("es-push-on");
    } catch (_) {}
  }

  async function refreshPushButton() {
    const btn = document.getElementById("pushNotifyBtn");
    if (!btn) return;
    const supported = await pushSupported();
    btn.hidden = !supported;
    if (!supported) return;
    const signed = await window.EventScoutCatalogAuth?.hasSession?.();
    btn.disabled = !signed;
    const on = await isSubscribed();
    btn.title = on ? "התראות פעילות — לחצו לביטול" : "התראות על אירועים";
    btn.textContent = on ? "🔔" : "🔕";
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }

  function wirePushUi() {
    const btn = document.getElementById("pushNotifyBtn");
    if (!btn) return;
    btn.addEventListener("click", () => {
      void (async () => {
        try {
          if (await isSubscribed()) {
            await unsubscribe();
          } else {
            await subscribe();
          }
          await refreshPushButton();
        } catch (e) {
          alert(e.message || "התראות");
        }
      })();
    });
    window.EventScoutWebAuth?.onAuthChanged?.(() => void refreshPushButton());
    void refreshPushButton();
  }

  window.EventScoutWebPush = {
    subscribe,
    unsubscribe,
    isSubscribed,
    refreshPushButton,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wirePushUi);
  } else {
    wirePushUi();
  }
})();