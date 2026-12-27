node --check tools/fetch.mjs || exit 1
git fetch -q --depth 1 origin gh-pages; mkdir -p a; git archive FETCH_HEAD data | tar -x -C a
d() { node -e 'const j=JSON.parse(require("fs").readFileSync("a/data/index.json"));const k=j.reports.flatMap(r=>r.kills.map(x=>[r.code,x.enc,r.start+x.endTime]));let n=0;k.forEach((a,i)=>k.slice(i+1).forEach(b=>{if(a[1]===b[1]&&Math.abs(a[2]-b[2])<3e4)n++}));console.log("GOT kills",k.length,"doubles",n,j.reports.filter(r=>/^(4Wch|yrWC|38ZK|7q48)/.test(r.code)).map(r=>r.code.slice(0,4)+":"+r.kills.length).join(" "))'; }
d; WCL_ID=x WCL_SECRET=y STEP=2 T0=$(( ($(date +%s) - 3600) * 1000 )) RAID_TIME=0 node --import ./lab/mockf.mjs tools/fetch.mjs a/data live | sed 's/^/GOT /'; d
