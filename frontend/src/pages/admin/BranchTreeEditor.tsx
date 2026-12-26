import { useMemo, useRef, useState } from "react";
import { BranchTreeMap } from "../../components/BranchTreeMap";
import { api } from "../../lib/api";
import type { BranchEdgeStyle, TreeBranch } from "../../lib/branchTreeLayout";
import type { Branch } from "../../lib/types";

type Settings = { parentId: number | null; mapEdgeStyle: BranchEdgeStyle };
type Saved = Settings & { id: number };

function parentChoices(branches: Branch[], child: Branch): Branch[] {
  const parents = new Map(branches.map((b) => [b.id, b.parentId]));
  return branches.filter((branch) => {
    const seen = new Set([child.id]);
    let id: number | null = branch.id;
    while (id !== null) {
      if (seen.has(id)) return false;
      seen.add(id);
      id = parents.get(id) ?? null;
    }
    return true;
  });
}

export function BranchTreeEditor({ branches, onSaved }: { branches: Branch[]; onSaved: (branch: Saved) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [focusRequest, setFocusRequest] = useState<{ slug: string | null }>();
  const active = branches.find((b) => b.slug === selected);
  const parentId = draft ? draft.parentId : active?.parentId ?? null;
  const edgeStyle = draft?.mapEdgeStyle ?? active?.mapEdgeStyle ?? "organic";
  const dirty = !!active && (parentId !== active.parentId || edgeStyle !== (active.mapEdgeStyle ?? "organic"));
  const candidates = useMemo(() => active ? parentChoices(branches, active) : [], [active, branches]);
  const draftSlug = draft ? selected : null;
  const design = useMemo((): TreeBranch[] => {
    const byId = new Map(branches.map((b) => [b.id, b.slug]));
    return branches.map((b) => {
      const current = b.slug === draftSlug ? draft : null;
      const parent = current ? current.parentId : b.parentId;
      return {
        slug: b.slug, name: b.name, parentSlug: parent === null ? null : byId.get(parent) ?? null,
        color: b.identityColor, seed: b.visibility === "BABY_CRYSTALS", hidden: b.visibility === "HIDDEN",
        mapEdgeStyle: current?.mapEdgeStyle ?? b.mapEdgeStyle,
      };
    });
  }, [branches, draft, draftSlug]);

  function setParent(id: number | null) {
    setDraft({ parentId: id, mapEdgeStyle: edgeStyle });
    setPicking(false);
    setStatus("");
    setFocusRequest({ slug: selected });
  }

  function selectBranch(slug: string, fromList = false) {
    if (saving) return;
    if (picking) {
      const parent = candidates.find((b) => b.slug === slug);
      if (parent) setParent(parent.id);
      else setStatus("Choose a parent outside this branch's own limbs.");
      return;
    }
    if (slug === selected) return;
    if (dirty) { setStatus("Save or discard your changes before selecting another branch."); return; }
    setDraft(null);
    setSelected(slug);
    setStatus("");
    if (fromList) setFocusRequest({ slug });
  }

  async function save() {
    if (!active || !dirty || saving) return;
    setSaving(true);
    setPicking(false);
    setStatus("");
    try {
      const saved = await api<Saved>(`/api/admin/branches/${active.id}`, {
        method: "PATCH",
        body: JSON.stringify({ parentId, mapEdgeStyle: edgeStyle }),
      });
      onSaved(saved);
      setDraft(null);
      setStatus("Branch map saved.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Couldn't save the branch map.");
    } finally {
      setSaving(false);
    }
  }

  function close() {
    if (saving) return;
    if (dirty) { setStatus("Save or discard your changes before closing the editor."); return; }
    dialog.current?.close();
  }

  return (
    <>
      <button type="button" className="btn" disabled={!branches.length} onClick={() => {
        setOpen(true);
        setStatus("");
        dialog.current?.showModal();
      }} style={{ marginBottom: "1.25rem" }}>Edit homepage branch map</button>
      <dialog ref={dialog} className="branch-tree-dialog branch-tree-editor" aria-label="Edit homepage branch map"
        onCancel={(e) => { e.preventDefault(); close(); }} onClose={() => { setOpen(false); setPicking(false); }}>
        {open && <>
          <div className="branch-tree-dialog-bar">
            <strong>Edit homepage branch map</strong>
            <button type="button" className="btn" onClick={close} disabled={saving} autoFocus>Close editor</button>
          </div>
          <BranchTreeMap branches={design} selected={selected} onSelect={selectBranch} focusRequest={focusRequest}
            heading={picking ? "Select a parent bulb" : "Homepage preview"} />
          <div className="branch-tree-editor-fields">
            <label>
              Branch
              <select value={selected ?? ""} onChange={(e) => selectBranch(e.target.value, true)} disabled={saving || picking}>
                <option value="" disabled>Select a bulb</option>
                {branches.map((b) => <option key={b.id} value={b.slug}>{b.name}{b.visibility === "HIDDEN" ? " (hidden)" : ""}</option>)}
              </select>
            </label>
            <label>
              Parent
              <select value={parentId ?? ""} onChange={(e) => setParent(e.target.value ? Number(e.target.value) : null)} disabled={!active || saving}>
                <option value="">Exomusica root</option>
                {active && parentId !== null && !candidates.some((b) => b.id === parentId) && <option value={parentId} disabled>Invalid parent</option>}
                {candidates.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label>
              Limb style
              <select value={edgeStyle} onChange={(e) => setDraft({ parentId, mapEdgeStyle: e.target.value as BranchEdgeStyle })} disabled={!active || saving}>
                <option value="organic">Organic</option>
                <option value="corrupted">Corrupted</option>
              </select>
            </label>
            <button className="btn" type="button" aria-pressed={picking} disabled={!active || saving} onClick={() => { setPicking(!picking); setStatus(""); }}>
              {picking ? "Cancel picking" : "Pick parent on map"}
            </button>
            {dirty && <button className="btn" type="button" disabled={saving} onClick={() => { setDraft(null); setPicking(false); setStatus(""); }}>Discard changes</button>}
            <button className="btn btn-primary" type="button" onClick={save} disabled={!dirty || saving}>{saving ? "Saving…" : "Save map changes"}</button>
          </div>
          <p className="branch-tree-editor-status" role="status">{status}</p>
        </>}
      </dialog>
    </>
  );
}
