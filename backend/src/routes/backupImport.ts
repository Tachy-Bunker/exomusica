import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { FastifyInstance } from "fastify";
import { requireAdmin } from "../lib/auth.js";
import { UPLOADS_DIR } from "../lib/storage.js";

/** Where the safety copies and the files being imported live. A volume of their own, never served to the public. */
export const BACKUPS_DIR = path.join(process.cwd(), "backups");
const WORK_DIR = path.join(BACKUPS_DIR, "incoming");

/** libpq does not know Prisma's ?schema= option, so it is left off the address the tools are given. */
function databaseAddress(): string | null {
  const raw = process.env.DATABASE_URL;
  if (!raw) return null;
  const u = new URL(raw);
  u.search = "";
  return u.toString();
}

function run(cmd: string, args: string[]): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d: Buffer) => { out += d.toString(); });
    child.stderr.on("data", (d: Buffer) => { err += d.toString(); });
    child.on("error", (e) => resolve({ code: -1, out, err: String(e) }));
    child.on("close", (code) => resolve({ code: code ?? -1, out, err }));
  });
}

const firstLine = (text: string) => text.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "";
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

/**
 * Import a backup made by scripts/backup.sh (or backup.ps1): the database dump (custom format) and the uploads zip.
 * The safety copy of the current data is written first; then the database becomes the dump's; then the uploaded files are
 * unpacked into the uploads folder, under the same links as before. Nothing is removed from the uploads folder, so files
 * that are not in the zip stay. The server then restarts itself so every connection starts from the restored data.
 */
export async function backupImportRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/admin/backup/import", { preHandler: requireAdmin }, async (req, reply) => {
    await mkdir(WORK_DIR, { recursive: true });
    const job = randomUUID();
    let dumpPath: string | null = null;
    let zipPath: string | null = null;
    let confirmed = "";
    try {
      // Files are streamed to disk, so a large uploads zip does not sit in memory. The per-file limit is raised for this route only.
      for await (const part of req.parts({ limits: { fileSize: 8 * 1024 ** 3, parts: 20 } })) {
        if (part.type === "file") {
          if (part.fieldname === "dump") {
            dumpPath = path.join(WORK_DIR, `${job}.dump`);
            await pipeline(part.file, createWriteStream(dumpPath));
          } else if (part.fieldname === "uploads") {
            zipPath = path.join(WORK_DIR, `${job}.zip`);
            await pipeline(part.file, createWriteStream(zipPath));
          } else {
            part.file.resume();
          }
          if (part.file.truncated) return reply.code(413).send({ error: "One of the files is larger than the import allows." });
        } else if (part.fieldname === "confirm") {
          confirmed = String(part.value);
        }
      }
      if (confirmed !== "replace") return reply.code(400).send({ error: 'Type "replace" to confirm. The import replaces the database with the dump.' });
      if (!dumpPath) return reply.code(400).send({ error: "Choose the database dump (the database.dump file from the backup script)." });
      const address = databaseAddress();
      if (!address) return reply.code(500).send({ error: "The server has no database address configured." });

      // 1. The dump must be a custom-format dump that pg_restore can read. Nothing has been changed yet.
      const listed = await run("pg_restore", ["--list", dumpPath]);
      if (listed.code !== 0) return reply.code(400).send({ error: `That is not a PostgreSQL custom-format dump (pg_dump -Fc). ${firstLine(listed.err)}` });

      // 2. A safety copy of what is there now. If it cannot be made, nothing is changed.
      await mkdir(BACKUPS_DIR, { recursive: true });
      const safetyName = `before-import-${stamp()}.dump`;
      const safety = await run("pg_dump", ["-Fc", "--no-owner", "--no-acl", "--file", path.join(BACKUPS_DIR, safetyName), "--dbname", address]);
      if (safety.code !== 0) return reply.code(500).send({ error: `Could not save a safety copy of the current data, so nothing was changed. ${firstLine(safety.err)}` });

      // 3. The database becomes the dump's. Objects in the dump replace what is there; the rest is left alone.
      const restored = await run("pg_restore", ["--clean", "--if-exists", "--no-owner", "--no-acl", "--dbname", address, dumpPath]);
      const warnings = restored.err.split("\n").filter((l) => /error/i.test(l)).slice(0, 5);

      // 4. The uploads zip is unpacked where the uploads folder is, so every /uploads/... link works as before.
      let unpacked = false;
      if (zipPath) {
        const listedZip = await run("unzip", ["-Z1", zipPath]);
        const entries = listedZip.out.split("\n").filter((l) => l.trim().length > 0);
        // a zip made from the uploads folder has its files at the top; one made from the whole folder has them under uploads/
        const wrapped = entries.length > 0 && entries.every((e) => e.startsWith("uploads/"));
        const target = wrapped ? path.dirname(UPLOADS_DIR) : UPLOADS_DIR;
        await mkdir(target, { recursive: true });
        const r = await run("unzip", ["-o", "-q", zipPath, "-d", target]);
        if (r.code > 1) return reply.code(500).send({ error: `The database was restored, but the uploads could not be unpacked. ${firstLine(r.err)}`, restarting: true });
        unpacked = true;
      }

      // 5. Restart, so every connection and cache starts from the restored data. Docker brings the server back up in a moment.
      setTimeout(() => process.exit(0), 1500);
      return {
        ok: true,
        safetyCopy: safetyName,
        restoreWarnings: warnings,
        uploadsUnpacked: unpacked,
        restarting: true,
      };
    } finally {
      if (dumpPath) await rm(dumpPath, { force: true });
      if (zipPath) await rm(zipPath, { force: true });
    }
  });
}
