import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BranchIndexList } from "../components/BranchIndexList";
import { CollaboratorIndexList } from "../components/CollaboratorIndexList";
import { api } from "../lib/api";
import { loadPosts, loadStudies, loadWikiPages, useLoaded } from "../lib/hubs";
import { useAuth } from "../lib/auth";
import { renderArticle } from "../components/ArticleView";
import { RandomFragment } from "../components/Resurface";
import { LogTree } from "../components/LogTree";
import { useContentScaleStore } from "../lib/contentScaleStore";
import { useCustomFont, type FontInfo } from "../lib/useCustomFont";
import { useIsDesktop } from "../lib/useIsDesktop";
import { buildGlossary, useGlossaryData } from "../lib/glossary";
import { useTrailStore } from "../lib/trailStore";
import { hrefOf } from "../lib/atlas";
import { ArticleCredits, type CreditEntry } from "../components/ArticleCredits";
import { AlbumReleaseCard } from "../components/AlbumReleaseCard";

interface WikiFull { id: number; slug: string; title: string; contentMarkdown: string; font: FontInfo | null; credits?: CreditEntry[]; albumRelease?: { id: number; slug: string; title: string; coverArtUrl: string | null } | null }
interface PostFull { id: number; slug: string; title: string; publishedAt: string; contentMarkdown: string; font: FontInfo | null; credits?: CreditEntry[] }

function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sent" | "error">("idle");
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/api/newsletter/subscribe", { method: "POST", body: JSON.stringify({ email }) });
      setStatus("sent");
    } catch {
      setStatus("error");
    }
  }
  if (status === "sent") return <p style={{ color: "var(--text-dim)" }}>Subscribed - you're on the list.</p>;
  return (
    <form onSubmit={submit} style={{ display: "flex", gap: "0.5rem", maxWidth: 360, flexWrap: "wrap" }}>
      <input type="email" required placeholder="you@example.com" aria-label="Email for the newsletter" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button className="btn btn-primary" type="submit">Subscribe</button>
      {status === "error" && <span style={{ color: "var(--accent-danger)" }}>Couldn't subscribe.</span>}
    </form>
  );
}

/**
 * The Log: the wiki's pages and the news in one explorer. News is a folder of posts; wiki pages nest to any depth.
 * Addresses are unchanged (/wiki/<page>, /news, /news/<post>), so every existing link keeps working.
 */
