/** Where the Donate buttons go. Shared by the header, the mobile account sheet and {ui:donate} in articles. */
export const DONATE_URL = "https://paypal.me/TachyBunker";

/**
 * The PayPal business account that receives donations: its email or merchant ID (not the paypal.me name). With it set, each
 * Donate press opens PayPal's donate page with a note naming the page it came from, which PayPal shows on the payment, so the
 * revenue can be split by page. Empty: the plain paypal.me link, which cannot carry a note.
 */
export const DONATE_BUSINESS = "kicool.grumm@gmail.com";

/** Where the page was when Donate was pressed: its title and its path (the note PayPal shows on the payment). */
export function donateOrigin(): string {
  const title = (typeof document !== "undefined" ? document.title : "").replace(/\s*[|·–-]\s*Exomusica\s*$/i, "").trim();
  const path = typeof location !== "undefined" ? location.pathname : "";
  return `${title || "a page"} (${path || "/"})`.slice(0, 110);
}

export function donateHref(origin: string): string {
  if (!DONATE_BUSINESS) return DONATE_URL;
  const path = typeof location !== "undefined" ? location.pathname : "/";
  const params = new URLSearchParams({
    business: DONATE_BUSINESS,
    item_name: `Exomusica donation from ${origin}`.slice(0, 127),
    item_number: path.slice(0, 127),
    currency_code: "USD",
  });
  return `https://www.paypal.com/donate?${params.toString()}`;
}

/** Opens Donate. `origin` names the place it was pressed ("Homepage"); by default it is the page the reader is on. */
export function openDonate(origin: string = donateOrigin()): void {
  window.open(donateHref(origin), "_blank", "popup=1,width=460,height=640");
}
