// ---------- Udregninger ----------
const CRIT_TYPES = /crit/i;
const MISS_LIKE = /miss|dodge|parry|resist|immune|evade|block|deflect|reflect/i;

// Gør én evne fra en tabel om til faste tal: hits, crits, gennemsnit, misses
function abilityStats(e) {
  const hits = (e.hitCount || 0), ticks = (e.tickCount || 0);
  const critHits = (e.critHitCount || 0), critTicks = (e.critTickCount || 0);
  const landed = hits + ticks;
  const crits = critHits + critTicks;
  let normTotal = 0, normCount = 0, critTotal = 0, critCount = 0, partialResist = 0, glancing = 0, crushing = 0, blocked = 0;
  for (const h of e.hitdetails || []) {
    const isCrit = CRIT_TYPES.test(h.type || '');
    if (isCrit) { critTotal += h.total || 0; critCount += h.count || 0; } else { normTotal += h.total || 0; normCount += h.count || 0; }
    if (/glanc/i.test(h.type)) glancing += h.count || 0;
    if (/crush/i.test(h.type)) crushing += h.count || 0;
    if (/resist/i.test(h.type)) partialResist += h.count || 0;
    if (/block/i.test(h.type)) blocked += h.count || 0;
  }
  let misses = e.missCount || 0;
  const missBy = {};
  for (const m of e.missdetails || []) { missBy[m.type] = (missBy[m.type] || 0) + (m.count || 0); }
  if (!misses) misses = Object.values(missBy).reduce((a, b) => a + b, 0);
  const total = e.total || 0;
  const overheal = e.overheal || 0;
  // Hvis hitdetails mangler, gæt gennemsnit ud fra total
  const avgAll = landed ? total / landed : 0;
  const avgNormal = normCount ? normTotal / normCount : avgAll;
  const avgCrit = critCount ? critTotal / critCount : null; // null = ingen crits
  const uses = e.uses || e.casts || 0;
  return {
    id: e.guid, name: e.name, icon: e.abilityIcon || e.icon, type: e.type,
    total, overheal, uses, landed, hits, ticks, crits, misses, missBy,
    critPct: landed ? crits / landed : 0,
    // Forsøg = casts, eller hits + misses for ting uden casts (melee). Evner uden skade (Sunder, Taunt) bliver ellers 100 %.
    missPct: misses ? misses / Math.max(uses, hits + misses, 1) : 0,
    avgNormal, avgCrit, avgAll,
    perCast: uses ? total / uses : 0,
    glancing, crushing, partialResist, blocked,
    isPet: !!e.petOwner || !!e.pet,
  };
}

// Træk evne-listen ud af en tabel. Kæledyr (pets) lægges ind som egne rækker med "(pet)".
function tableAbilities(table) {
  const list = [];
  const add = (e, petName) => {
    if (e.entries && !e.hitCount && !e.uses && e.entries.length) { e.entries.forEach(x => add(x, petName || e.name)); return; }
    const s = abilityStats(e);
    if (petName) { s.name = `${s.name} (${petName})`; s.isPet = true; s.key = 'pet:' + s.id; } else s.key = String(s.id);
    list.push(s);
  };
  for (const e of table.entries || []) add(e);
  for (const pet of table.pets || []) for (const e of pet.entries || pet.abilities || []) add(e, pet.name || 'pet');
  return list.filter(a => a.total > 0 || a.uses > 0 || a.misses > 0);
}

