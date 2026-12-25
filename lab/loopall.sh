# Falsk ur: sleep flytter tiden. 0-2400s: aften uden raid; derefter raid med kill hvert 10. minut
CLK=/tmp/clk; echo 1000000 > $CLK; T0=1000000
date() { if [ "$1" = "+%s" ]; then cat $CLK; else command date "$@"; fi; }
sleep() { echo $(( $(cat $CLK) + $1 )) > $CLK; }
timeout() { shift; "$@"; }
git() { :; }
node() { t=$(( $(cat $CLK) - T0 ))
  if [ "$3" = live ]; then LAST=$(cat /tmp/lastk 2>/dev/null || echo 0); k=0; [ $t -lt 2400 ] || [ $t -gt 9000 ] || { touch live.txt; k=$(( (t - 2400) / 600 )); }
    if [ $k -gt $LAST ]; then echo $k > /tmp/lastk; echo $t > /tmp/killt; touch changed.txt; echo "t=$t kill $k seen"; fi; echo x >> /tmp/polls
  else echo "t=$t FULL ROUND"; if [ $t -lt 12000 ]; then echo 3500 > more.txt; fi; sleep 90; fi; }
git config --global user.name "github-actions[bot]"
git config --global user.email "41898282+github-actions[bot]@users.noreply.github.com"
publish() { echo "t=$(( $(date +%s) - T0 )) PUBLISH"; }
failed=0
start=$(date +%s)
last=0
put() { publish && last=$(date +%s) && rm -f changed.txt; }
# Vent på nye point. Imens kigges der efter nye boss kills: hvert 2. minut når I raider, ellers hvert kvarter
watch() {
  until=$(( $(date +%s) + $1 ))
  while [ "$(date +%s)" -lt "$until" ]; do
    rm -f live.txt
    timeout 600 node tools/fetch.mjs pub/data live || echo "Live check failed, trying again"
    # Højst én udgivelse hvert 4. minut (GitHub Pages tåler ikke flere)
    if [ -f changed.txt ] && [ $(( $(date +%s) - last )) -ge 240 ]; then put || echo "Publishing failed, trying again"; fi
    pause=900; [ ! -f live.txt ] || pause=120
    left=$(( until - $(date +%s) ))
    [ "$left" -gt 0 ] || break
    [ "$left" -ge "$pause" ] || pause=$left
    sleep "$pause"
  done
}
while true; do
  rm -f more.txt live.txt
  node tools/fetch.mjs pub/data || failed=1
  put
  if [ -f more.txt ]; then wait=$(cat more.txt)
  elif [ -f live.txt ]; then wait=3000
  else break; fi
  # Stop i god tid før jobbets grænse; den næste planlagte kørsel tager over
  [ $(( $(date +%s) - start + wait + 3600 )) -lt 19800 ] || break
  echo "Next full round in ${wait}s"
  watch "$wait"
done
echo "end t=$(( $(date +%s) - T0 )) polls $(wc -l < /tmp/polls)"
