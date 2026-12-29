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
// Hvor meget mere rammer fysiske slag ved 5 Sunder end ved 0? Kun almindelige træf (ikke crit/glancing), samme spiller og evne
const code = '2zBPjv7YhamZGcWy', ids = [1, 7, 24, 5, 19, 44, 50, 52];
const r = (await gql(`{ reportData { report(code:"${code}") { fights(fightIDs:[${ids}]) { id startTime } masterData { actors { id name type subType petOwner } abilities { gameID name type } } } } }`)).reportData.report;
const act = new Map(r.masterData.actors.map(a => [a.id, a])), ab = new Map(r.masterData.abilities.map(a => [a.gameID, a]));
const boss = id => (act.get(id) || {}).subType === 'Boss';
const pages = async (id, f) => { const o = []; let from = 0; while (from != null) { const e = (await gql(`{ reportData { report(code:"${code}") { e: events(fightIDs:[${id}], ${f}, startTime:${from}, endTime:99999999, limit:10000) { data nextPageTimestamp } } } }`)).reportData.report.e; o.push(...e.data); from = e.nextPageTimestamp; } return o; };
const all = [];
await Promise.all(ids.map(async id => {
  const [deb, dmg] = await Promise.all([pages(id, `dataType:Debuffs, hostilityType:Enemies, filterExpression:"ability.name in ('Sunder Armor','Faerie Fire')"`), pages(id, 'dataType:DamageDone')]);
  if (id === 1) console.log('GOT sample', JSON.stringify(dmg.find(e => e.abilityGameID === 1 && e.hitType === 1)));
  const st = new Map(), ff = new Map(), ev = [...deb.map(e => ({ ...e, d: 1 })), ...dmg].sort((a, b) => a.timestamp - b.timestamp || (b.d || 0) - (a.d || 0));
  for (const e of ev) { if (!boss(e.targetID)) continue;
    if (e.d) { const n = (ab.get(e.abilityGameID) || {}).name || ''; if (/Sunder/.test(n)) st.set(e.targetID, e.type === 'removedebuff' ? 0 : e.type === 'applydebuff' ? 1 : e.type === 'applydebuffstack' ? e.stack : st.get(e.targetID) || 5); else { const s = ff.get(e.targetID) || new Set(); const k = e.abilityGameID + '-' + e.sourceID; e.type === 'removedebuff' ? s.delete(k) : s.add(k); ff.set(e.targetID, s); } continue; }
    if (e.type !== 'damage' || e.hitType !== 1 || e.tick || (ab.get(e.abilityGameID) || {}).type != 1) continue;
    all.push({ f: id, p: act.get(e.sourceID).name, a: ab.get(e.abilityGameID).name, s: st.get(e.targetID) || 0, ff: (ff.get(e.targetID) || new Set()).size > 0, b: act.get(e.targetID).name, v: (e.amount || 0) + (e.absorbed || 0), u: e.unmitigatedAmount });
  }
}));
fs.mkdirSync('result', { recursive: true }); fs.writeFileSync('result/hits.json', JSON.stringify(all));
const avg = l => l.reduce((a, b) => a + b, 0) / l.length;
const cmp = (label, A, B, scope) => { const g = new Map(); for (const x of all) { if (!scope(x)) continue; const k = x.p + '|' + x.a, o = g.get(k) || g.set(k, [[], []]).get(k); if (A(x)) o[0].push(x.v); else if (B(x)) o[1].push(x.v); } let w = 0, s = 0, n = [0, 0]; for (const [, [a, b]] of g) if (a.length > 2 && b.length > 2) { const q = Math.min(a.length, b.length); s += q * Math.log(avg(a) / avg(b)); w += q; n[0] += a.length; n[1] += b.length; } console.log('GOT', label, w ? ((Math.exp(s / w) - 1) * 100).toFixed(1) + '%' : '-', 'hits', n.join('/')); };
const yes = () => true, white = x => x.a === 'Melee';
for (const [l, sc] of [['all abilities', yes], ['white hits', white]]) {
  cmp(l + ': 5+FF vs 0-1 noFF', x => x.s === 5 && x.ff, x => x.s < 2 && !x.ff, sc);
  cmp(l + ': 5+FF vs 0-1+FF', x => x.s === 5 && x.ff, x => x.s < 2 && x.ff, sc);
  cmp(l + ': 5+FF vs 5 noFF', x => x.s === 5 && x.ff, x => x.s === 5 && !x.ff, sc);
  cmp(l + ': 5 vs 2-4', x => x.s === 5 && x.ff, x => x.s > 1 && x.s < 5 && x.ff, sc);
}
const phys = await gql(`{ reportData { report(code:"${code}") { t: table(dataType:DamageDone, fightIDs:[1,7,24], viewBy:Ability) } } }`); const en = phys.reportData.report.t.data.entries; const tot = en.reduce((a, x) => a + x.total, 0), ph = en.filter(x => x.type == 1).reduce((a, x) => a + x.total, 0); console.log('GOT physical share', (ph / tot * 100).toFixed(1));
const bl = en.filter(x => x.type == 1 && /Rupture|Garrote|Deep Wound|Rend|Rip|Rake|Lacerate|Wound|Split/.test(x.name)).reduce((a, x) => a + x.total, 0); console.log('GOT bleeds share', (bl / tot * 100).toFixed(1));
