import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { HomeData } from "../lib/home";

// The front page's map of the collective: four sections in a loop round the collective's name. The loop reads clockwise:
// Soundbay (listen) talks to Telemetry, which studies in XenoLab, which makes things for the Workshop, which plays back in Soundbay.
// Each section lists its places as icons, so the structure reads from the picture; the words are only the section names and the verbs on the loop.

type Stats = HomeData["stats"];
type IconName = "play" | "disc" | "chat" | "spark" | "members" | "mail" | "diamond" | "log" | "book" | "tag" | "download" | "bolt";
interface Place { to: string; label: string; icon: IconName }
interface Section {
  key: string; name: string; to: string; color: string; glyph: IconName;
  /** Where the section sits on the loop, in degrees (screen clockwise from the right) and as a percentage of the square. */
  angle: number; x: number; y: number;
  /** The verb on the arc that leaves this section for the next one. */
  verb: string;
  places: Place[];
  stat: (s: Stats) => string | null;
}

const SECTIONS: Section[] = [
  { key: "soundbay", name: "Soundbay", to: "/soundbay", color: "#4fa8e0", glyph: "play", angle: 225, x: 18, y: 18, verb: "talk",
    places: [{ to: "/soundbay", label: "Listen", icon: "play" }, { to: "/releases", label: "Releases", icon: "disc" }],
    stat: (s) => `${s.tracks.toLocaleString()} tracks` },
  { key: "telemetry", name: "Telemetry", to: "/telemetry", color: "#a78bfa", glyph: "chat", angle: 315, x: 82, y: 18, verb: "study",
    places: [{ to: "/telemetry", label: "Chats", icon: "chat" }, { to: "/cult", label: "Exo-Events", icon: "spark" }, { to: "/members", label: "Members", icon: "members" }, { to: "/pms", label: "Messages", icon: "mail" }],
    stat: (s) => `${s.members.toLocaleString()} members` },
  { key: "xenolab", name: "XenoLab", to: "/xenolab", color: "#e2703f", glyph: "diamond", angle: 45, x: 82, y: 82, verb: "make",
    places: [{ to: "/xenolab", label: "Studies", icon: "diamond" }, { to: "/log", label: "Log", icon: "log" }, { to: "/glossary", label: "Glossary", icon: "book" }, { to: "/xenolab?tab=contribute", label: "Submit", icon: "bolt" }],
    stat: (s) => `${s.studies.toLocaleString()} studies` },
  { key: "workshop", name: "Workshop", to: "/workshop", color: "#e6c35c", glyph: "tag", angle: 135, x: 18, y: 82, verb: "play",
    places: [{ to: "/merch", label: "Merch", icon: "tag" }, { to: "/workshop", label: "Resources", icon: "download" }],
    stat: () => null },
];

/** The distance from the centre of the square to a section's centre (in % of its width). */
const RADIUS = Math.hypot(32, 32);
/** Degrees of an arc kept clear at each end, where the section's box is. */
const CLEAR_DEG = 23;

const rad = (deg: number) => (deg * Math.PI) / 180;
const onLoop = (deg: number) => ({ x: 50 + RADIUS * Math.cos(rad(deg)), y: 50 + RADIUS * Math.sin(rad(deg)) });

