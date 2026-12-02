import type { ReactNode } from "react";
import { useAudioStore } from "../lib/audioStore";
import { stopClip } from "../lib/clipPlayer";
import { renderMarkdown } from "../lib/markdown";
import type { GlossaryIndex } from "../lib/glossary";
import { StudyFile } from "./StudyFile";
import { ArticleEmbed } from "./ArticleEmbed";
import { ArticleExo } from "./ArticleExo";

/** A plain player (nothing downloads until play is pressed). It pauses the site's music, like the study reader's. */
function ArticleAudio({ url }: { url: string }) {
  return (
    <div className="audio-reader">
      <audio
        controls
        preload="none"
        src={url}
        onPlay={() => { stopClip(); const m = useAudioStore.getState(); if (m.isPlaying) m.toggle(); }}
      />
    </div>
  );
}

export const articleAudio = (url: string): ReactNode => <ArticleAudio url={url} />;
export const articleFile = (url: string, label: string | undefined): ReactNode => <StudyFile url={url} label={label} info={null} />;
export const articleEmbed = (url: string): ReactNode => <ArticleEmbed url={url} />;
export const articleExo = (kind: string, name: string | undefined, attrs: string | undefined): ReactNode => <ArticleExo kind={kind} name={name} attrs={attrs} />;

/** How a news post, wiki page or resource is drawn for readers: the renderer studies use, and the one the article editor previews with. */
export function renderArticle(markdown: string, onNavigate: (path: string) => void, glossary?: GlossaryIndex | null): ReactNode {
  return renderMarkdown(markdown, onNavigate, { extended: true, glossary, audio: articleAudio, images: { editable: false }, file: articleFile, embed: articleEmbed, exo: articleExo });
}
