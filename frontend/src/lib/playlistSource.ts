import { createContext, useContext } from "react";
import { useMatch, useParams } from "react-router-dom";

/** Where a Playlist view gets its data and where its links point. The same pages (constellation /
 *  spacemap / list) serve real playlists and, read-only, a collaborator's discography. */
/** A playlist view placed inside an article (@exomusica) names its source here, since it is not at a route of its own. */
export const PlaylistSourceContext = createContext<PlaylistSource | null>(null);

export interface PlaylistSource { slug: string | undefined; collab: boolean; dataUrl: string; mapPath: string; listPath: string; backPath: string | null }

export function usePlaylistSource(): PlaylistSource {
  const { slug } = useParams<{ slug: string }>();
  const collab = !!useMatch("/collaborator/:slug/*");
  const placed = useContext(PlaylistSourceContext);
  if (placed) return placed;
  return {
    slug,
    collab,
    dataUrl: slug ? (collab ? `/api/collaborators/${slug}/playlist` : `/api/playlists/${slug}`) : "",
    mapPath: collab ? `/collaborator/${slug}/spacemap` : `/playlist/${slug}`,
    listPath: collab ? `/collaborator/${slug}/list` : `/playlist/${slug}/list`,
    backPath: collab ? `/collaborator/${slug}` : null,
  };
}

/** Link target for a "playing from" label; discography pseudo-playlists are `collab-<slug>`. */
export function playlistHref(slug: string): string {
  return slug.startsWith("collab-") ? `/collaborator/${slug.slice(7)}/spacemap` : `/playlist/${slug}`;
}