/** The arc from one section to the next, clockwise, with its arrowhead. */
function arcFrom(angle: number) {
  const a = onLoop(angle + CLEAR_DEG), b = onLoop(angle + 90 - CLEAR_DEG);
  const t = rad(angle + 90 - CLEAR_DEG);
  const tx = -Math.sin(t), ty = Math.cos(t), nx = -ty, ny = tx;
  const tip = { x: b.x + tx * 2.2, y: b.y + ty * 2.2 };
  const left = { x: b.x - tx * 0.8 + nx * 1.4, y: b.y - ty * 0.8 + ny * 1.4 };
  const right = { x: b.x - tx * 0.8 - nx * 1.4, y: b.y - ty * 0.8 - ny * 1.4 };
  const d = `M${a.x.toFixed(2)} ${a.y.toFixed(2)} A${RADIUS.toFixed(2)} ${RADIUS.toFixed(2)} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
  const head = [tip, left, right].map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
  return { d, head };
}

function MapIcon({ name }: { name: IconName }) {
  const common = { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, focusable: false };
  switch (name) {
    case "play": return <svg {...common}><path d="M5 3.2v9.6L13 8Z" fill="currentColor" /></svg>;
    case "disc": return <svg {...common}><circle cx="8" cy="8" r="6" /><circle cx="8" cy="8" r="1.6" fill="currentColor" /></svg>;
    case "chat": return <svg {...common}><path d="M2.5 3h11v7h-6l-3 2.5V10h-2Z" /></svg>;
    case "spark": return <svg {...common}><path d="M8 1.5l1.6 4.4 4.4 1.6-4.4 1.6L8 13.5 6.4 9.1 2 7.5l4.4-1.6Z" /></svg>;
    case "members": return <svg {...common}><circle cx="8" cy="5.5" r="2.6" /><path d="M3 14c.8-2.6 2.6-4 5-4s4.2 1.4 5 4" /></svg>;
    case "mail": return <svg {...common}><rect x="2" y="3.5" width="12" height="9" rx="1" /><path d="M2.5 4.5 8 9l5.5-4.5" /></svg>;
    case "diamond": return <svg {...common}><path d="M8 2 14 8 8 14 2 8Z" /></svg>;
    case "log": return <svg {...common}><path d="M3.5 4h9M3.5 8h9M3.5 12h5.5" /></svg>;
    case "book": return <svg {...common}><path d="M4 2.5h8v11H4Z" /><path d="M6.5 6h3" /></svg>;
    case "tag": return <svg {...common}><path d="M2 2.5h5.5L14 9l-5 5-6.5-6.5Z" /><circle cx="5" cy="5" r="0.9" fill="currentColor" /></svg>;
    case "download": return <svg {...common}><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13.5h10" /></svg>;
    case "bolt": return <svg {...common}><path d="M9 1.5 3.5 9h4l-1 5.5L12.5 7h-4Z" /></svg>;
  }
}

export function CollectiveMap({ stats }: { stats: Stats | null }) {
  return (
    <section className="cmap-section" aria-label="The collective and its sections" data-testid="collective-map" data-tour="stats">
      <div className="cmap">
        <svg className="cmap-arcs" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {SECTIONS.map((s) => {
            const arc = arcFrom(s.angle);
            return <g key={s.key}><path className="cmap-arc" d={arc.d} /><polygon className="cmap-head" points={arc.head} /></g>;
          })}
        </svg>
        {SECTIONS.map((s) => {
          const mid = onLoop(s.angle + 45);
          return <span key={`verb-${s.key}`} className="cmap-verb" style={{ left: `${mid.x}%`, top: `${mid.y}%` }}>{s.verb}</span>;
        })}
        <div className="cmap-core">
          <span className="cmap-core-name">Exomusica</span>
          <span className="cmap-core-sub">one collective</span>
        </div>
        {SECTIONS.map((s) => {
          const stat = stats ? s.stat(stats) : null;
          return (
            <section key={s.key} className="cmap-node" style={{ left: `${s.x}%`, top: `${s.y}%`, ["--nc" as string]: s.color } as CSSProperties} aria-label={s.name} data-testid={`cmap-${s.key}`}>
              <Link to={s.to} className="cmap-main">
                <span className="cmap-glyph"><MapIcon name={s.glyph} /></span>
                <span className="cmap-name">{s.name}</span>
                {stat && <span className="cmap-stat">{stat}</span>}
              </Link>
              <ul className="cmap-acts">
                {s.places.map((p) => (
                  <li key={p.to + p.label}>
                    <Link to={p.to} className="cmap-act" title={p.label} aria-label={p.label}><MapIcon name={p.icon} /></Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