export function LogPage({ logPath, onRead }: { logPath: string; onRead: (path: string) => void }) {
  const slug = logPath.split("/")[2];
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const scale = useContentScaleStore((s) => (isDesktop ? s.desktop : s.mobile));
  const isNews = logPath.startsWith("/news");
  const { data: pages } = useLoaded(loadWikiPages);
  const { data: posts } = useLoaded(loadPosts);
  const { data: studies } = useLoaded(loadStudies);
  const { user } = useAuth();
  const glossaryData = useGlossaryData();
  const glossary = useMemo(() => buildGlossary(glossaryData), [glossaryData]);
  const [page, setPage] = useState<WikiFull | null>(null);
  const [post, setPost] = useState<PostFull | null>(null);
  const font = useCustomFont((isNews ? post : page)?.font);
  const go = (to: string) => {
    if (/^\/(?:wiki|news)(?:\/|$)/.test(to)) onRead(to);
    else navigate(to);
  };

  // The Log records the page itself as soon as it loads, so a study opened from here always knows where it came from.
  // (AtlasShell records visits too, but only after an async lookup, which can miss child articles.)
  const visit = useTrailStore((s) => s.visit);
  useEffect(() => {
    if (isNews && post) visit({ type: "news", id: post.slug, title: post.title, href: hrefOf("news", post.slug), image: null });
    else if (!isNews && page) visit({ type: "wiki", id: page.slug, title: page.title, href: hrefOf("wiki", page.slug), image: null });
  }, [isNews, post, page]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { // /wiki on its own opens the site's default page, as it always has
    if (isNews || slug) return;
    let active = true;
    api<{ defaultWikiPage: { slug: string } | null }>("/api/site-settings").then((s) => {
      if (active && s.defaultWikiPage) onRead(`/wiki/${s.defaultWikiPage.slug}`);
    }).catch(() => {});
    return () => { active = false; };
  }, [isNews, slug, onRead]);
  useEffect(() => {
    setPage(null);
    let active = true;
    if (!isNews && slug) api<WikiFull>(`/api/wiki/${slug}`).then((row) => { if (active) setPage(row); }).catch(() => {});
    return () => { active = false; };
  }, [isNews, slug]);
  useEffect(() => {
    setPost(null);
    let active = true;
    if (isNews && slug) api<PostFull>(`/api/blog/${slug}`).then((row) => { if (active) setPost(row); }).catch(() => {});
    return () => { active = false; };
  }, [isNews, slug]);

  const total = (pages?.length ?? 0) + (posts?.length ?? 0) + (studies?.length ?? 0);
  const logCurrent = { kind: isNews ? "news" as const : "page" as const, slug };

  const latest = (posts ?? []).slice(0, 3);
  const content = (
    <div style={{ fontFamily: font, fontSize: `${scale}rem` }} data-testid="log-content">
      {isNews && !slug && (
        <>
          <h1>News</h1>
          <NewsletterForm />
          <div className="log-posts">
            {posts && posts.length === 0 && <p className="home-dim">Nothing published yet.</p>}
            {(posts ?? []).map((p) => (
              <Link key={p.id} to={`/news/${p.slug}`} className="log-post">
                <h2>{p.title}</h2>
                <p className="mono home-dim">{new Date(p.publishedAt).toLocaleDateString()}</p>
              </Link>
            ))}
          </div>
        </>
      )}
      {isNews && slug && (
        <>
          <Link to="/news" className="home-dim">← News</Link>
          {!post ? <p>Loading…</p> : (
            <>
              <h1>{post.title}</h1>
              <p className="mono home-dim">{new Date(post.publishedAt).toLocaleDateString()}</p>
              {user?.isAdmin && <p><Link className="home-dim" to={`/admin/blog?edit=${post.slug}`} data-testid="log-edit">Edit this post</Link></p>}
              {renderArticle(post.contentMarkdown, go, glossary)}<ArticleCredits credits={post.credits} />
            </>
          )}
        </>
      )}
      {!isNews && !slug && (
        <>
          <h1>Log</h1>
          <p className="home-dim">The wiki and the news, in one place. Pick a page from the list{isDesktop ? "" : " above"}.</p>
          <RandomFragment />
          {(studies ?? []).length > 0 && (
            <>
              <h2 className="home-h2" style={{ marginTop: "1.5rem" }}>Recent studies</h2>
              <div className="log-posts">{(studies ?? []).slice(0, 3).map((st) => <Link key={st.slug} to={`/study/${st.slug}`} className="log-post"><h2>{st.title}</h2><p className="mono home-dim">{st.owner ? `${st.owner} · ` : ""}{st.updatedAt ? new Date(st.updatedAt).toLocaleDateString() : ""}</p></Link>)}</div>
            </>
          )}
          {latest.length > 0 && (
            <>
              <h2 className="home-h2" style={{ marginTop: "1.5rem" }}>Latest news</h2>
              <div className="log-posts">{latest.map((p) => <Link key={p.id} to={`/news/${p.slug}`} className="log-post"><h2>{p.title}</h2><p className="mono home-dim">{new Date(p.publishedAt).toLocaleDateString()}</p></Link>)}</div>
            </>
          )}
        </>
      )}
      {!isNews && slug && (
        !page ? <p>Loading…</p>
        : page.contentMarkdown.trim() === "@branch-index" ? <BranchIndexList />
        : page.contentMarkdown.trim() === "@collaborator-index" ? <CollaboratorIndexList />
        : <>
            {/* An Album Release shows its album (the album carries its own title); any other page starts with its title. */}
            {page.albumRelease ? <AlbumReleaseCard slug={page.albumRelease.slug} /> : <h1>{page.title}</h1>}
            {user?.isAdmin && <p><Link className="home-dim" to={`/admin/wiki?edit=${page.slug}`} data-testid="log-edit">Edit this page</Link></p>}
            {renderArticle(page.contentMarkdown, go, glossary)}<ArticleCredits credits={page.credits} />
          </>
      )}
    </div>
  );

  return (
    <div data-testid="log-page" onClickCapture={(event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const href = (event.target as Element).closest("a")?.getAttribute("href");
      if (!href || !/^\/(?:wiki|news)(?:\/|$)/.test(href)) return;
      event.preventDefault();
      event.stopPropagation();
      onRead(href);
    }}>
      <details className="log-browse" open={!slug}>
        <summary>Browse the Log <span className="home-dim">({total} articles)</span></summary>
        <LogTree current={logCurrent} embedded />
      </details>
      {content}
    </div>
  );
}
