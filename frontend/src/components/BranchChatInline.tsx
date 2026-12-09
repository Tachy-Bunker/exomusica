import { useState } from "react";
import { ChannelPage } from "../pages/ChannelPage";

/** A branch's chat, under the album on a phone: a bar that opens the chat in place. (On a desktop the Discussion has it.) */
export function BranchChatInline({ channelSlug, name }: { channelSlug: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="bchat-inline" aria-label={`Chat: ${name}`} data-testid="branch-chat-inline">
      <button type="button" className="btn bchat-head" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "Hide the chat" : `Chat · ${name}`}
      </button>
      {open && <div className="bchat-body"><ChannelPage channelSlug={channelSlug} fillHeight /></div>}
    </section>
  );
}
