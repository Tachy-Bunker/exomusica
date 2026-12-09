// Every address a message or an article can link to. A web address opens in a new tab; the rest (mail, phone, text messages, and other
// apps' own schemes) are handed to the device, and open in the app that owns them. Schemes that run code or hide content are never links.

const WEB = "https?";
/** The schemes that are recognised when they appear bare in a message (without brackets). */
const BARE_SCHEMES = "mailto|tel|sms|fido|xmpp|geo|magnet|irc|ircs|ftp|ftps|ssh|sip|callto|webcal|matrix|bitcoin|spotify|steam";

/** An address in brackets, [text](address): any scheme. */
export const BRACKET_ADDRESS = "[A-Za-z][A-Za-z0-9+.-]{1,30}:[^\s)]+";
/** An address written out in the text: a web address, or one of the known schemes above. */
export const BARE_ADDRESS = `(?:(?:${WEB}|${BARE_SCHEMES}):)[^\s<>()]+`;

/** False for schemes that must never become a link (script, data and file addresses). */
export function isLinkable(url: string): boolean {
  return !/^\s*(javascript|vbscript|data|file|blob):/i.test(url);
}

export function isWebAddress(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** The attributes of an `<a>` for this address: a web address opens in a new tab; any other scheme is left to the device. */
export function linkAttrs(url: string): { target?: string; rel?: string } {
  return isWebAddress(url) ? { target: "_blank", rel: "noreferrer" } : {};
}
