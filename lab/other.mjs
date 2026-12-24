import fs from 'node:fs';
const { WCL_ID, WCL_SECRET } = process.env, API = 'https://www.warcraftlogs.com/api/v2/client';
let token, points, waited = true;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function gql(query, variables) {
  if (!token) token = (await (await fetch('https://www.warcraftlogs.com/oauth/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(WCL_ID.trim() + ':' + WCL_SECRET.trim()).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).json()).access_token;
  for (let i = 0; i < 700; i++) {
    const r = await fetch(API, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }'), variables }) });
    if (r.status === 429) { if (i % 50 === 0) console.log('429, waiting'); await sleep(4e3); continue; }
    const t = await r.text(), j = JSON.parse(t);
    if (j.errors) console.log('ERR', JSON.stringify(j.errors).slice(0, 400), query.slice(0, 300));
    const p = j.data && j.data.rateLimitData;
    if (p) { console.log(`cost ${points ? (p.pointsSpentThisHour - points).toFixed(1) : '?'} (at ${p.pointsSpentThisHour.toFixed(0)}) ${(t.length / 1e6).toFixed(2)} MB  ${(query.match(/dataType:\w+/g) || []).join()}`); points = p.pointsSpentThisHour; }
    if (p && !waited) { waited = true; if (p.pointsSpentThisHour > 850) { console.log('waiting for new points', p.pointsResetIn); await sleep((p.pointsResetIn + 2) * 1000); i--; continue; } }
    return j.data;
  }
}
const cut = (x, n = 1200) => (JSON.stringify(x) || '').slice(0, n);
// Overblik over en fremmed log, og en kompakt opsummering af alle bosskills i den
fs.mkdirSync('result', { recursive: true });
const code = 'mhcHVznQ7Z2Tfdar';
const m = (await gql(`{ reportData { report(code:"${code}") { title startTime endTime zone { name } guild { name } owner { name } fights { id encounterID name kill size difficulty startTime endTime bossPercentage fightPercentage averageItemLevel friendlyPlayers } masterData { actors { id name type subType petOwner } } } } }`)).reportData.report;
fs.writeFileSync('result/meta.json', JSON.stringify(m));
if (!m) { console.log('NOACCESS'); process.exit(0); }
console.log('META', m.title, new Date(m.startTime).toISOString(), m.zone && m.zone.name, m.guild && m.guild.name);
for (const f of m.fights.filter(f => f.encounterID || f.id === 34)) console.log('FIGHT', f.id, f.encounterID, f.name, f.kill, f.size, f.difficulty, Math.round((f.endTime - f.startTime) / 1000), f.bossPercentage, f.averageItemLevel);
