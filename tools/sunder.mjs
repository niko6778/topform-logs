// Sunder Armor pr. kill: hvert kast på hver boss, stacks efter kastet, misses og hvornår den faldt af.
// Bruges af "Sunder Armor: the build-up" på raid leader-siden (site/sunder.js). Koster ca. 3 point pr. kill.
const NAMES = ['Sunder Armor', ...[1, 2, 3, 4, 5, 6, 7].map(r => `Sunder Armor (Rank ${r})`)].map(n => `'${n}'`).join(',');
const GAP = 10; // sekunder uden et slag på bossen = den var væk eller kunne ikke rammes
const REAL = 20; // slag på 1-3 skade betyder, at bossen er immun (Elder Minderels første minut)

export async function sunderFight(gql, code, id) {
  const data = []; let r, from = 0;
  for (let page = 0; from != null && page < 5; page++) {
    r = (await gql(`{ reportData { report(code:${JSON.stringify(code)}) { fights(fightIDs:[${id}]) { id startTime endTime } masterData { abilities { gameID name } actors { id name type subType petOwner } }
      e: events(dataType:All, fightIDs:[${id}], startTime:${from}, endTime:999999999, limit:10000, filterExpression:"ability.name in (${NAMES}) or (ability.id in (1,75) and type = 'damage' and source.disposition = 'friendly')") { data nextPageTimestamp } } } }`, {}, 3)).reportData.report;
    if (!r || !r.fights || !r.fights[0]) throw new Error('fight not found: ' + code);
    data.push(...r.e.data); from = r.e.nextPageTimestamp;
  }
  return sunderSummary(r, data);
}

export function sunderSummary(r, data) {
  const f = r.fights[0], actors = new Map(r.masterData.actors.map(a => [a.id, a]));
  const sunder = new Set(r.masterData.abilities.filter(a => /^Sunder Armor/.test(a.name)).map(a => a.gameID));
  const sec = t => Math.round((t - f.startTime) / 100) / 10, name = id => (actors.get(id) || {}).name || '?';
  const by = new Map();
  for (const e of data) { const a = actors.get(e.targetID); if (a && a.subType === 'Boss') (by.get(e.targetID) || by.set(e.targetID, []).get(e.targetID)).push(e); }
  const b = [];
  let lost = 0, all = 0; // kast, hvor loggen hverken viser en debuff eller et miss
  for (const [id, es] of by) {
    es.sort((x, y) => x.timestamp - y.timestamp);
    const mine = es.filter(e => sunder.has(e.abilityGameID)), casts = mine.filter(e => e.type === 'cast').map(e => ({ t: e.timestamp, s: e.sourceID, k: null }));
    for (const e of mine) if (e.type === 'damage') { const c = casts.find(c => c.k == null && c.s === e.sourceID && Math.abs(c.t - e.timestamp) < 400); if (c) c.k = -1; } // -1 = missede
    const out = [], changes = [];
    for (const e of mine) {
      const k = e.type === 'applydebuff' ? 1 : e.type === 'applydebuffstack' ? e.stack : e.type === 'removedebuff' ? 0 : null; if (k == null) continue;
      changes.push([e.timestamp, k]);
      if (!k) { out.push([e.timestamp, '', 0]); continue; }
      const c = casts.find(c => c.k == null && c.t <= e.timestamp + 5 && e.timestamp - c.t < 500);
      if (c) c.k = k; else out.push([e.timestamp, name(e.sourceID), k]);
    }
    // Resten fornyede den: stacks er, hvad der sad på bossen i forvejen
    for (const c of casts) { if (c.k == null) { const l = changes.filter(x => x[0] <= c.t).pop(); c.k = l && l[1] ? l[1] : -1; if (c.k < 0) lost++; } all++; out.push([c.t, name(c.s), c.k]); }
    // Hvornår kunne bossen rammes? Et hul på over 10 sekunder deler tiden op
    const hits = es.filter(e => (!sunder.has(e.abilityGameID) && e.amount >= REAL)).map(e => sec(e.timestamp)), on = [];
    for (const t of hits) { const l = on[on.length - 1]; if (l && t - l[1] <= GAP) l[1] = t; else on.push([t, t]); }
    if (on.length && on[0][0] < 8) on[0][0] = 0;
    b.push({ n: name(id), on, ev: out.sort((x, y) => x[0] - y[0]).map(([t, w, k]) => [sec(t), w, k]) });
  }
  return { v: 1, at: Date.now(), dur: Math.round((f.endTime - f.startTime) / 100) / 10, b: b.filter(x => x.on.length || x.ev.length), ...(lost > 2 && lost > all * 0.2 ? { partial: true } : {}) };
}
