// Boss-mekanikker pr. kill: hvem dispellede hvad (og hvor meget slap igennem), interrupts, hvem blev ramt af hvad, og deaths.
// Bruges af "Do better next time" på raid-siden (site/plan.js). Koster ca. 5-8 point pr. kill.
const q = s => JSON.stringify(String(s));
const plain = n => String(n || '').replace(/ \(Rank \d+\)$/, '');

// Et kill at sammenligne med: Unmuted tog alle 13 Hyjal-bosser 23/12-2026 uden en wipe i loggen.
// Bosser, der ikke er med her, sammenlignes med det hurtigste kill i raids/<boss>.json
export const REFERENCE = { guild: 'Unmuted', code: 'mhcHVznQ7Z2Tfdar', size: 20,
  fights: { 3337: 1, 3344: 3, 3339: 7, 3340: 12, 3338: 14, 3345: 18, 3346: 21, 3341: 24, 3342: 28, 3343: 32, 3347: 34, 3348: 36, 3349: 38 } };

// Skade, som loggen skriver på en spiller (den ramte, eller den der gav den videre), men som kommer fra bossen
const SPREAD = /^(Mycosis|Reeking Miasma|Fractured Soul|Arcane Bloom|Umbral Collapse|Lunar Collapse|Heaven's Wrath|Collapsing Star|Malignancy|Detonate|Tortured Mind|Spore Explosion)$/;
// Racials og trinkets, der kun virker på en selv, er ikke dispels
const SELF = /will to survive|luffa|stoneform|escape artist|will of the forsaken|insignia|medallion|every man|anti-venom/i;

export async function mechFight(gql, code, fightId) {
  const report = async (body, cost) => { const r = (await gql(`{ reportData { report(code:${q(code)}) { ${body} } } }`, {}, cost)).reportData.report; if (!r) throw new Error('report not found: ' + code); return r; };
  const F = `fightIDs:[${fightId}], startTime:0, endTime:999999999, limit:10000`;
  const KINDS = { disp: 'dataType:Dispels', int: 'dataType:Interrupts', deb: 'dataType:Debuffs', taken: 'dataType:DamageTaken', cast: 'dataType:Casts, hostilityType:Enemies', dead: 'dataType:Deaths' };
  const r = await report(`fights(fightIDs:[${fightId}]) { id startTime endTime friendlyPlayers } masterData { abilities { gameID name icon } actors { id name type subType petOwner } }
    ${Object.entries(KINDS).map(([k, t]) => `${k}: events(${F}, ${t}) { data nextPageTimestamp }`).join('\n')}`, 8);
  const f = r.fights && r.fights[0]; if (!f) throw new Error('fight not found');
  for (const k of Object.keys(KINDS)) {
    let next = r[k] && r[k].nextPageTimestamp;
    for (let page = 0; next && page < 8; page++) {
      const x = (await report(`x: events(fightIDs:[${fightId}], startTime:${next}, endTime:999999999, limit:10000, ${KINDS[k]}) { data nextPageTimestamp }`, 2)).x;
      r[k].data.push(...(x.data || [])); next = x.nextPageTimestamp;
    }
  }
  return mechSummary(r, f);
}

export function mechSummary(r, f) {
  const actors = new Map(r.masterData.actors.map(a => [a.id, a])), ab = new Map(r.masterData.abilities.map(a => [a.gameID, a]));
  const owner = id => { const a = actors.get(id); return a && a.petOwner != null ? actors.get(a.petOwner) : a; };
  const isPlayer = id => { const a = actors.get(id); return !!a && a.type === 'Player'; };
  const friendly = id => { const a = owner(id); return !!a && a.type === 'Player'; };
  const who = id => (owner(id) || {}).name || '?', nameOf = id => plain((ab.get(id) || {}).name || 'Spell ' + id), icon = id => (ab.get(id) || {}).icon;
  const ev = k => ((r[k] && r[k].data) || []), sec = t => Math.round((t - f.startTime) / 100) / 10;
  const row = (m, id, extra) => { const n = nameOf(id); return m.get(n) || m.set(n, { id, name: n, icon: icon(id), ...extra() }).get(n); };
  const add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  const out = { v: 1, at: Date.now(), dur: Math.round((f.endTime - f.startTime) / 1000) };

  // Dispels: kun debuffs på vores egne. "up" = hvor mange gange debuffen blev lagt på en spiller
  const disp = new Map(), since = new Map(), purge = new Map();
  for (const e of ev('disp')) {
    if (e.type !== 'dispel' || !friendly(e.sourceID) || SELF.test(nameOf(e.abilityGameID))) continue;
    const mine = friendly(e.targetID), x = row(mine ? disp : purge, e.extraAbilityGameID, () => ({ n: 0, up: 0, by: {}, w: [] }));
    x.n++; add(x.by, who(e.sourceID)); const spell = nameOf(e.abilityGameID); if (!x.w.includes(spell)) x.w.push(spell);
  }
  const waits = new Map(), gone = new Map();
  for (const e of ev('disp')) if (e.type === 'dispel' && isPlayer(e.targetID)) gone.set(`${nameOf(e.extraAbilityGameID)}|${e.targetID}|${Math.round(e.timestamp / 100)}`, 1);
  for (const e of ev('deb')) {
    const x = disp.get(nameOf(e.abilityGameID)); if (!x || !isPlayer(e.targetID)) continue;
    const key = `${x.name}|${e.targetID}`;
    if (e.type === 'applydebuff') { x.up++; since.set(key, e.timestamp); }
    else if (e.type === 'removedebuff' && since.has(key)) {
      const t = Math.round(e.timestamp / 100);
      if ([t - 1, t, t + 1].some(y => gone.has(`${key}|${y}`))) { const w = waits.get(x.name) || waits.set(x.name, []).get(x.name); w.push(e.timestamp - since.get(key)); }
      since.delete(key);
    }
  }
  const list = m => [...m.values()].sort((a, b) => b.n - a.n);
  out.disp = list(disp).map(x => { const w = waits.get(x.name) || []; return { ...x, up: Math.max(x.up, x.n), ...(w.length ? { wait: Math.round(w.reduce((a, b) => a + b, 0) / w.length / 100) / 10 } : {}) }; });
  out.purge = list(purge).map(({ up, ...x }) => x);

  // Fjendens kast: tidspunkter (til kald) og hvor mange der blev færdige
  const casts = new Map();
  for (const e of ev('cast')) if (e.type === 'cast' && !friendly(e.sourceID) && e.abilityGameID > 1) { const x = row(casts, e.abilityGameID, () => ({ all: 0, t: [] })); x.all++; const t = sec(e.timestamp); if (!x.t.length || t - x.t[x.t.length - 1] > 2) x.t.push(t); }
  const ints = new Map();
  for (const e of ev('int')) if (e.type === 'interrupt' && friendly(e.sourceID) && !friendly(e.targetID)) { const x = row(ints, e.extraAbilityGameID, () => ({ n: 0, by: {} })); x.n++; add(x.by, who(e.sourceID)); }
  out.int = list(ints).map(x => ({ ...x, done: (casts.get(x.name) || { all: 0 }).all }));
  out.casts = Object.fromEntries([...casts.values()].filter(x => x.t.length <= 14).map(x => [x.name, x.t.map(Math.round)]));

  // Hvem blev ramt af hvad (kun skade fra fjender; egne sappers, runes og fald er ikke mekanikker)
  const hits = new Map(), last = new Map();
  for (const e of ev('taken')) {
    if (!isPlayer(e.targetID)) continue;
    const dmg = (e.amount || 0) + (e.absorbed || 0); if (!dmg) continue;
    const n = nameOf(e.abilityGameID), l = last.get(e.targetID) || last.set(e.targetID, []).get(e.targetID); l.push([e.timestamp, n, e.amount || 0]);
    if (!SPREAD.test(n) && (!actors.get(e.sourceID) || friendly(e.sourceID) || !(e.sourceID > 0))) continue;
    const x = row(hits, e.abilityGameID, () => ({ n: 0, dmg: 0, who: {} })), p = x.who[who(e.targetID)] = x.who[who(e.targetID)] || [0, 0];
    x.n++; x.dmg += dmg; p[0]++; p[1] += dmg;
  }
  out.hits = [...hits.values()].sort((a, b) => b.dmg - a.dmg).slice(0, 20);
  out.dead = ev('dead').filter(e => e.type === 'death' && isPlayer(e.targetID)).map(e => {
    const l = (last.get(e.targetID) || []).filter(([t]) => t <= e.timestamp + 50 && t > e.timestamp - 5000).slice(-6);
    // Spirit of Redemption: priesten "dør" i loggen ca. 15 sekunder efter det slag, der dræbte
    const l0 = l.length ? null : (last.get(e.targetID) || []).filter(([t]) => t <= e.timestamp && t > e.timestamp - 17000).pop();
    return { n: who(e.targetID), t: Math.round(sec(e.timestamp)), by: e.killingAbilityGameID ? nameOf(e.killingAbilityGameID) : l.length ? l[l.length - 1][1] : l0 ? l0[1] : null, last: l.map(([t, n, a]) => [Math.round((e.timestamp - t) / 100) / 10, n, a]) };
  });
  return out;
}
