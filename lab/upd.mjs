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
// updateSunder fra tools/fetch.mjs, kørt for sig selv på en midlertidig mappe
import { sunderFight } from '../tools/sunder.mjs';
import { REFERENCE } from '../tools/mech.mjs';
const src = fs.readFileSync('tools/fetch.mjs', 'utf8'), body = src.slice(src.indexOf('async function updateSunder'), src.indexOf('// De hurtigste kills i verden på samme boss'));
const raidKey = f => `${f.enc}-${f.size || 0}-${f.diff || 0}`, disk = new Map(); let calls = 0;
disk.set('raids/3346-20-3.json', { kills: [{ guild: 'Nope', code: 'xxxxxxxxxxxxxxxx', fightID: 1 }, ...(await (await fetch('https://niko6778.github.io/topform-logs/data/raids/3346-20-3.json')).json()).kills] });
const read = (f, d) => disk.has(f) ? JSON.parse(JSON.stringify(disk.get(f))) : d, write = (f, x) => disk.set(f, x), attempt = async (w, fn) => { try { return await fn(); } catch (e) { console.log('GOT skipped', w, e.message); return null; } };
const g2 = (...a) => { calls++; return gql(...a); };
const run = new Function('read', 'write', 'attempt', 'gql', 'sunderFight', 'REFERENCE', 'raidKey', body + '; return updateSunder;')(read, write, attempt, g2, sunderFight, REFERENCE, raidKey);
const F = [[{ code: '2zBPjv7YhamZGcWy' }, { id: 19, enc: 3346, size: 20, diff: 3, name: 'Ancient of Decay' }], [{ code: 'pug', pug: true }, { id: 1, enc: 1, name: 'pug' }]];
await run(F); const a = calls; await run(F);
const ref = disk.get('sunder/ref-3346-20-3.json'); console.log('GOT', [...disk.keys()].join(' '), '| calls', a, 'then', calls - a, '| refs', ref.kills.map(k => k.guild).join(), 'bad', ref.bad.join());
fs.mkdirSync('result', { recursive: true }); fs.writeFileSync('result/x.txt', 'x');
