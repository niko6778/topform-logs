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
const all = [[N, 21], [N, 13], [N, 12], [REFERENCE.code, 38, 3349], [REFERENCE.code, 36, 3348], [REFERENCE.code, 34, 3347], ...[53, 47, 43, 31, 25, 22, 17, 13, 11, 8].map(i => [O, i]),
  ...Object.entries(REFERENCE.fights).filter(([, i]) => i < 34).map(([e, i]) => [REFERENCE.code, i, e]), [H, 5], [H, 6], [H, 9]];
for (const [c, i, enc] of all) try { const m = await mechFight(gql, c, i); fs.writeFileSync(`result/${enc ? `ref-${enc}-20-3` : `${c}-${i}`}.json`, JSON.stringify(enc ? { ...m, guild: REFERENCE.guild, code: c, fight: i } : m)); console.log('GOT', c, i); } catch (e) { console.log('FAIL', c, i, e.message); }
