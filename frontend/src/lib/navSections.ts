export type Section = "soundbay" | "xenolab" | "workshop" | "telemetry";

/** Which header section a page belongs to, so the header can show where you are. The Log is part of XenoLab now. */
const RULES: [Section, RegExp][] = [
  ["soundbay", /^\/(soundbay|soundbay-legacy|listen|branch|album|community-album|playlist|collaborator|my-music)(\/|$)/],
  ["xenolab", /^\/(xenolab|research|studies|study|lab|challenges|rewards|hypotheses|hypothesis|signal|wiki|news|log|glossary)(\/|$)/],
  ["workshop", /^\/(workshop|merch|resource|sample-bank|contribute)(\/|$)/],
  ["telemetry", /^\/(telemetry|conversations|discussion|topic|cult|submit|members|u|pms)(\/|$)/],
];

export function sectionOf(pathname: string): Section | null {
  for (const [section, re] of RULES) if (re.test(pathname)) return section;
  return null;
}
