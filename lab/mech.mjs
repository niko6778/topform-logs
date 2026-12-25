// Afprøver tools/mech.mjs på Hyjal-killene hos os og Unmuted
import fs from 'node:fs';
import { mechFight, REFERENCE } from '../tools/mech.mjs';
const { WCL_ID, WCL_SECRET } = process.env;
fs.mkdirSync('result', { recursive: true });
const token = (await (await fetch('https://www.warcraftlogs.com/oauth/token', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(WCL_ID.trim() + ':' + WCL_SECRET.trim()).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })).json()).access_token;
async function gql(query) {
  for (;;) {
    const r = await fetch('https://www.warcraftlogs.com/api/v2/client', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { pointsSpentThisHour pointsResetIn } }') }) });
    if (r.status === 429) { await new Promise(x => setTimeout(x, 4000)); continue; }
    const j = await r.json(); if (j.errors) console.log('ERR', JSON.stringify(j.errors).slice(0, 400));
    console.log('points', j.data.rateLimitData.pointsSpentThisHour); return j.data;
  }
}
const O = 'mLpWqwNKH8tCkn13', N = 'nkqN1WtrFMKRZL4a', H = 'H2R1w3Qrhkv9fXcC';
const all = [[O, 17], [N, 21], [O, 13], [O, 22], [O, 25], [O, 47], [N, 13], [O, 43], [REFERENCE.code, 3, 3344], [REFERENCE.code, 18, 3345], [REFERENCE.code, 21, 3346], [REFERENCE.code, 7, 3339], [REFERENCE.code, 24, 3341]];
for (const [c, i, enc] of all) try { const m = await mechFight(gql, c, i); fs.writeFileSync(`result/${enc ? `ref-${enc}-20-3` : `${c}-${i}`}.json`, JSON.stringify(enc ? { ...m, guild: REFERENCE.guild, code: c, fight: i } : m)); console.log('GOT', c, i); } catch (e) { console.log('FAIL', c, i, e.message); }
