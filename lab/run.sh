node --check tools/fetch.mjs || exit 1
git fetch -q --depth 1 origin gh-pages; mkdir -p a; git archive FETCH_HEAD data | tar -x -C a
export WCL_ID=x WCL_SECRET=y LOGS_URL=https://logs-url DISCORD_WEBHOOK=https://hook RAID_TIME=0 T0=$(( ($(date +%s) - 3600) * 1000 ))
st() { node -e 'const fs=require("fs"),j=JSON.parse(fs.readFileSync("a/data/index.json"));console.log("   live",fs.existsSync("a/data/live.json")?JSON.parse(fs.readFileSync("a/data/live.json")).logs.map(l=>l.code).join():"none","| posted",(j.posted||[]).join(),"| reports",j.reports.length,"| rejected",j.rejected.length,"| 5-man kills",j.reports.flatMap(r=>r.kills).filter(k=>k.size<=5).length,"| new:",j.reports.filter(r=>/LIVE|DUNG|PUG/.test(r.code)).map(r=>r.code+":"+r.kills.length).join(" "))'; rm -f changed.txt live.txt; }
go() { echo "== $1"; m=$2; shift 2; env "$@" node --import ./lab/mockf.mjs tools/fetch.mjs a/data $m 2>&1 | grep "Live:\|POST\|Discord\|not a\|rror\|Logs:\|at " ; st; }
( go "only a dungeon log running" live STEP=2 ONLYD=1; go "raid, dungeon, pug: first kill" live STEP=2; go "nothing new" live STEP=3; go "second kill: no second post" live STEP=4
go "full round" "" STEP=4; go "pug linked in #logs" live STEP=4 LINKS=PUGPUG12345678; rm -rf a; mkdir a; git archive FETCH_HEAD data | tar -x -C a; go "already linked by hand (the other log)" live STEP=2 LINKS=LIVEtwo1234567 ) 2>&1 | sed 's/^/GOT /'
