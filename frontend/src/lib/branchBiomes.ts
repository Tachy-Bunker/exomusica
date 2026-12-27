export const BRANCH_BIOMES = [
  { name: "Harmonic Drift", color: "#b0a8ff", branches: ["elastic-tones", "fractal-timbres", "phazor-rain", "polysomatic-ensemble"] },
  { name: "Electromagnetic Reach", color: "#7bf3dd", branches: ["electromagnetic-punk", "dial-tonality", "feedback-monsters", "laikas-voice", "undervoltage"] },
  { name: "Digital Decay", color: "#fa9bd1", branches: ["transcoding-ghosts", "raw-data", "sine-telemetry", "virus-core", "hauntology"] },
  { name: "Embodied Hearing", color: "#a3d8ff", branches: ["otoacoustic-poems", "proprioacoustic-lair", "stutter-critter", "cymatic-step"] },
  { name: "Pulse & Time", color: "#f8cc91", branches: ["rhythm-tone", "tail-chase", "vocal-recursion"] },
  { name: "Memory & Illusion", color: "#efb0b4", branches: ["pareidolia-suite"] },
  { name: "Living Matter", color: "#a7e8aa", branches: ["aquasonics", "faunetic-rituals", "mosquito-traps"] },
  { name: "Impossible Space", color: "#7ce2f7", branches: ["doppler-serenade", "woosh-cult", "impossible-spaces", "room-harvest"] },
] as const;

const assigned = new Map<string, number>();
BRANCH_BIOMES.forEach((g, index) => g.branches.forEach((slug) => assigned.set(slug, index)));
const count = BRANCH_BIOMES.length;
export const BIOME_SECTOR = Math.PI * 2 / count;
export const biomeAngle = (index: number) => index * BIOME_SECTOR - Math.PI / 2;
export const IN_PROGRESS_COLOR = "#a3a6b0";

export function branchBiomeIndices<T extends { slug: string; parentSlug: string | null }>(branches: T[]): Map<string, number> {
  const parents = new Map(branches.map((b) => [b.slug, b.parentSlug]));
  return new Map(branches.map((b) => {
    let slug: string | null = b.slug;
    const seen = new Set<string>();
    while (slug && !seen.has(slug)) {
      const region = assigned.get(slug);
      if (region !== undefined) return [b.slug, region];
      seen.add(slug);
      slug = parents.get(slug) ?? null;
    }
    return [b.slug, count];
  }));
}

export function hasBranchMusic(branch: { tracks?: number; albums?: number }): boolean {
  return (branch.tracks ?? 0) > 0 || (branch.albums ?? 0) > 0;
}

export function branchChatAppearance(branches: { slug: string; parentSlug: string | null; tracks: number }[]) {
  const regions = branchBiomeIndices(branches);
  return new Map(branches.map((b) => {
    const order = regions.get(b.slug) ?? count;
    return [b.slug, { order, color: b.tracks > 0 ? BRANCH_BIOMES[order]?.color ?? "#b7bfda" : IN_PROGRESS_COLOR }];
  }));
}
