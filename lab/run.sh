node lab/dav.mjs
git fetch -q --depth 1 origin gh-pages; mkdir -p a; git archive FETCH_HEAD data | tar -x -C a
RAID_TIME=1 node tools/fetch.mjs a/data live 2>&1 | sed 's/^/GOT live: /'
