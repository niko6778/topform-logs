node --check tools/fetch.mjs || exit 1
node lab/clock.mjs
git fetch -q --depth 1 origin gh-pages; mkdir -p a result; git archive FETCH_HEAD data | tar -x -C a
export WCL_ID=x WCL_SECRET=y LOGS_URL= T0=$(( ($(date +%s) - 3600) * 1000 ))
st() { node -e 'const fs=require("fs"),j=JSON.parse(fs.readFileSync("a/data/index.json")),l=fs.existsSync("a/data/live.json")?fs.readFileSync("a/data/live.json","utf8"):"none";console.log("   live.json",l,"| changed",fs.existsSync("changed.txt"),"poll-again",fs.existsSync("live.txt"));for(const r of j.reports.filter(r=>/^LIVE/.test(r.code)))console.log("   ",r.code,"seen",r.seen,"kills",r.kills.map(k=>k.name).join(","),"files",r.kills.map(k=>["fights","mech","deep"].map(d=>{const p=`a/data/${d}/${r.code}-${k.id}.json`;if(!fs.existsSync(p))return d+":-";const x=JSON.parse(fs.readFileSync(p));return d+":"+(d=="fights"?Object.keys(x.players).length+(x.done?"done":"part"):x.v?"ok":"try"+x.tries)}).join(" ")).join(" / "))'; rm -f changed.txt live.txt; }
go() { echo "== $1"; shift; env "$@" node --import ./lab/mocklive.mjs tools/fetch.mjs a/data live 2>&1 | grep -v "^Players list"; st; }
( go "0 no raid, normal evening" STEP=0 RAID_TIME=0; go "0 raid time, no log" STEP=0 RAID_TIME=1; go "1 log started" STEP=1 RAID_TIME=0; go "2 first kill" STEP=2 RAID_TIME=0; go "3 nothing new" STEP=3 RAID_TIME=0
go "4 kill, but out of points" STEP=4 RAID_TIME=1 DRY=1; go "5 retry" STEP=5 RAID_TIME=1; go "6 third kill" STEP=6 RAID_TIME=1; go "7 raid over" STEP=7 RAID_TIME=0; go "7 again" STEP=7 RAID_TIME=0
echo "== normal round in raid time"; STEP=6 RAID_TIME=1 node --import ./lab/mocklive.mjs tools/fetch.mjs a/data 2>&1 | grep "Waiting\|Stopping\|All done\|points\|rror"; st
node -e 'const t=process.env;' ) 2>&1 | sed 's/^/GOT /'
( rm -f /tmp/lastk /tmp/polls; echo '== loop'; bash -e lab/loopall.sh ) 2>&1 | grep -v '^Live check' | sed 's/^/GOT /'
