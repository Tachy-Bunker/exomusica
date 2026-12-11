/** The telemetry tree's layout (how many columns, and the column of each category), checked before it is stored. */
export interface ReelLayoutInput { columns: 2 | 3; assign: Record<string, number> }

export function cleanReelLayout(v: unknown): ReelLayoutInput | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { columns?: unknown; assign?: unknown };
  const columns = o.columns === 2 ? 2 : o.columns === 3 ? 3 : null;
  if (columns === null || !o.assign || typeof o.assign !== "object" || Array.isArray(o.assign)) return null;
  const entries = Object.entries(o.assign as Record<string, unknown>);
  if (entries.length > 60) return null;
  const assign: Record<string, number> = {};
  for (const [category, col] of entries) {
    if (category.length === 0 || category.length > 60) return null;
    if (typeof col !== "number" || !Number.isInteger(col) || col < 0 || col >= columns) return null;
    assign[category] = col;
  }
  return { columns, assign };
}
