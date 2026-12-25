set -e
node --check tools/fetch.mjs
git fetch -q --depth 1 origin gh-pages; mkdir -p a; git archive FETCH_HEAD data | tar -x -C a; cp -r a b; mkdir -p result
sum() { node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1]+"/data/index.json"));console.log("GOT",process.argv[2],JSON.stringify(j.progress),"failed",Object.keys(j.failed||{}).length,"reports",j.reports.length);const fs=require("fs"),p=process.argv[1]+"/data/peers/";let e=0,t=0,n=0;for(const f of fs.readdirSync(p)){const x=JSON.parse(fs.readFileSync(p+f));n++;if(x.edge)e++;if(x.tops.length)t++}console.log("GOT  peers",n,"edge",e,"with tops",t)' "$1" "$2"; }
export WCL_ID=x WCL_SECRET=y LOGS_URL=
sum a before
for i in 1 2 3; do LABEL="ok-$i" node --import ./lab/mock.mjs tools/fetch.mjs a/data | grep "GOT\|Waiting\|Stopping\|All done\|Guides waiting\|rror" ; sum a "ok-$i"; done &
(for i in 1 2; do MOCK_FAIL=1 LABEL="fail-$i" node --import ./lab/mock.mjs tools/fetch.mjs b/data | grep "GOT\|Waiting\|Stopping\|All done\|rror"; sum b "fail-$i"; done) &
wait
