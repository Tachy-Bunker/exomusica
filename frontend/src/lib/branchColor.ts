// A branch's identity colour (the one its pages, its Soundbay ring and the player's spectrogram all wear), fetched once per branch.
import { identityOf } from "./branchIdentity";
import { getJson } from "./sharedGet";
import type { Branch } from "./types";

const cache = new Map<string, Promise<string | null>>();
export function branchIdentityColor(slug: string): Promise<string | null> {
  let p = cache.get(slug);
  if (!p) {
    p = getJson<Branch>(`/api/branches/${encodeURIComponent(slug)}`).then((b) => {
      if (!b || !b.slug) return null;
      return identityOf({ slug: b.slug, color: b.identityColor, glyph: b.identityGlyph, seed: (b as { visibility?: string }).visibility === "BABY_CRYSTALS" }).color;
    }).catch(() => { cache.delete(slug); return null; });
    cache.set(slug, p);
  }
  return p;
}
