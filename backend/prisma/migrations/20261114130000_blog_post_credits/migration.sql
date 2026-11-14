-- News posts: collaborators credited in a post, each with a role for that post only.
CREATE TABLE "BlogPostCollaborator" (
    "blogPostId" INTEGER NOT NULL,
    "collaboratorId" INTEGER NOT NULL,
    "role" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BlogPostCollaborator_pkey" PRIMARY KEY ("blogPostId","collaboratorId")
);
ALTER TABLE "BlogPostCollaborator" ADD CONSTRAINT "BlogPostCollaborator_blogPostId_fkey" FOREIGN KEY ("blogPostId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BlogPostCollaborator" ADD CONSTRAINT "BlogPostCollaborator_collaboratorId_fkey" FOREIGN KEY ("collaboratorId") REFERENCES "Collaborator"("id") ON DELETE CASCADE ON UPDATE CASCADE;
