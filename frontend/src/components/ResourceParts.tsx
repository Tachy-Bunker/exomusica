import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { playClip } from "../lib/clipPlayer";
import { formatTime, isVideoAddress, type ResourceItem } from "../lib/resources";
import { donateHref } from "../lib/siteActions";
import "./resources.css";

/** A picture or a video from a resource's gallery or cover (a link to the file, or an upload). */
export function ResourceMedia({ url, alt = "", className = "res-media" }: { url: string; alt?: string; className?: string }) {
  if (isVideoAddress(url)) return <video className={className} src={url} controls preload="none" />;
  return <img className={className} src={url} alt={alt} loading="lazy" decoding="async" />;
}

/** The short listen on a resource's card and page: a stretch of an Exomusica track (played by its timestamps), or an audio file / link. */
export function ResourcePreview({ item }: { item: ResourceItem }) {
  if (item.previewClip) {
    const c = item.previewClip;
    return (
      <div className="res-preview-clip" data-testid="res-preview-clip">
        <button type="button" className="btn" onClick={() => playClip({ url: c.url, start: c.start, end: c.end })} aria-label={`Play the preview of ${item.title}`}>
          Play the preview · {formatTime(c.start)}–{formatTime(c.end)}
        </button>
        <span className="home-dim">from “{c.title}”</span>
      </div>
    );
  }
  if (item.previewUrl) return <audio controls preload="none" src={item.previewUrl} className="xl-audio" aria-label={`Preview ${item.title}`} />;
  return null;
}

/** Donationware: free to use, with a line and a donate button for the maker. */
export function DonationLine({ item }: { item: ResourceItem }) {
  if (!item.donationware) return null;
  return (
    <div className="res-donation" data-testid="res-donation">
      <span className="home-dim">Donationware: free to download and use. If it helps you, a donation to its maker keeps it going.</span>
      <a className="btn" href={item.paypalUrl || donateHref(`Resource: ${item.title}`)} target="_blank" rel="noreferrer" data-testid="res-donate">Donate</a>
    </div>
  );
}

/** The unlock box of a paid resource: how to pay, then the code the artist (or the team) hands out. */
export function UnlockBox({ item, balance, signedIn, onUnlocked, onSpent }: { item: ResourceItem; balance: number | null; signedIn: boolean; onUnlocked: (fileUrl: string) => void; onSpent: (balance: number) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function redeem() {
    if (!code.trim()) return;
    setBusy(true); setError(null);
    try {
      const r = await api<{ fileUrl: string }>(`/api/sample-bank/${item.id}/redeem`, { method: "POST", body: JSON.stringify({ code }) });
      onUnlocked(r.fileUrl);
    } catch (e) { setError(e instanceof Error ? e.message : "That code didn't work."); } finally { setBusy(false); }
  }
  async function spend() {
    if (!item.pointsReward) return;
    setBusy(true); setError(null);
    try {
      const r = await api<{ fileUrl: string | null; balance: number }>(`/api/rewards/${item.pointsReward.id}/claim`, { method: "POST" });
      onSpent(r.balance);
      if (r.fileUrl) onUnlocked(r.fileUrl);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't use your points."); } finally { setBusy(false); }
  }
  const pr = item.pointsReward;
  const short = pr && balance !== null ? pr.cost - balance : 0;
  return (
    <div className="res-unlock" data-testid="res-unlock">
      <p className="home-dim res-pay-note">{item.payNote?.trim() || `This resource is paid${item.price ? ` (${item.price})` : ""}. Support its artist with a PayPal donation, then enter the code you are given.`}</p>
      <div className="xl-form-row">
        <a className="btn" href={item.paypalUrl || donateHref(`Sample bank: ${item.title}`)} target="_blank" rel="noreferrer" data-testid="res-paypal">Donate with PayPal{item.price ? ` · ${item.price}` : ""}</a>
        <input value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void redeem(); }} placeholder="Have a code?" aria-label={`Code for ${item.title}`} autoComplete="off" spellCheck={false} style={{ flex: "1 1 120px", minWidth: 0 }} data-testid="res-code" />
        <button className="btn btn-primary" disabled={busy || !code.trim()} onClick={() => void redeem()} data-testid="res-redeem">Unlock</button>
      </div>
      {pr && (
        <div className="xl-form-row res-points" data-testid="res-points">
          {signedIn ? (
            <>
              <button className="btn" disabled={busy || short > 0} onClick={() => void spend()} data-testid="res-spend">Unlock with {pr.cost} points</button>
              <span className="home-dim">{balance === null ? "" : short > 0 ? `you have ${balance}: ${short} more to go` : `you have ${balance}`} · <Link to="/rewards">your points</Link></span>
            </>
          ) : <span className="home-dim">Contributors can unlock this with {pr.cost} points. <Link to="/login">Log in</Link></span>}
        </div>
      )}
      {error && <p className="an-err" role="alert">{error}</p>}
    </div>
  );
}
