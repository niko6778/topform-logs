// Kan vi finde spillere på et niveau under verdens top 2000 ved at søge smallere (region, server, item level)?
const { WCL_ID, WCL_SECRET } = process.env, out = [];
const log = s => { out.push(s); console.log(s); };
const tok = (await (await fetch('https://www.warcraftlogs.com/oauth/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${WCL_ID.trim()}:${WCL_SECRET.trim()}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).json()).access_token;
let last = null;
async function ask(label, cls, spec, args) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch('https://www.warcraftlogs.com/api/v2/client', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ worldData { encounter(id:3349) { characterRankings(className:"${cls}", specName:"${spec}", metric:dps, size:20, difficulty:3, ${args}) } } rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }` }) });
    if (res.status === 429) { console.log('429, waiting'); await new Promise(r => setTimeout(r, 60e3)); continue; }
    const j = await res.json(), rl = j.data && j.data.rateLimitData, cr = j.data && j.data.worldData.encounter && j.data.worldData.encounter.characterRankings;
    const cost = rl && last != null ? (rl.pointsSpentThisHour - last).toFixed(2) : '?'; if (rl) last = rl.pointsSpentThisHour;
    const r = (cr && cr.rankings) || [];
    log(`GOT ${label} | ${spec} ${args} | cost ${cost} | ${cr && cr.error ? 'ERROR ' + cr.error : `count ${cr && cr.count} more ${cr && cr.hasMorePages} n ${r.length} amount ${r[0] && Math.round(r[0].amount)}..${r.length && Math.round(r[r.length - 1].amount)} il ${r[0] && r[0].bracketData}..${r.length && r[r.length - 1].bracketData} srv ${r[0] && r[0].server && r[0].server.name + '/' + r[0].server.region}`} ${j.errors ? 'ERR ' + j.errors.map(e => e.message).join('; ').slice(0, 200) : ''}`);
    return cr;
  }
}
for (const [cls, spec] of [['Shaman', 'Enhancement'], ['Mage', 'Arcane']]) {
  await ask('world', cls, spec, 'page:20'); await ask('fail', cls, spec, 'page:33');
  for (const p of [1, 20]) await ask('eu', cls, spec, `serverRegion:"EU", page:${p}`);
  for (const p of [1, 5, 12, 20]) await ask('server', cls, spec, `serverRegion:"EU", serverSlug:"pvp", page:${p}`);
  for (const b of [1, 5, 61, 62]) await ask('bracket', cls, spec, `bracket:${b}, page:1`);
  await ask('bracket20', cls, spec, 'bracket:62, page:20');
}
