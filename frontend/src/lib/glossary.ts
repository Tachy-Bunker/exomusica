import { useEffect, useState } from "react";
import { api } from "./api";

export interface GlossaryEntry { id: number; term: string; aliases: string[]; definition: string }
export interface GlossaryData { terms: GlossaryEntry[]; pageSlug: string | null }

/** One pattern for every term and alias, and the entry each spelling belongs to. */
export interface GlossaryIndex { re: RegExp; byWord: Map<string, GlossaryEntry> }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function buildGlossary(data: GlossaryData | null): GlossaryIndex | null {
  if (!data || !Array.isArray(data.terms) || data.terms.length === 0) return null;
  const byWord = new Map<string, GlossaryEntry>();
  for (const t of data.terms) for (const w of [t.term, ...t.aliases]) if (!byWord.has(w.toLowerCase())) byWord.set(w.toLowerCase(), t);
  const words = [...byWord.keys()].sort((a, b) => b.length - a.length); // longest first, so "beating tones" wins over "beating"
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${words.map(esc).join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return { re, byWord };
}

/** Splits text into plain pieces and every mention of a term. The browser does this work: the server only sends the terms, once per load. */
export function splitTerms(text: string, g: GlossaryIndex): (string | { word: string; entry: GlossaryEntry })[] {
  const out: (string | { word: string; entry: GlossaryEntry })[] = [];
  let last = 0;
  for (const m of text.matchAll(g.re)) {
    const entry = g.byWord.get(m[1].toLowerCase());
    if (!entry || m.index === undefined) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ word: m[1], entry });
    last = m.index + m[1].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

let cache: Promise<GlossaryData> | null = null;
let current: GlossaryIndex | null = null;
/** One request per page load, shared by every page and message on it. */
export const loadGlossary = (): Promise<GlossaryData> =>
  (cache ??= api<GlossaryData>("/api/glossary")
    .then((d) => { current = buildGlossary(d); return d; })
    .catch(() => { cache = null; return { terms: [], pageSlug: null }; }));
export const preloadGlossary = (): void => { void loadGlossary(); };
/** The index of every term once it has loaded (null before). Text rendering reads it directly, so no page waits on React state for it. */
export const currentGlossary = (): GlossaryIndex | null => current;
export const resetGlossaryCache = () => { cache = null; current = null; };

export function useGlossaryData(): GlossaryData | null {
  const [d, setD] = useState<GlossaryData | null>(null);
  useEffect(() => { let live = true; void loadGlossary().then((x) => live && setD(x)); return () => { live = false; }; }, []);
  return d;
}