// Samlet billede af én spillers fight
function summarize(pf, sourceID, fight) {
  const dur = Math.max(1, (fight.endTime - fight.startTime) / 1000);
  const abil = tableAbilities(pf.main);
  const total = abil.reduce((a, b) => a + b.total, 0);
  const overheal = abil.reduce((a, b) => a + b.overheal, 0);
  const landed = abil.reduce((a, b) => a + b.landed, 0);
  const crits = abil.reduce((a, b) => a + b.crits, 0);
  const misses = abil.reduce((a, b) => a + b.misses, 0);
  const hitsDirect = abil.reduce((a, b) => a + b.hits, 0);
  const me = (pf.all.entries || []).find(e => e.id === sourceID) || {};
  const activeMs = me.activeTime || me.activeTimeReduced || null;
  const casts = (pf.casts.entries || []).map(e => ({ id: e.guid, name: e.name, icon: e.abilityIcon || e.icon, count: e.total || e.hitCount || 0 }))
    .filter(c => c.count > 0);
  const auras = (pf.buffs.auras || pf.buffs.entries || []).map(a => ({
    id: a.guid, name: a.name, icon: a.abilityIcon || a.icon,
    uptime: Math.min(1, (a.totalUptime || 0) / ((pf.buffs.totalTime || dur * 1000) || 1)), uses: a.totalUses || 0,
  }));
  const takenAbil = tableAbilities(pf.taken);
  const taken = takenAbil.reduce((a, b) => a + b.total, 0);
  const crushes = takenAbil.reduce((a, b) => a + b.crushing, 0);
  const meleeTaken = takenAbil.filter(a => a.id === 1 || /melee/i.test(a.name));
  const deaths = (pf.deaths.entries || []).length;
  return {
    dur, total, perSec: total / dur, overheal, overhealPct: (total + overheal) ? overheal / (total + overheal) : 0,
    activePct: activeMs ? Math.min(1, activeMs / (dur * 1000)) : null,
    critPct: landed ? crits / landed : 0,
    missPct: (hitsDirect + misses) ? misses / (hitsDirect + misses) : 0,
    abil, casts, auras, taken, takenPerSec: taken / dur,
    crushPct: meleeTaken.reduce((a, b) => a + b.landed, 0) ? crushes / meleeTaken.reduce((a, b) => a + b.landed, 0) : 0,
    deaths,
  };
}

const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
const median = xs => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Sammenlign "mig" med top-spillerne evne for evne, og regn hvad forskellen er værd i DPS/HPS
function compareAbilities(me, tops) {
  const keys = new Map();
  for (const a of me.abil) keys.set(a.key, a.name);
  for (const t of tops) for (const a of t.abil) if (!keys.has(a.key)) keys.set(a.key, a.name);
  const rows = [];
  for (const [key, name] of keys) {
    const mine = me.abil.find(a => a.key === key);
    const theirs = tops.map(t => ({ t, a: t.abil.find(x => x.key === key) }));
    const have = theirs.filter(x => x.a);
    const share = x => x.a ? x.a.total / (x.t.total || 1) : 0;
    const row = {
      key, name, icon: (mine || (have[0] && have[0].a) || {}).icon,
      mine,
      usedBy: have.length, of: tops.length,
      myShare: mine ? mine.total / (me.total || 1) : 0,
      topShare: mean(theirs.map(share)),
      myCpm: mine ? mine.uses / (me.dur / 60) : 0,
      topCpm: mean(have.map(x => x.a.uses / (x.t.dur / 60))),
      myCrit: mine ? mine.critPct : null,
      topCrit: have.length ? mean(have.filter(x => x.a.landed).map(x => x.a.critPct)) : null,
      myMiss: mine ? mine.missPct : null,
      topMiss: have.length ? mean(have.map(x => x.a.missPct)) : null,
      myAvgHit: mine ? mine.avgNormal : null, topAvgHit: have.length ? mean(have.map(x => x.a.avgNormal)) : null,
      myAvgCrit: mine ? mine.avgCrit : null, topAvgCrit: have.some(x => x.a.crits) ? mean(have.filter(x => x.a.crits).map(x => x.a.avgCrit)) : null,
      myPerSec: mine ? mine.total / me.dur : 0, topPerSec: mean(theirs.map(x => x.a ? x.a.total / x.t.dur : 0)),
    };
    // Værdi i DPS – groft regnet ud fra dine egne tal, så ingen dobbelttælling mellem de tre:
    //  crit: hvis du havde top-spillernes crit% på de hits du landede
    //  miss: hvis du missede lige så lidt som dem
    //  casts: hvis du castede evnen lige så ofte som dem (kan tage tid fra andre evner!)
    if (mine && mine.landed && row.topCrit != null) {
      row.valCrit = mine.landed * (row.topCrit - mine.critPct) * Math.max(0, (mine.avgCrit != null ? mine.avgCrit : row.topAvgCrit || mine.avgNormal * 1.5) - mine.avgNormal) / me.dur;
    }
    if (mine && row.topMiss != null && mine.misses + mine.hits) {
      const tries = mine.hits + mine.misses;
      row.valMiss = tries * (mine.missPct - row.topMiss) * (mine.avgAll || 0) / me.dur;
    }
    const perCast = mine && mine.uses ? mine.total / mine.uses : mean(have.filter(x => x.a.uses).map(x => x.a.total / x.a.uses));
    if (row.topCpm || row.myCpm) row.valCasts = (row.topCpm - row.myCpm) * perCast / 60;
    rows.push(row);
  }
  rows.sort((a, b) => Math.max(b.myPerSec, b.topPerSec) - Math.max(a.myPerSec, a.topPerSec));
  return rows;
}

