# Fetches a backup of the Exomusica website from the server to this computer (Windows PowerShell 5.1 or PowerShell 7).
#
# What it does: runs scripts/backup-data.sh on the server (which writes the database dump and the uploads zip there), then copies
# that folder to this computer with scp. The server needs ssh access for you (a key is best; a password is asked for twice).
#
#   .\scripts\backup.ps1 -Server root@93.127.202.72
#   .\scripts\backup.ps1 -Server root@93.127.202.72 -OutDir D:\exomusica-backups
#
# Needs the OpenSSH client that ships with Windows 10 and 11 (ssh and scp). See docs/BACKUP.md.
param(
    [Parameter(Mandatory = $true)][string]$Server,
    [string]$RemoteFolder = "exomusica",
    [string]$OutDir = (Join-Path $HOME "exomusica-backups")
)

$ErrorActionPreference = "Stop"
$stamp = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHHmmssZ")
$dest = Join-Path $OutDir $stamp
New-Item -ItemType Directory -Force -Path $dest | Out-Null

Write-Host "Making the backup on the server ($Server, folder $RemoteFolder) ..."
ssh $Server "cd $RemoteFolder && ./scripts/backup-data.sh $stamp"
if ($LASTEXITCODE -ne 0) { throw "The backup on the server failed (see the messages above)." }

Write-Host "Copying it to $dest ..."
scp -r "$Server`:$RemoteFolder/backups/$stamp/." "$dest"
if ($LASTEXITCODE -ne 0) { throw "The copy from the server failed." }

Write-Host ""
Get-ChildItem -Path $dest | Format-Table Name, Length -AutoSize
Write-Host "Done. Import it on the admin page 'Backup and import' (database.dump and uploads.zip)."
