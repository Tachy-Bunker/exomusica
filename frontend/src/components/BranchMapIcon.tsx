export function BranchMapIcon({ size = 22 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" aria-hidden="true">
    <path d="M10 12c-2-4-7-2-6-7m8 5c0-3 3-4 3-7m-1 8c5 1 4-5 7-5m-6 7c1 4 5 2 6 6M11 14c-2 2 0 5-5 6" />
    <circle cx="12" cy="12" r="2.45" />
    <ellipse cx="12" cy="12" rx="4.3" ry="1.85" transform="rotate(-24 12 12)" />
    <circle cx="4" cy="5" r=".7" fill="currentColor" /><circle cx="15" cy="3" r=".7" fill="currentColor" />
    <circle cx="21" cy="6" r=".7" fill="currentColor" /><circle cx="21" cy="19" r=".7" fill="currentColor" /><circle cx="6" cy="20" r=".7" fill="currentColor" />
  </svg>;
}