// Buffs/consumes: hvad har top-spillerne oppe, som du ikke har?
function compareAuras(me, tops) {
  const ids = new Map();
  for (const a of me.auras) ids.set(a.id, a);
  for (const t of tops) for (const a of t.auras) if (!ids.has(a.id)) ids.set(a.id, a);
  const rows = [];
  for (const [id, a] of ids) {
    const mine = me.auras.find(x => x.id === id);
    const theirs = tops.map(t => t.auras.find(x => x.id === id));
    rows.push({
      id, name: a.name, icon: a.icon,
      mine: mine ? mine.uptime : 0,
      top: mean(theirs.map(x => x ? x.uptime : 0)),
      haveCount: theirs.filter(x => x && x.uptime > 0.05).length, of: tops.length,
      consume: isConsume(a.name),
    });
  }
  rows.sort((x, y) => (y.top - y.mine) - (x.top - x.mine));
  return rows;
}

// Navne der lugter af consumables (flasks, elixirs, mad, potions, runer, olier m.m.)
const CONSUME_RE = /flask|elixir|potion|well fed|food|juju|firewater|zanza|mojo|rum\b|scroll|oil|sharpening|weightstone|rune|healthstone|nourished|drink|draught|tea\b|rage|fury of|greater arcane|mageblood|giant|mongoose|titans|wisdom|supreme power|shadow power|frost power|fire power|arcane elixir|stoneshield|fortitude of|spirit of/i;
const POTION_RE = /potion|rune|healthstone|draught|elixir of|bottled/i;
function isConsume(name) { return CONSUME_RE.test(name || ''); }

// Pauser mellem casts (fra events): hvor længe stod man stille?
function castGaps(events, fight, minGap = 2500) {
  const ts = events.map(e => e.timestamp).sort((a, b) => a - b);
  const gaps = [];
  let prev = fight.startTime;
  for (const t of ts) { if (t - prev >= minGap) gaps.push({ from: prev, to: t, len: t - prev }); prev = t; }
  if (fight.endTime - prev >= minGap) gaps.push({ from: prev, to: fight.endTime, len: fight.endTime - prev });
  return gaps;
}

// Gear: gennemsnitlig item level og manglende enchants
const ENCHANT_SLOTS = { 0: 'Head', 2: 'Shoulder', 4: 'Chest', 6: 'Legs', 7: 'Feet', 8: 'Wrist', 9: 'Hands', 14: 'Back', 15: 'Main hand' };
const SLOT_NAMES = ['Head', 'Neck', 'Shoulder', 'Shirt', 'Chest', 'Waist', 'Legs', 'Feet', 'Wrist', 'Hands', 'Ring', 'Ring', 'Trinket', 'Trinket', 'Back', 'Main hand', 'Off hand', 'Ranged', 'Tabard'];
function gearInfo(details) {
  const gear = (details && details.combatantInfo && details.combatantInfo.gear) || [];
  const real = gear.filter((g, i) => g && g.id && i !== 3 && i !== 18);
  const withIlvl = real.filter(g => g.itemLevel > 0);
  const ilvl = withIlvl.length ? mean(withIlvl.map(g => g.itemLevel)) : null;
  const missingEnchant = Object.entries(ENCHANT_SLOTS).filter(([i]) => gear[i] && gear[i].id && !gear[i].permanentEnchant).map(([, n]) => n);
  const trinkets = [gear[12], gear[13]].filter(g => g && g.id).map(g => g.id);
  return { gear, ilvl, missingEnchant, trinkets };
}

// GitHub-jobbet (tools/fetch.mjs) bruger de samme udregninger
if (typeof module !== 'undefined') module.exports = { summarize, gearInfo };
