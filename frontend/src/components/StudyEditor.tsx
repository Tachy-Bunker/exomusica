import { useDeferredValue, useEffect, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { renderInlineMarkdown, renderMarkdown } from "../lib/markdown";
import { EmbedGuide } from "./EmbedGuide";
import { insertFigureBlock, insertMarker, snapDroppedBlock, snapDroppedMarker, sourceOffsetForPreviewWord, wordAtPoint } from "../lib/footnotes";
import { useFigures, type FigureChart } from "./StudyFigure";
import { extractHeadings, figureBlockOffsets, type Heading } from "../lib/outline";
import { mapScroll, normalizeAnchors, textareaOffsetTop, type Anchor } from "../lib/scrollSync";
import { useToastStore } from "../lib/toastStore";
import { parseClip, stripClip } from "../lib/clips";
import { alignmentAt, indent, setAlignment, type Align } from "../lib/textEdit";
import { imageLine, replaceLine, setImageAttrs, uploadingFileLine, uploadingLine } from "../lib/images";
import { isImageFile } from "../lib/fileKinds";
import type { UploadedStudyFile } from "../lib/uploadAttachment";

const NOTE_MIME = "application/x-exo-note";
const FIGURE_MIME = "application/x-exo-fig";
const HIGHLIGHT_NAME = "exo-drop-word";

// The CSS Custom Highlight API paints a range of text without touching the
// DOM - exactly what "light up the word under the dragged note" needs.
// Where it's unsupported the drop still works, just without the hover glow.
function setHighlight(range: Range | null) {
  const registry = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
  const HighlightCtor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (!registry || !HighlightCtor) return;
  if (range) registry.set(HIGHLIGHT_NAME, new HighlightCtor(range));
  else registry.delete(HIGHLIGHT_NAME);
}

function isNoteDrag(e: DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes(NOTE_MIME);
}
function isFigureDrag(e: DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes(FIGURE_MIME);
}

function commonPrefixLength(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

type Format = "bold" | "italic" | "code" | "codeblock" | "link" | "h2" | "h3" | "ul" | "ol" | "quote";

interface Props {
  body: string;
  onBodyChange: (next: string) => void;
  notes: { id: number; text: string }[];
  charts: FigureChart[];
  /** Draws an @audio(url) block (waveform and clip tools). */
  renderAudio: (url: string) => ReactNode;
  /** Uploads a file into this study (so the server can clean it up with the study). */
  uploadFile: (blob: Blob, filename: string) => Promise<string>;
  /** The same upload, returning the file's name, type and size too (for pictures and attachments). */
  uploadFileInfo: (blob: Blob, filename: string) => Promise<UploadedStudyFile>;
  /** Draws an @file(...) line as a file card. */
  renderFile: (url: string, label: string | undefined) => ReactNode;
  /** Optional: draws @embed(url) and @exomusica(kind:ref) lines in the live preview (articles pass these; studies don't use them). */
  renderEmbed?: (url: string) => ReactNode;
  renderExo?: (kind: string, ref: string | undefined, attrs: string | undefined) => ReactNode;
  onAddNote: (text: string) => Promise<void>;
  onNavigate: (path: string) => void;
  /** News and wiki articles have no footnote notes: the notes tray is left out. */
  hideNotes?: boolean;
}

const ALIGN_GLYPH: Record<Align, string> = { left: "⇤", center: "↔", right: "⇥" };
const hasFiles = (e: { dataTransfer: DataTransfer | null }) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
const altFor = (f: File) => f.name.replace(/\.[^.]+$/, "").replace(/[\[\]\n]/g, " ").trim() || "image";

export function StudyEditor({ body, onBodyChange, notes, charts, renderAudio, uploadFile, uploadFileInfo, renderFile, renderEmbed, renderExo, onAddNote, onNavigate, hideNotes = false }: Props) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  // The latest text, kept current even between renders: uploads finish at unpredictable moments and must edit what is there NOW.
  const bodyRef = useRef(body);
  useEffect(() => {
    bodyRef.current = body;
  }, [body]);
  const commit = (next: string) => {
    bodyRef.current = next;
    onBodyChange(next);
  };
  const uploadSeq = useRef(0);
  const [uploads, setUploads] = useState(0);
  const tabEscape = useRef(false); // Esc was just pressed, so the next Tab moves on instead of indenting
  const imageInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [alignActive, setAlignActive] = useState<Align>("left");
  const previewRef = useRef<HTMLDivElement>(null);
  const deferredBody = useDeferredValue(body); // keeps typing snappy on slow devices; the preview catches up
  const [armed, setArmed] = useState<number | null>(null);
  const [newNote, setNewNote] = useState("");
  const [audioOpen, setAudioOpen] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const pendingDrop = useRef<{ marker: string; before: string; block?: boolean } | null>(null);
  const noteTexts = notes.map((n) => n.text); // full text, so footnotes know which notes carry a clip
  const figures = useFigures(charts);
  const headings = extractHeadings(deferredBody);
  const [syncScroll, setSyncScroll] = useState(true);
  const anchorsRef = useRef<Anchor[] | null>(null);
  // When we scroll one pane ourselves, ignore the scroll event that causes in it (and only it).
  const ignoreScroll = useRef<{ pane: "ta" | "pv"; until: number }>({ pane: "ta", until: 0 });

  useEffect(() => () => setHighlight(null), []);
  // Landmark positions are measured lazily (on the next scroll), not on every keystroke - measuring
  // lays text out, which is the sort of work a weak device shouldn't do while you type.
  useEffect(() => {
    anchorsRef.current = null;
  }, [deferredBody, charts]);
  useEffect(() => {
    const invalidate = () => (anchorsRef.current = null);
    window.addEventListener("resize", invalidate);
    return () => window.removeEventListener("resize", invalidate);
  }, []);

  function getAnchors(): Anchor[] {
    if (anchorsRef.current) return anchorsRef.current;
    const ta = taRef.current;
    const pv = previewRef.current;
    if (!ta || !pv) return [];
    const taPad = parseFloat(getComputedStyle(ta).paddingTop) || 0;
    const pvPad = parseFloat(getComputedStyle(pv).paddingTop) || 0;
    const pvTop = pv.getBoundingClientRect().top;
    const list: Anchor[] = [{ a: 0, b: 0 }];
    const add = (sourceIndex: number, el: Element | null) => {
      if (!el) return;
      list.push({ a: textareaOffsetTop(ta, sourceIndex) - taPad, b: el.getBoundingClientRect().top - pvTop + pv.scrollTop - pvPad });
    };
    for (const h of extractHeadings(deferredBody)) add(h.index, pv.querySelector(`#sec-${h.ordinal}`));
    for (const f of figureBlockOffsets(deferredBody)) add(f.index, pv.querySelector(`#${f.kind}-${f.n}`));
    list.push({ a: Math.max(0, ta.scrollHeight - ta.clientHeight), b: Math.max(0, pv.scrollHeight - pv.clientHeight) });
    anchorsRef.current = normalizeAnchors(list);
    return anchorsRef.current;
  }

  function onPaneScroll(from: "ta" | "pv") {
    if (!syncScroll) return;
    const ign = ignoreScroll.current;
    if (ign.pane === from && performance.now() < ign.until) return;
    const ta = taRef.current;
    const pv = previewRef.current;
    if (!ta || !pv) return;
    const target = from === "ta" ? pv : ta;
    ignoreScroll.current = { pane: from === "ta" ? "pv" : "ta", until: performance.now() + 100 };
    target.scrollTop = mapScroll(from === "ta" ? ta.scrollTop : pv.scrollTop, getAnchors(), from === "ta" ? "a" : "b");
  }

  function jumpToHeading(h: Heading) {
    const ta = taRef.current;
    const pv = previewRef.current;
    ignoreScroll.current = { pane: "ta", until: performance.now() + 150 };
    if (ta) {
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(h.index, h.index);
      ta.scrollTop = Math.max(0, textareaOffsetTop(ta, h.index) - (parseFloat(getComputedStyle(ta).paddingTop) || 0));
    }
    const el = pv?.querySelector(`#sec-${h.ordinal}`);
    if (pv && el) {
      ignoreScroll.current = { pane: "pv", until: performance.now() + 150 };
      pv.scrollTop = el.getBoundingClientRect().top - pv.getBoundingClientRect().top + pv.scrollTop - (parseFloat(getComputedStyle(pv).paddingTop) || 0);
    }
  }

  useEffect(() => {
    if (armed === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setArmed(null);
        setHighlight(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [armed]);

  function toast(message: string) {
    useToastStore.getState().showToast(message);
  }

  // -------------------------------- placing notes and figures at a word
  /** Source offset just after the preview word under (x, y), with a toast explaining any failure. */
  function dropOffset(x: number, y: number): number | null {
    const root = previewRef.current;
    if (!root) return null;
    if (deferredBody !== body) {
      toast("The preview is still updating - try again in a moment");
      return null;
    }
    const hit = wordAtPoint(root, x, y);
    if (!hit) {
      toast("Drop it right on a word");
      return null;
    }
    const offset = sourceOffsetForPreviewWord(root, body, hit.token);
    if (offset === null) {
      toast("Couldn't match that word back to the text - try dropping it in the writing box instead");
      return null;
    }
    return offset;
  }

  function placeNote(n: number, x: number, y: number): boolean {
    const offset = dropOffset(x, y);
    if (offset === null) return false;
    onBodyChange(insertMarker(body, offset, n));
    return true;
  }

  function placeFigure(token: string, x: number, y: number): boolean {
    const offset = dropOffset(x, y);
    if (offset === null) return false;
    onBodyChange(insertFigureBlock(body, offset, token)); // the figure goes after the paragraph the word is in
    return true;
  }

  function insertFigureAtCaret(token: string) {
    const ta = taRef.current;
    const offset = ta ? ta.selectionEnd : body.length;
    const next = insertFigureBlock(body, offset, token);
    const caret = next.indexOf(token, Math.max(0, offset - 1)) + token.length;
    onBodyChange(next);
    requestAnimationFrame(() => {
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(caret, caret);
    });
  }

  function updateHover(x: number, y: number) {
    const root = previewRef.current;
    setHighlight(root ? (wordAtPoint(root, x, y)?.range ?? null) : null);
  }

  // ------------------------------------------------------------ textarea
  function handleTextareaChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const next = e.target.value;
    const pending = pendingDrop.current;
    pendingDrop.current = null;
    if (pending) {
      // A note was just dropped here natively, at whatever caret position
      // was under the pointer - nudge it to the end of that word.
      const snapped = pending.block ? snapDroppedBlock(pending.before, next, pending.marker) : snapDroppedMarker(pending.before, next, pending.marker);
      if (snapped !== null && snapped !== next) {
        const ta = taRef.current;
        const scrollTop = ta?.scrollTop ?? 0;
        const caret = pending.block ? snapped.indexOf(pending.marker, Math.max(0, commonPrefixLength(pending.before, snapped) - 1)) + pending.marker.length : commonPrefixLength(pending.before, snapped) + pending.marker.length;
        onBodyChange(snapped);
        requestAnimationFrame(() => {
          if (!ta) return;
          ta.scrollTop = scrollTop;
          ta.setSelectionRange(caret, caret);
        });
        return;
      }
    }
    onBodyChange(next);
  }

  // ------------------------------------------------------- pictures and files
  /** Puts a block of text at the cursor on its own lines (like a figure), against the CURRENT text. */
  function insertBlock(token: string) {
    const ta = taRef.current;
    const offset = ta ? ta.selectionEnd : bodyRef.current.length;
    const next = insertFigureBlock(bodyRef.current, offset, token);
    const caret = next.indexOf(token, Math.max(0, offset - 1)) + token.length;
    commit(next);
    requestAnimationFrame(() => {
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(caret, caret);
    });
  }

  /** Adds pictures (shown in the text) and any other files (shown as downloadable cards). A stand-in line appears at once and is settled as each upload finishes. */
  async function attach(files: File[]) {
    const list = files.slice(0, 20);
    if (list.length === 0) return;
    // A GIF or a video file becomes a @video line (a player, scalable, optionally expandable); other pictures stay images.
    const videoLike = (f: File) => /\.(mov|mp4|mkv|webm|m4v|gif)$/i.test(f.name) || f.type.startsWith("video/");
    const items = list.map((f) => ({ f, id: ++uploadSeq.current, image: isImageFile(f) && !/\.gif$/i.test(f.name), video: videoLike(f) }));
    const standIn = (it: (typeof items)[number]) => (it.image ? uploadingLine(it.id) : uploadingFileLine(it.id, it.f.name || "file"));
    insertBlock(items.map(standIn).join("\n\n"));
    setUploads((n) => n + items.length);
    await Promise.all(
      items.map(async (it) => {
        try {
          const info = await uploadFileInfo(it.f, it.f.name || (it.image ? "pasted-image.png" : "file"));
          commit(replaceLine(bodyRef.current, standIn(it), it.image ? imageLine(altFor(it.f), info.url) : it.video ? `@video(${info.url})` : `@file(${info.url})`));
        } catch (e) {
          commit(replaceLine(bodyRef.current, standIn(it), null));
          toast(`${it.f.name || "That file"} couldn't be added: ${e instanceof Error ? e.message : "upload failed"}`);
        } finally {
          setUploads((n) => n - 1);
        }
      }),
    );
  }

  // a file dropped slightly off target would otherwise make the browser leave the page and open it, losing what was being written
  useEffect(() => {
    const stop = (e: globalThis.DragEvent) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault();
    };
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);

  function applyAlign(a: Align) {
    const ta = taRef.current;
    if (!ta) return;
    const edit = setAlignment(bodyRef.current, ta.selectionStart, ta.selectionEnd, a);
    const scrollTop = ta.scrollTop;
    commit(edit.text);
    setAlignActive(a);
    requestAnimationFrame(() => {
      ta.focus();
      ta.scrollTop = scrollTop;
      ta.setSelectionRange(edit.start, edit.end);
    });
  }

  // ------------------------------------------------------------- toolbar
  function applyFormat(format: Format) {
    const ta = taRef.current;
    if (!ta) return;
    const v = body;
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const selected = v.slice(s, e);
    let next = v;
    let selStart = s;
    let selEnd = e;

    const wrap = (pre: string, post: string, placeholder: string) => {
      const inner = selected || placeholder;
      next = v.slice(0, s) + pre + inner + post + v.slice(e);
      selStart = s + pre.length;
      selEnd = selStart + inner.length;
    };
    const mapLines = (fn: (line: string, i: number) => string) => {
      const ls = s === 0 ? 0 : v.lastIndexOf("\n", s - 1) + 1;
      const nl = v.indexOf("\n", e);
      const le = nl === -1 ? v.length : nl;
      const out = v.slice(ls, le).split("\n").map(fn).join("\n");
      next = v.slice(0, ls) + out + v.slice(le);
      selStart = ls;
      selEnd = ls + out.length;
    };
    const togglePrefix = (prefix: string, stripExisting?: RegExp) => (line: string, _i: number, all: string[]) => {
      void _i;
      void all;
      return line.startsWith(prefix) ? line.slice(prefix.length) : prefix + (stripExisting ? line.replace(stripExisting, "") : line);
    };

    switch (format) {
      case "bold":
        wrap("**", "**", "bold text");
        break;
      case "italic":
        wrap("*", "*", "italic text");
        break;
      case "code":
        wrap("`", "`", "code");
        break;
      case "codeblock":
        wrap("```\n", "\n```", "code");
        break;
      case "link": {
        const text = selected || "link text";
        const url = "https://";
        next = v.slice(0, s) + `[${text}](${url})` + v.slice(e);
        selStart = s + text.length + 3;
        selEnd = selStart + url.length;
        break;
      }
      case "h2":
        mapLines((l) => (l.startsWith("## ") ? l.slice(3) : "## " + l.replace(/^#{1,3}\s/, "")));
        break;
      case "h3":
        mapLines((l) => (l.startsWith("### ") ? l.slice(4) : "### " + l.replace(/^#{1,3}\s/, "")));
        break;
      case "ul":
        mapLines((l) => togglePrefix("- ")(l, 0, []));
        break;
      case "quote":
        mapLines((l) => togglePrefix("> ")(l, 0, []));
        break;
      case "ol":
        mapLines((l, i) => (/^\d+[.)]\s/.test(l) ? l.replace(/^\d+[.)]\s/, "") : `${i + 1}. ${l}`));
        break;
    }
    const scrollTop = ta.scrollTop;
    onBodyChange(next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.scrollTop = scrollTop;
      ta.setSelectionRange(selStart, selEnd);
    });
  }

  function handleTextareaKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape") {
      tabEscape.current = true; // Esc, then Tab, moves focus on: a writing box that traps the keyboard would be a trap
      return;
    }
    if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (tabEscape.current) {
        tabEscape.current = false;
        return;
      }
      const ta = taRef.current;
      if (!ta) return;
      e.preventDefault();
      const edit = indent(bodyRef.current, ta.selectionStart, ta.selectionEnd, e.shiftKey);
      const scrollTop = ta.scrollTop;
      commit(edit.text);
      requestAnimationFrame(() => {
        ta.scrollTop = scrollTop;
        ta.setSelectionRange(edit.start, edit.end);
      });
      return;
    }
    if (e.key !== "Shift") tabEscape.current = false;
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const map: Record<string, Format> = { b: "bold", i: "italic", k: "link" };
    const format = map[e.key.toLowerCase()];
    if (format) {
      e.preventDefault();
      applyFormat(format);
    }
  }

  function insertAudio(url: string) {
    const clean = url.trim();
    if (!/^(\/|https?:\/\/)\S+$/.test(clean)) {
      toast("Enter a link starting with https:// (or upload a file)");
      return;
    }
    insertFigureAtCaret(`@audio(${clean})`);
    setAudioUrl("");
    setAudioOpen(false);
  }

  async function uploadAndInsertAudio(file: File) {
    setUploadingAudio(true);
    try {
      insertAudio(await uploadFile(file, file.name));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploadingAudio(false);
    }
  }

  async function submitNote() {
    const text = newNote.trim();
    if (!text) return;
    await onAddNote(text);
    setNewNote("");
  }

  const tools: { format: Format; label: React.ReactNode; title: string }[] = [
    { format: "bold", label: <b>B</b>, title: "Bold (Ctrl+B)" },
    { format: "italic", label: <i>I</i>, title: "Italic (Ctrl+I)" },
    { format: "h2", label: "H2", title: "Heading" },
    { format: "h3", label: "H3", title: "Subheading" },
    { format: "link", label: "🔗", title: "Link (Ctrl+K)" },
    { format: "ul", label: "•", title: "Bullet list" },
    { format: "ol", label: "1.", title: "Numbered list" },
    { format: "quote", label: "❝", title: "Quote" },
    { format: "code", label: "<>", title: "Inline code" },
    { format: "codeblock", label: "{ }", title: "Code block" },
  ];

  return (
    <div className="study-editor">
      {/* pinned under the nav on desktop, so a note or figure can be dragged to a word however far down the paper it is */}
      <div className="study-trays">
      {!hideNotes && <div className="study-notes-tray">
        <span className="study-tray-label">Notes</span>
        {notes.length === 0 && <span className="study-tray-empty">Add a note, then drag its [n] onto a word in the preview.</span>}
        {notes.map((n, i) => (
          <span
            key={n.id}
            role="button"
            tabIndex={0}
            draggable
            className={`note-chip${armed === i + 1 ? " armed" : ""}`}
            title={`${stripClip(n.text)}\n\nDrag onto a word, or click then click a word`}
            onDragStart={(e) => {
              e.dataTransfer.setData(NOTE_MIME, String(i + 1));
              e.dataTransfer.setData("text/plain", `[${i + 1}]`);
              e.dataTransfer.effectAllowed = "copy";
              setArmed(null);
            }}
            onDragEnd={() => setHighlight(null)}
            onClick={() => {
              setArmed((cur) => (cur === i + 1 ? null : i + 1));
              setHighlight(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setArmed((cur) => (cur === i + 1 ? null : i + 1));
              }
            }}
          >
            <b>[{i + 1}]</b>
            {parseClip(n.text) && " ♪"} {stripClip(n.text).length > 28 ? stripClip(n.text).slice(0, 28) + "…" : stripClip(n.text)}
          </span>
        ))}
        <span className="note-add">
          <input
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submitNote();
              }
            }}
            placeholder={`New note [${notes.length + 1}] - links like [Smith 2020](https://…) work`}
          />
          <button type="button" className="btn btn-primary" onClick={() => void submitNote()}>
            Add
          </button>
        </span>
        {newNote.trim() && <div className="note-add-preview">{renderInlineMarkdown(newNote)}</div>}
      </div>}

      {figures.numbered.length > 0 && (
        <div className="study-notes-tray">
          <span className="study-tray-label">Figures</span>
          {figures.numbered.map((c) => {
            const chart = charts.find((x) => x.id === c.id);
            const token = `{${c.kind}:${c.n}}`;
            const label = c.kind === "fig" ? "Figure" : "Table";
            return (
              <span
                key={c.id}
                role="button"
                tabIndex={0}
                draggable
                className="note-chip"
                title={`${label} ${c.n}: ${chart?.title ?? ""}\n\nClick to insert at the cursor, or drag onto the preview`}
                onDragStart={(e) => {
                  e.dataTransfer.setData(FIGURE_MIME, `${c.kind}:${c.n}`);
                  e.dataTransfer.setData("text/plain", token);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onDragEnd={() => setHighlight(null)}
                onClick={() => insertFigureAtCaret(token)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    insertFigureAtCaret(token);
                  }
                }}
              >
                <b>
                  {label} {c.n}
                </b>{" "}
                {(chart?.title ?? "").length > 24 ? (chart?.title ?? "").slice(0, 24) + "…" : chart?.title}
              </span>
            );
          })}
          <span className="study-tray-empty">Place with {"{fig:N}"} on its own line, refer to it inline with {"{fig:N}"} in a sentence.</span>
        </div>
      )}

      {armed !== null && (
        <div className="study-armed-hint">
          Click a word in the preview to place <b>[{armed}]</b>{" "}
          <button type="button" className="btn" onClick={() => setArmed(null)}>
            Cancel
          </button>
        </div>
      )}
      </div>

      <div className="study-editor-panes">
        <div className="study-editor-pane">
          <div className="study-pane-head">
            <span>
              Write{" "}
              <span className="study-hint" title="Tab indents the line (Shift+Tab takes the indent back). Press Esc and then Tab to leave the box with the keyboard.">
                Tab indents · Esc then Tab leaves the box
              </span>
              {uploads > 0 && (
                <span className="study-hint" role="status" data-testid="editor-uploading">
                  {" "}
                  · uploading {uploads}…
                </span>
              )}
            </span>
            <span className="study-toolbar">
              <button type="button" className={`btn${audioOpen ? " active" : ""}`} title="Add an audio recording" onMouseDown={(e) => e.preventDefault()} onClick={() => setAudioOpen((v) => !v)}>
                ♪ Audio
              </button>
              <button type="button" className="btn" title="Add a picture. You can also paste one, or drop image files into the writing box." onMouseDown={(e) => e.preventDefault()} onClick={() => imageInput.current?.click()} data-testid="editor-add-image">
                🖼 Image
              </button>
              <button type="button" className="btn" title="Attach any file: readers can download it, and text files can be previewed" onMouseDown={(e) => e.preventDefault()} onClick={() => fileInput.current?.click()} data-testid="editor-add-file">
                📎 File
              </button>
              <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden data-testid="editor-image-input" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void attach(f); }} />
              <input ref={fileInput} type="file" multiple hidden data-testid="editor-file-input" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void attach(f); }} />
              {(["left", "center", "right"] as Align[]).map((a) => (
                <button key={a} type="button" className={`btn${alignActive === a ? " active" : ""}`} aria-pressed={alignActive === a} title={`Align text ${a}`} aria-label={`Align text ${a}`} onMouseDown={(e) => e.preventDefault()} onClick={() => applyAlign(a)} data-testid={`editor-align-${a}`}>
                  {ALIGN_GLYPH[a]}
                </button>
              ))}
              {tools.map((t) => (
                <button key={t.format} type="button" className="btn" title={t.title} onMouseDown={(e) => e.preventDefault()} onClick={() => applyFormat(t.format)}>
                  {t.label}
                </button>
              ))}
            </span>
          </div>
          {audioOpen && (
            <div className="audio-insert">
              <input value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} placeholder="Audio link (https://…)" onKeyDown={(e) => e.key === "Enter" && insertAudio(audioUrl)} />
              <button type="button" className="btn" onClick={() => insertAudio(audioUrl)} disabled={!audioUrl.trim()}>
                Insert
              </button>
              <label className="btn" style={{ cursor: uploadingAudio ? "wait" : "pointer" }}>
                {uploadingAudio ? "Uploading…" : "Upload file…"}
                <input type="file" accept="audio/*" hidden disabled={uploadingAudio} onChange={(e) => e.target.files?.[0] && void uploadAndInsertAudio(e.target.files[0])} />
              </label>
            </div>
          )}
          <textarea
            ref={taRef}
            value={body}
            onChange={handleTextareaChange}
            onKeyDown={handleTextareaKeyDown}
            onScroll={() => onPaneScroll("ta")}
            onSelect={(e) => setAlignActive(alignmentAt(bodyRef.current, e.currentTarget.selectionStart))}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files);
              if (files.length === 0 || e.clipboardData.getData("text/plain")) return; // text (even beside a picture, as when copying from a web page) pastes as normal
              e.preventDefault();
              void attach(files);
            }}
            onDragOver={(e) => {
              if (hasFiles(e)) e.preventDefault();
            }}
            onDrop={(e) => {
              if (hasFiles(e) && !isNoteDrag(e) && !isFigureDrag(e)) {
                e.preventDefault();
                void attach(Array.from(e.dataTransfer.files));
                return;
              }
              if (isFigureDrag(e)) {
                pendingDrop.current = { marker: `{${e.dataTransfer.getData(FIGURE_MIME)}}`, before: body, block: true };
                setTimeout(() => (pendingDrop.current = null), 150);
                return;
              }
              if (!isNoteDrag(e)) return;
              pendingDrop.current = { marker: `[${e.dataTransfer.getData(NOTE_MIME)}]`, before: body };
              setTimeout(() => (pendingDrop.current = null), 150); // if the browser declined the drop, don't let it linger
            }}
            spellCheck
          />
        </div>

        <div className="study-editor-pane">
          <div className="study-pane-head">
            <span>Preview</span>
            <label className="study-sync-toggle" title="Keep the writing box and preview scrolled to the same place">
              <input type="checkbox" checked={syncScroll} onChange={(e) => setSyncScroll(e.target.checked)} /> sync scroll
            </label>
          </div>
          <div
            ref={previewRef}
            className={`study-preview${armed !== null ? " armed" : ""}`}
            onScroll={() => onPaneScroll("pv")}
            onDragOver={(e) => {
              if (hasFiles(e)) {
                e.preventDefault();
                return;
              }
              if (!isNoteDrag(e) && !isFigureDrag(e)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              updateHover(e.clientX, e.clientY);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHighlight(null);
            }}
            onDrop={(e) => {
              if (hasFiles(e) && !isNoteDrag(e) && !isFigureDrag(e)) {
                e.preventDefault();
                void attach(Array.from(e.dataTransfer.files));
                return;
              }
              const fig = isFigureDrag(e) ? e.dataTransfer.getData(FIGURE_MIME) : "";
              if (!fig && !isNoteDrag(e)) return;
              e.preventDefault();
              setHighlight(null);
              if (fig) {
                placeFigure(`{${fig}}`, e.clientX, e.clientY);
                return;
              }
              const n = Number(e.dataTransfer.getData(NOTE_MIME));
              if (n) placeNote(n, e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (armed !== null) updateHover(e.clientX, e.clientY);
            }}
            onPointerLeave={() => {
              if (armed !== null) setHighlight(null);
            }}
            onClick={(e) => {
              if (armed === null) return;
              e.preventDefault(); // don't follow a link when the click is a placement
              if (placeNote(armed, e.clientX, e.clientY)) {
                setArmed(null);
                setHighlight(null);
              }
            }}
          >
            {renderMarkdown(deferredBody, onNavigate, { extended: true, notes: noteTexts, figures: figures.render, figureCounts: figures.counts, audio: renderAudio, images: { editable: true, onChange: (index, attrs) => commit(setImageAttrs(bodyRef.current, index, attrs)) }, file: renderFile, embed: renderEmbed, exo: renderExo })}
          </div>
        </div>
      </div>

      {headings.length > 0 && (
        <details className="study-outline">
          <summary>Outline ({headings.length})</summary>
          <ul>
            {headings.map((h) => (
              <li key={h.ordinal} style={{ paddingLeft: `${(h.level - 1) * 0.9}rem` }}>
                <button type="button" onClick={() => jumpToHeading(h)}>
                  {h.text}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <EmbedGuide />
      <details className="study-md-help">
        <summary>Markdown help</summary>
        <div>
          <code># Heading</code> · <code>## Subheading</code> · <code>**bold**</code> · <code>*italic*</code> · <code>`code`</code> · <code>- bullet</code> · <code>1. numbered</code> ·{" "}
          <code>&gt; quote</code> · <code>---</code> rule · <code>[text](https://…)</code> link · <code>![alt](url)</code> image · <code>```</code> fenced code · <code>[1]</code> footnote (drag a note
          onto a word instead of typing it)
        </div>
      </details>
    </div>
  );
}
