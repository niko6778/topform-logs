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
const want = JSON.parse(fs.readFileSync('lab/want.json'));
fs.mkdirSync('result', { recursive: true });
const base = ['Sunder Armor', 'Devastate', 'Expose Armor', 'Faerie Fire', 'Faerie Fire (Feral)', 'Curse of Recklessness', 'Curse of the Elements', 'Curse of Shadow', 'Demoralizing Shout', 'Demoralizing Roar', 'Thunder Clap', "Hunter's Mark", 'Gift of Arthas', 'Judgement of Wisdom', 'Judgement of the Crusader', 'Judgement of Light', 'Improved Scorch', "Winter's Chill", 'Fire Vulnerability', 'Scorpid Sting', 'Insect Swarm', 'Shadow Vulnerability', 'Mangle', 'Thunderfury', 'Annihilator', 'Armor Shatter', 'Armor Exposed'];
const names = base.flatMap(n => [n, ...[1, 2, 3, 4, 5, 6, 7].map(r => `${n} (Rank ${r})`)]).map(n => `\\"${n}\\"`).join(',');
const one = async ([code, ids]) => { try {
  const out = []; let from = 0, m;
  while (from != null) {
    m = (await gql(`{ reportData { report(code:"${code}") { fights(fightIDs:[${ids}]) { id encounterID name startTime endTime friendlyPlayers } masterData { actors { id name type subType petOwner } abilities { gameID name } }
      e: events(dataType:All, fightIDs:[${ids}], filterExpression:"ability.name in (${names})", startTime:${from}, endTime:99999999, limit:10000) { data nextPageTimestamp } } } }`)).reportData.report;
    out.push(...m.e.data); from = m.e.nextPageTimestamp;
  }
  const used = new Set(out.map(e => e.abilityGameID)), act = new Set(out.flatMap(e => [e.sourceID, e.targetID]));
  m.e = out.map(({ type, timestamp, sourceID, targetID, targetInstance, abilityGameID, stack, hitType, fight }) => ({ type, timestamp, sourceID, targetID, targetInstance, abilityGameID, stack, hitType, fight }));
  m.masterData.abilities = m.masterData.abilities.filter(a => used.has(a.gameID)); m.masterData.actors = m.masterData.actors.filter(a => act.has(a.id));
  fs.writeFileSync(`result/${code}.json`, JSON.stringify(m)); console.log('GOT', code, ids.length, out.length);
} catch (e) { console.log('GOT FAIL', code, e.stack); } };
const list = Object.entries(want); await one(list.find(x => x[0][0] === '2'));
const rest = list.filter(x => x[0][0] !== '2'); while (rest.length) await Promise.all(rest.splice(0, 4).map(one));
