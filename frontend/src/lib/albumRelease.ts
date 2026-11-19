/** "Released 19 November 2026", or "WIP" for an album with no release date yet. Dates are stored at noon UTC, so no time zone moves them a day. */
export function releaseLabel(releasedOn: string | null | undefined): string {
  if (!releasedOn) return "WIP";
  return `Released ${new Date(releasedOn).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`;
}
