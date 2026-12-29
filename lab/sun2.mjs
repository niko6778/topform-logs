import fs from 'node:fs';
import { sunderFight } from '../tools/sunder.mjs';
import { REFERENCE } from '../tools/mech.mjs';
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
// Prøve af tools/sunder.mjs på hele raidet 28/12 og målestokken (Unmuted + de to hurtigste)
const SITE = 'https://niko6778.github.io/topform-logs/data/', get = async f => { const r = await fetch(SITE + f); return r.ok ? r.json() : null; };
fs.mkdirSync('result', { recursive: true });
const ix = await get('index.json'), code = '2zBPjv7YhamZGcWy', rep = ix.reports.find(r => r.code === code);
const save = (n, x) => fs.writeFileSync(`result/${n}.json`, JSON.stringify(x));
const todo = [...rep.kills]; const work = async () => { while (todo.length) { const f = todo.shift(), key = `${f.enc}-${f.size || 0}-${f.diff || 0}`; try {
  save(`${code}-${f.id}`, await sunderFight(gql, code, f.id));
  const tops = ((await get(`raids/${key}.json`)) || { kills: [] }).kills, ref = { v: 1, kills: [], bad: [] };
  for (const t of [{ guild: REFERENCE.guild, code: REFERENCE.code, fightID: REFERENCE.fights[f.enc] }, ...tops]) { if (ref.kills.length >= 3) break; if (!t.fightID || ref.kills.some(k => k.guild === t.guild)) continue; try { const g = await sunderFight(gql, t.code, t.fightID); if (g.partial) throw new Error('partial'); ref.kills.push({ guild: t.guild, code: t.code, fight: t.fightID, dur: g.dur, b: g.b }); } catch (e) { ref.bad.push(t.code); console.log('GOT bad', t.guild, e.message); } }
  save(`ref-${key}`, ref); console.log('GOT', f.name, ref.kills.map(k => k.guild).join(', '));
} catch (e) { console.log('GOT FAIL', f.name, e.stack); } } };
await Promise.all([work(), work(), work(), work()]);
