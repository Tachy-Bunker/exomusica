/** The article writer's guide to the embeds: videos (with width and full screen) and the live site buttons. Shown under the Markdown help in every article and study editor. */
export function EmbedGuide() {
  return (
    <details className="study-md-help" data-testid="embed-guide">
      <summary>Videos, sizes and site buttons</summary>
      <div className="embed-guide">
        <p>Each embed goes on its own line, with nothing else on it.</p>
        <dl>
          <dt><code>@video(https://youtu.be/…)</code></dt>
          <dd>A YouTube video. Readers accept YouTube's cookies once before it loads. Attaching a video file (the Image or File button, or dropping it in: .mp4, .mov, .mkv, .webm, .m4v) puts this line in for you. A .gif shows as a picture that animates, with the same width and full-screen options.</dd>

          <dt><code>@video(URL){"{w=60%}"}</code></dt>
          <dd>Sets the width, from 10% to 100% of the column (100% when you leave it out).</dd>

          <dt><code>@video(URL){"{expand}"}</code></dt>
          <dd>Shows a still. A reader presses it and the video fills the screen over a dimmed background. Clicking outside the video, or Escape, leaves the full screen, and the video keeps playing where it sits. A third video playing at once returns the oldest one to its still.</dd>

          <dt><code>@video(URL){"{w=50% expand}"}</code></dt>
          <dd>Both: the width of the still in the article, and full screen when pressed.</dd>

          <dt><code>@audio(https://…)</code></dt>
          <dd>A plain audio player for a recording (the Audio button writes it).</dd>

          <dt><code>{"{ui:donate}"}</code></dt>
          <dd>A live Donate button.</dd>
          <dt><code>{"{ui:notifications}"}</code></dt>
          <dd>The notification bell, with the same list the header opens.</dd>
          <dt><code>{"{ui:account}"}</code></dt>
          <dd>An Account button, or Log in for a visitor.</dd>
          <dt><code>{"{ui:messages}"}</code></dt>
          <dd>Private messages.</dd>
          <dt><code>{"{ui:log}"}</code></dt>
          <dd>The Log.</dd>
          <dt><code>{"{ui:members}"}</code></dt>
          <dd>The members list.</dd>
          <dt><code>{"{ui:telemetry}"}</code></dt>
          <dd>Telemetry.</dd>
        </dl>
        <p className="home-dim">A manual works well with the buttons written where a reader needs them: <code>{"{ui:account}"}</code> under "Your account", <code>{"{ui:donate}"}</code> at the end.</p>
      </div>
    </details>
  );
}
