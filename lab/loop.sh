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
