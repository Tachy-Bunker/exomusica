import { useEffect } from "react";
import { useComposerKeys } from "../lib/composerKeys";

/** Right-click on the Send button (a desktop): what Ctrl+Enter means in the composer. */
export function SendKeyMenu({ onClose }: { onClose: () => void }) {
  const ctrlEnter = useComposerKeys((s) => s.ctrlEnter);
  const setCtrlEnter = useComposerKeys((s) => s.setCtrlEnter);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const away = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.(".send-keys")) onClose(); };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", away, true);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("pointerdown", away, true); };
  }, [onClose]);
  return (
    <div className="send-keys" role="radiogroup" aria-label="What Ctrl+Enter means" data-testid="send-keys">
      <p className="send-keys-h">Ctrl+Enter means</p>
      <label><input type="radio" name="ctrl-enter" checked={ctrlEnter === "line"} onChange={() => setCtrlEnter("line")} /> Line return <span className="home-dim">(Enter sends)</span></label>
      <label><input type="radio" name="ctrl-enter" checked={ctrlEnter === "send"} onChange={() => setCtrlEnter("send")} /> Send message <span className="home-dim">(Enter makes a line return)</span></label>
    </div>
  );
}
