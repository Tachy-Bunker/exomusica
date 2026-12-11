-- The Phenomena cards become glossary terms (the title is the term, the summary the definition). The Glossary page is a wiki page in the Log.
INSERT INTO "GlossaryTerm" ("term", "aliases", "definition", "updatedAt")
SELECT LEFT(TRIM(p."title"), 60), ARRAY[]::TEXT[], COALESCE(NULLIF(TRIM(p."summary"), ''), TRIM(p."title")), CURRENT_TIMESTAMP
FROM "Phenomenon" p
WHERE p."published" = true AND LENGTH(TRIM(p."title")) > 0
ON CONFLICT ("term") DO NOTHING;

INSERT INTO "WikiPage" ("slug", "title", "contentMarkdown", "updatedById", "updatedAt")
SELECT 'glossary', 'Glossary', 'Every term the Log defines. A word that matches a term is underlined wherever it appears on the site: hover it, or tap it on a phone, to read the definition.' || E'

{glossary list}
', (SELECT "id" FROM "User" ORDER BY "id" LIMIT 1), CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "WikiPage" WHERE "slug" = 'glossary')
  AND EXISTS (SELECT 1 FROM "User");
