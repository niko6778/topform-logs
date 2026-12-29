# Må et job starte sin afløser med jobbets egen nøgle, og passer den danske tid på GitHubs maskine?
r() { case $1 in 1*|4*) [ "${1#?}" -ge 0800 ] && [ "${1#?}" -lt 2245 ] ;; *) false ;; esac; }
for d in "2026-12-28 16:21" "2026-12-28 21:44" "2026-12-28 21:45" "2026-12-31 07:00" "2026-12-31 06:59" "2026-12-29 12:00" "2027-07-05 20:44" "2027-07-05 20:45"; do
  n=$(TZ=Europe/Copenhagen date -d "$d UTC" +%u%H%M); echo "GOT $d UTC -> $n $(r $n && echo raidday || echo no)"; done
GH_TOKEN=$TOKEN gh workflow run update.yml --repo "$GITHUB_REPOSITORY" --ref main && echo "GOT dispatch ok" || echo "GOT dispatch FAILED"
