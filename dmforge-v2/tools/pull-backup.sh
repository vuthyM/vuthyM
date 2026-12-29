#!/usr/bin/env bash
# Run this on your Mac (or any other computer on your tailnet): it downloads a fresh copy of your notes and maps from the server, so the
# only copy is never the one on the server. Safe to run as often as you like.
#
#   tools/pull-backup.sh https://water.tail029b78.ts.net  [folder]
#
# It saves, into the folder (default ~/Documents/DM-Forge-backups):
#   vdm-everything-<date>.zip       every note and picture as ordinary files, and every map with its pictures and sounds (a README inside says how to put
#                                   them back). When the maps do not answer, the notes alone come as DM-Forge-notes-<date>.zip, and the script says so.
#   DM-Forge-database-<date>.db.gz  the database itself, with every earlier version of every note
# and keeps the newest KEEP of each (default 14). Your access token is read from the DMFORGE_TOKEN variable, or from the file ~/.dmforge-token
# (keep that file private: chmod 600 ~/.dmforge-token). Nothing is deleted from the server.
set -u
url="${1:-}"; dest="${2:-$HOME/Documents/DM-Forge-backups}"; keep="${KEEP:-14}"
[ -n "$url" ] || { echo "Usage: $0 https://<your-server>.ts.net [folder]"; exit 2; }
url="${url%/}"
token="${DMFORGE_TOKEN:-}"
[ -n "$token" ] || token="$(tr -d '[:space:]' < "$HOME/.dmforge-token" 2>/dev/null || true)"
[ -n "$token" ] || { echo "No access token: set DMFORGE_TOKEN, or put it in ~/.dmforge-token"; exit 2; }
mkdir -p "$dest" || exit 1
stamp="$(date +%Y-%m-%d-%H%M)"
status=0
fetch() {  # fetch <kind> <file name>
  tmp="$dest/.$2.part"
  # the token goes in a header read from stdin, so it never shows up in the process list
  if printf 'header = "X-DMF-Token: %s"\n' "$token" | curl -fsS --max-time 1800 -K - -o "$tmp" "$url/api/backup-download?kind=$1" && [ -s "$tmp" ]; then
    mv -f "$tmp" "$dest/$2"; echo "saved $dest/$2 ($(wc -c < "$dest/$2" | tr -d ' ') bytes)"; return 0
  fi
  rm -f "$tmp"; echo "could not download the $1 copy from $url"; return 1
}
if ! fetch all "vdm-everything-$stamp.zip"; then status=1; fetch zip "DM-Forge-notes-$stamp.zip" && echo "these are the notes alone: the maps are NOT in this copy"; fi
fetch db "DM-Forge-database-$stamp.db.gz" || status=1
# keep the newest $keep of each kind
for pat in 'vdm-everything-*.zip' 'DM-Forge-notes-*.zip' 'DM-Forge-database-*.db.gz'; do
  ls -1t "$dest"/$pat 2>/dev/null | tail -n +$((keep + 1)) | while IFS= read -r f; do rm -f -- "$f"; done
done
exit $status
