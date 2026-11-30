# Backing up and restoring the website data

A backup is two files:

- `database.dump`: the whole database (every account, album, article, message and setting), in PostgreSQL's custom format.
- `uploads.zip`: the uploads folder (album covers, audio, gallery pictures, avatars). Each file keeps its path, so `/uploads/...` links work again after a restore.

## Make a backup

### On the server (Linux, the VPS)

In the repository folder, with the site running:

```bash
./scripts/backup-data.sh                 # writes backups/<UTC time>/
./scripts/backup-data.sh 2026-12-01      # or pick the folder name
```

The script is executable (`chmod +x scripts/backup-data.sh` once, if your copy lost the mode). It needs `docker` and `docker compose`.

### From Windows (your own computer)

The PowerShell script runs the backup on the server over SSH and copies the folder to your computer:

```powershell
.\scripts\backup-data.ps1 -Server root@93.127.202.72
.\scripts\backup-data.ps1 -Server root@93.127.202.72 -OutDir D:\exomusica-backups
```

It needs the OpenSSH client (`ssh` and `scp`), which Windows 10 and 11 include. Use an SSH key so the password is not asked for each step.

### From Linux or macOS (your own computer)

The same thing by hand:

```bash
ssh root@93.127.202.72 'cd exomusica && ./scripts/backup-data.sh 2026-12-01'
scp -r root@93.127.202.72:exomusica/backups/2026-12-01/. ~/exomusica-backups/2026-12-01/
```

The existing daily cron backup (`scripts/backup.sh`, which keeps 7 days in `~/exomusica-backups`) is separate and still works.

## Put a backup back: a fresh server, or a merge

1. Start the new server from the repository and the normal deploy (`docker compose up -d --build`). The migrations run by themselves.
2. Sign in as an admin, open **Admin → Backup and import**.
3. Choose `database.dump` and `uploads.zip` (the zip is optional if the uploads are already there).
4. Type `replace` in the box and press **Import**.

What happens, in order:

- The dump is checked. If it is not a custom-format dump, nothing is changed.
- A safety copy of the current database is saved to the server's backups volume (`before-import-<time>.dump`). Keep it until you are sure the import is right.
- The database becomes the dump's. Tables in the dump replace the ones on the server.
- The zip is unpacked into the uploads folder. Files with the same path are replaced; files not in the zip stay.
- The server restarts itself (Docker brings it back in a few seconds). Reload the page afterwards.

The import is not a row-by-row merge of two different databases. Accounts, albums and messages get their ids from the dump, so mixing two live databases would give wrong links. On a fresh server, which has little of its own, the restore is the right thing; on a server with data you want to keep, take a backup first and then import.

## Restore by hand (if the admin page is not reachable)

```bash
docker compose exec -T postgres pg_restore -U exomusica -d exomusica --clean --if-exists --no-owner < database.dump
unzip -o uploads.zip -d /tmp/uploads-unpacked
docker run --rm -v exomusica_uploads:/data -v /tmp/uploads-unpacked:/src:ro alpine sh -c 'cp -a /src/. /data/'
docker compose restart backend
```

(The uploads volume is `exomusica_uploads` if the project folder is called `exomusica`; `docker volume ls` shows the name.)

## Keep the backups safe

A backup holds the whole site, including password hashes and the Discord and mail settings. Keep the folder somewhere private, and rotate any secret that was ever copied to a place others can read.
