// Price + admission signals from scrape sources (often partial / missing).

const ONLINE_JOIN_RE =
  /zoom\.us\/j\/|meet\.google\.com\/|teams\.microsoft\.com\/l\/meetup/i;

function isOnlineJoinLink(url) {
  return typeof url === "string" && ONLINE_JOIN_RE.test(url);
}

function formatPriceILS(amount) {
  if (!Number.isFinite(amount)) return null;
  if (amount === 0) return "חינם";
  return `₪${Math.round(amount)}`;
}

/**
 * Smarticket calendar row (`website_pricelist`, ticket counts).
 * Returns only keys we could infer; omit field when unknown.
 */
function admissionFromSmarticketCalendar(e) {
  const plist = Array.isArray(e?.website_pricelist) ? e.website_pricelist : [];
  const hasList = plist.length > 0;
  const hasInventory = e?.website_left_tickets_count != null;

  if (!hasList && !hasInventory) return {};

  const prices = plist
    .map((p) => Number(p?.price))
    .filter((n) => Number.isFinite(n));
  const paid = prices.filter((p) => p > 0);
  const typeNames = plist.map((p) => String(p?.ticket_type_name || ""));
  const registrationOnly = typeNames.some((t) =>
    /רישום|השארת פרטים|תאום/i.test(t),
  );

  const out = {};

  if (paid.length) {
    const min = Math.min(...paid);
    const max = Math.max(...paid);
    out.price = min === max ? formatPriceILS(min) : `מ-${formatPriceILS(min)}`;
    out.registration_required = true;
    out.free_entrance = false;
    return out;
  }

  if (prices.length && prices.every((p) => p === 0)) {
    out.price = "חינם";
    out.free_entrance = true;
    out.registration_required = registrationOnly || hasInventory;
    return out;
  }

  if (registrationOnly || hasInventory) {
    out.registration_required = true;
    if (!hasList) out.free_entrance = null;
    else out.free_entrance = true;
    return out;
  }

  return out;
}

/**
 * City municipal row — usually free; registration when registerLink / external_url.
 */
function admissionFromCityFields({
  external_url = null,
  online_url = null,
  registerLink = null,
} = {}) {
  const link = registerLink?.trim() || null;
  const external = external_url?.trim() || null;
  const online = online_url?.trim() || null;
  const needsSignup =
    !!external ||
    !!online ||
    (link && !isOnlineJoinLink(link));

  if (!needsSignup && !link) {
    return {
      price: "חינם",
      free_entrance: true,
      registration_required: false,
    };
  }
  if (needsSignup || (link && isOnlineJoinLink(link))) {
    return {
      registration_required: true,
      free_entrance: null,
    };
  }
  return {};
}

module.exports = {
  admissionFromSmarticketCalendar,
  admissionFromCityFields,
  formatPriceILS,
};