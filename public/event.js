/* Single-event detail page — event.js */
(function () {
  "use strict";
  const API_PREFIX = window.EventScoutCatalogAuth?.API_PREFIX || "/api";
  const doFetch = (...a) => (window.apiFetch || fetch)(...a);

  function eventIdFromUrl() {
    return new URLSearchParams(location.search).get("ev");
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  function render(ev) {
    const root = document.getElementById("ev-root");
    const parts = [];
    if (ev.image) parts.push(`<img class="ev-img" src="${esc(ev.image)}" alt="" />`);
    parts.push(`<h1 class="ev-title">${esc(ev.icon || "")} ${esc(ev.name)}</h1>`);
    const meta = [];
    if (ev.dateHe) meta.push(`📅 ${esc(ev.dateHe)}`);
    if (ev.timeHe) meta.push(`🕐 ${esc(ev.timeHe)}`);
    if (meta.length) parts.push(`<div class="ev-meta">${meta.join(" · ")}</div>`);
    if (ev.audienceLine) parts.push(`<div class="ev-line">${esc(ev.audienceLine)}</div>`);
    if (ev.location) {
      const maps = ev._lat && ev._lng
        ? `https://www.google.com/maps/search/?api=1&query=${ev._lat},${ev._lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.location)}`;
      parts.push(`<div class="ev-line">📍 <a href="${esc(maps)}" target="_blank" rel="noopener">${esc(ev.location)}</a></div>`);
    }
    if (ev.ticketsLeft != null) {
      const t = ev.ticketsLeft;
      parts.push(`<div class="ev-line">${t === 0 ? "🚫 אזלו הכרטיסים" : t <= 9 ? `🎫 ${t} כרטיסים אחרונים ❗️` : `🎫 ${t} כרטיסים`}</div>`);
    }
    if (ev.description) parts.push(`<div class="ev-desc">${esc(ev.description)}</div>`);
    if (Array.isArray(ev.tags) && ev.tags.length) {
      parts.push(`<div class="ev-tags">${ev.tags.map((t) => `<span class="ev-tag">${esc(t)}</span>`).join("")}</div>`);
    }
    const actions = [];
    const reg = ev.onlineUrl || ev.externalUrl || ev.bookingUrl;
    if (reg) actions.push(`<a class="ev-btn primary" href="${esc(reg)}" target="_blank" rel="noopener">${ev.onlineUrl ? "📹 הצטרפו למפגש" : "🔗 הרשמה / פרטים באתר"}</a>`);
    if (actions.length) parts.push(`<div class="ev-actions">${actions.join("")}</div>`);
    root.innerHTML = parts.join("");
  }

  let _renderedId = null;
  async function boot() {
    const root = document.getElementById("ev-root");
    const id = eventIdFromUrl();
    if (!id) { root.innerHTML = '<div class="ev-error">לא צוין אירוע.</div>'; return; }
    await window.EventScoutCatalogAuth?.ensureSession?.();
    if (!(await window.EventScoutCatalogAuth?.hasSession?.())) {
      root.innerHTML = '<div class="ev-error">התחברו כדי לצפות באירוע (🔐 בדף הראשי).</div>';
      return;
    }
    if (id === _renderedId) return;
    try {
      const res = await doFetch(`${API_PREFIX}/event?${new URLSearchParams({ id })}`);
      if (!res.ok) throw new Error(res.status);
      const body = await res.json();
      _renderedId = id;
      render(body.event);
    } catch (_) {
      root.innerHTML = '<div class="ev-error">לא הצלחנו לטעון את האירוע.</div>';
    }
  }
  void window.EventScoutWebAuth?.ready?.().then(boot);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) boot(); });
  window.addEventListener("pageshow", () => boot());
})();