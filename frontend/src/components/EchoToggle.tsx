import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { useToastStore } from "../lib/toastStore";

/** Admin only, in a chat message's menu: put this message into Echo (the homepage cycles through the pool), or take it out. */
export function EchoToggle({ messageId, onDone }: { messageId: number; onDone: () => void }) {
  const [inEcho, setInEcho] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    api<number[]>("/api/admin/echo/message-ids").then((ids) => on && setInEcho(ids.includes(messageId))).catch(() => on && setInEcho(null));
    return () => { on = false; };
  }, [messageId]);
  if (inEcho === null) return null;

  async function toggle() {
    setBusy(true);
    try {
      if (inEcho) {
        await api(`/api/admin/echo/by-message/${messageId}`, { method: "DELETE" });
        setInEcho(false);
        useToastStore.getState().showToast("Taken out of Echo");
      } else {
        await api("/api/admin/echo", { method: "POST", body: JSON.stringify({ messageId }) });
        setInEcho(true);
        useToastStore.getState().showToast("Added to Echo");
      }
      onDone();
    } catch (err) {
      useToastStore.getState().showToast(err instanceof ApiError ? err.message : "Couldn't change Echo");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button className="btn" style={{ width: "100%", textAlign: "left" }} disabled={busy} onClick={() => void toggle()} data-testid="echo-toggle">
      {inEcho ? "Remove from Echo" : "Add to Echo"}
    </button>
  );
}
