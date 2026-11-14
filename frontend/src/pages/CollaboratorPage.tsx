import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { CollaboratorBody, type CollaboratorDetail } from "../components/CollaboratorBody";

export function CollaboratorPage() {
  const { slug } = useParams<{ slug: string }>();
  const [collaborator, setCollaborator] = useState<CollaboratorDetail | null>(null);

  useEffect(() => {
    if (!slug) return;
    api<CollaboratorDetail>(`/api/collaborators/${slug}`).then(setCollaborator);
  }, [slug]);

  if (!collaborator) return <p>Loading…</p>;

  return (
    <div className="page-column" style={{ maxWidth: 720 }}>
      {collaborator.linkedUsername && (
        <Link to={`/u/${encodeURIComponent(collaborator.linkedUsername)}`} className="collab-account" data-testid="collab-account">
          <span
            className="collab-account-avatar"
            style={{ backgroundImage: collaborator.linkedAvatarUrl ? `url(${collaborator.linkedAvatarUrl})` : undefined }}
            aria-hidden="true"
          />
          <span>
            <span className="home-dim">Member account</span>
            <b>{collaborator.linkedUsername}</b>
          </span>
        </Link>
      )}
      <CollaboratorBody collaborator={collaborator} />
    </div>
  );
}
