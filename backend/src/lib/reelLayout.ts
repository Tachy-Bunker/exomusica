/** The telemetry tree's layout (how many columns, and the column of each category), checked before it is stored. */
export interface ReelLayoutInput { columns: 2 | 3; assign: Record<string, number>; categoryOrder?: string[]; topicOrder?: string[] }

export function cleanReelLayout(v: unknown): ReelLayoutInput | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { columns?: unknown; assign?: unknown; categoryOrder?: unknown; topicOrder?: unknown };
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
  const cleanOrder = (order: unknown, limit: number) => Array.isArray(order) && order.length <= limit &&
    order.every((item) => typeof item === "string" && item.length > 0 && item.length <= 160)
    ? [...new Set<string>(order)] : undefined;
  const categoryOrder = cleanOrder(o.categoryOrder, 60), topicOrder = cleanOrder(o.topicOrder, 600);
  if ((o.categoryOrder !== undefined && !categoryOrder) || (o.topicOrder !== undefined && !topicOrder)) return null;
  return { columns, assign, ...(categoryOrder ? { categoryOrder } : {}), ...(topicOrder ? { topicOrder } : {}) };
}
