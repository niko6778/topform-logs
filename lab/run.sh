node --check tools/fetch.mjs || exit 1
git fetch -q --depth 1 origin gh-pages; mkdir -p a; git archive FETCH_HEAD data | tar -x -C a
export WCL_ID=x WCL_SECRET=y LOGS_URL=https://logs-url DISCORD_WEBHOOK=https://hook RAID_TIME=0 T0=$(( ($(date +%s) - 3600) * 1000 ))
st() { node -e 'const fs=require("fs"),j=JSON.parse(fs.readFileSync("a/data/index.json"));console.log("   posted",(j.posted||[]).join(),"| new:",j.reports.filter(r=>/LIVE|DUNG|PUG/.test(r.code)).map(r=>r.code+":"+r.kills.length).join(" "))'; }
go() { echo "== $1"; m=$2; shift 2; env "$@" node --import ./lab/mockf.mjs tools/fetch.mjs a/data $m 2>&1 | grep "Live:\|POST\|rror\|at " ; st; }
( go "only the log that started last" live STEP=2 HIDE=LIVEone1234567; go "the earlier one is added later" live STEP=2; go "again" live STEP=3; go "full round" "" STEP=3; go "next kill" live STEP=4; go "only one of them has the third kill" live STEP=6 HIDE=LIVEtwo1234567 ) 2>&1 | sed 's/^/GOT /'
