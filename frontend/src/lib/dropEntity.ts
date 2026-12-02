import { focusOf, type EntityType } from "./atlas";
import { chatLinkText } from "./chatInsert";

export interface Dragged { type: EntityType; id: string; title: string }

/** Which thing does this address stand for? On this site: a thing in the Atlas. Branch links go to Soundbay (`/soundbay?open=slug`), so that form
 *  counts too. Any other web address is a `link` (the pocket carries it) when `links` is on. Anything private on this site (your account, messages,
 *  admin pages) is nothing: those are not carriable. */
export function entityOfHref(href: string, origin: string, { links = true }: { links?: boolean } = {}): { type: EntityType; id: string } | null {
  let u: URL; try { u = new URL(href, origin); } catch { return null; }
  if (u.origin !== origin) return links && (u.protocol === "https:" || u.protocol === "http:") ? { type: "link", id: u.href } : null;
  if (u.pathname === "/soundbay" && u.searchParams.get("open")) return { type: "branch", id: u.searchParams.get("open")!.toLowerCase() };
  return focusOf(u.pathname, u.search);
}

/** What was dropped: a `[Title](url)` text, a bare url, or an anchor's own url + text. */
export function entityFromDrop(text: string, origin: string): Dragged | null {
  const m = /\[([^\]]*)\]\((\S+?)\)/.exec(text);
  const href = m ? m[2] : text.trim().split(/\s+/)[0];
  const e = href ? entityOfHref(href, origin) : null;
  return e ? { ...e, title: (m?.[1] || "").trim() || e.id } : null;
}

/** The text a dragged link carries so every drop target (pocket, chat, dial) understands it. */
export const dragText = (title: string, href: string): string => chatLinkText(title, href);

/** Every carriable thing a message links to (`[Title](url)` or a bare address), in order, once each: what a swipe puts in the pocket. */
export function entitiesInText(text: string, origin: string, max = 3): Dragged[] {
  const out: Dragged[] = [], seen = new Set<string>();
  const add = (href: string, title: string) => {
    const e = entityOfHref(href, origin, { links: false }); if (!e) return; // a swipe takes the site's own things only
    const k = `${e.type}:${e.id}`; if (seen.has(k) || out.length >= max) return;
    seen.add(k); out.push({ ...e, title: title.trim() || e.id });
  };
  const rest = text.replace(/\[([^\]]*)\]\((\S+?)\)/g, (_m, t: string, h: string) => { add(h, t); return " "; });
  for (const m of rest.matchAll(/https?:\/\/[^\s)>\]]+|(?<![\w/])\/(?:[\w-]+\/?[\w\-.?=&%#]*)/g)) add(m[0], "");
  return out;
}
