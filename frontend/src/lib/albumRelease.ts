/** "Released 19 November 2026", or "WIP" for an album with no release date yet. Dates are stored at noon UTC, so no time zone moves them a day. */
export function releaseLabel(releasedOn: string | null | undefined): string {
  if (!releasedOn) return "WIP";
  return `Released ${new Date(releasedOn).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`;
}

/** The release line with the album's number (or the label the admin typed for it): "V1 - 9 September 2026", "Findings - 7 July 2026",
 *  "V3 - WIP". With no label, just the date, or "WIP". */
export function releaseLine(releasedOn: string | null | undefined, label?: string | number | null): string {
  const when = releasedOn ? new Date(releasedOn).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "WIP";
  const tag = label === null || label === undefined ? "" : String(label).trim();
  return tag ? `${tag} - ${when}` : when;
}
