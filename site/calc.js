// ---------- Udregninger ----------
// Bruges både af siden og af GitHub-jobbet (tools/fetch.mjs), så alt her er rene funktioner uden HTML.
const CRIT_TYPES = /crit/i;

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
    glancing, crushing, partialResist, blocked,
  };
}

// Træk evne-listen ud af en tabel. Kæledyr (pets) lægges ind som egne rækker med "(pet)".
function tableAbilities(table) {
  const list = [];
  const add = (e, petName) => {
    if (e.entries && !e.hitCount && !e.uses && e.entries.length) { e.entries.forEach(x => add(x, petName || e.name)); return; }
    const s = abilityStats(e);
    if (e.entries && e.entries.length && !petName) s.subs = e.entries.slice(0, 12).map(x => x.name); // pets og totems: hvad de brugte (simulatoren kender dyret på det)
    if (petName) { s.name = `${s.name} (${petName})`; s.key = 'pet:' + s.id; } else s.key = String(s.id);
    list.push(s);
  };
  for (const e of (table && table.entries) || []) add(e);
  for (const pet of (table && table.pets) || []) for (const e of pet.entries || pet.abilities || []) add(e, pet.name || 'pet');
  return list.filter(a => a.total > 0 || a.uses > 0 || a.misses > 0);
}

// Hvor mange procent mere/mindre a er end b (fx "37%")
const relPct = (a, b) => (b ? Math.round(Math.abs(1 - a / b) * 100) : 100) + '%';

// Talentpoint pr. træ (fx 21/30/0). WCL giver dem som [{id|guid: point}, …] for de tre træer.
function talentSplit(t) {
  if (!Array.isArray(t) || !t.length) return null;
  const n = t.map(x => (typeof x === "number" ? x : x && (x.id ?? x.guid ?? x.points ?? x.rank)));
  return n.length === 3 && n.every(v => Number.isFinite(v) && v >= 0 && v <= 61) && n.some(v => v > 0) ? n : null;
}

// Bossernes auto-slag på en tank, talt op efter hvordan de landede. Et blokeret hit står som "Blocked Hit" e.l.
function swingsOf(taken) {
  const o = { n: 0, hit: 0, crit: 0, crush: 0, block: 0, dodge: 0, parry: 0, miss: 0 };
  for (const e of (taken && taken.entries) || []) {
    if (e.guid !== 1 && !/^melee$/i.test(e.name || '')) continue;
    for (const d of [...(e.hitdetails || []), ...(e.missdetails || [])]) {
      const t = String(d.type || ''), c = d.count || 0;
      const k = /crush/i.test(t) ? 'crush' : /block/i.test(t) ? 'block' : /dodge/i.test(t) ? 'dodge' : /parr/i.test(t) ? 'parry' : /crit/i.test(t) ? 'crit' : /miss/i.test(t) ? 'miss' : /hit|glanc|absorb/i.test(t) ? 'hit' : null;
      if (k) { o[k] += c; o.n += c; }
    }
  }
  return o.n ? o : null;
}
// Skade pr. fjende: [[navn, skade]], størst først
function targetsOf(table) {
  const m = new Map();
  for (const e of (table && table.entries) || []) if (e.total > 0) m.set(e.name, (m.get(e.name) || 0) + e.total);
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, v]) => [n, Math.round(v)]);
}

// Samlet billede af én spillers fight.
// pf: { main, casts, buffs (targetID = buffs PÅ spilleren), taken?, allEntry (fra den fælles tabel: activeTime + gear), deaths (antal), events? }
function summarize(pf, fight) {
  const dur = Math.max(1, (fight.endTime - fight.startTime) / 1000);
  const abil = tableAbilities(pf.main);
  const sum = k => abil.reduce((a, b) => a + b[k], 0);
  const total = sum('total'), overheal = sum('overheal'), landed = sum('landed'), crits = sum('crits'), misses = sum('misses'), hits = sum('hits');
  const all = pf.allEntry || {};
  const activeMs = all.activeTime || all.activeTimeReduced || null;
  const casts = ((pf.casts && pf.casts.entries) || []).map(e => ({ id: e.guid, name: e.name, icon: e.abilityIcon || e.icon, count: e.total || e.hitCount || 0 }))
    .filter(c => c.count > 0);
  const tt = (pf.buffs && pf.buffs.totalTime) || dur * 1000;
  const auras = ((pf.buffs && pf.buffs.auras) || []).map(a => ({
    id: a.guid, name: a.name, icon: a.abilityIcon || a.icon,
    uptime: Math.min(1, (a.totalUptime || 0) / tt), uses: a.totalUses || 0,
  }));
  // Debuffs du lægger på fjender (curses, Sunder Armor, DoTs). Oppetid i forhold til kampen, på tværs af fjender.
  const dt = (pf.debuffs && pf.debuffs.totalTime) || dur * 1000;
  const debuffs = ((pf.debuffs && pf.debuffs.auras) || []).map(a => ({ id: a.guid, name: a.name, icon: a.abilityIcon || a.icon, uptime: Math.min(1, (a.totalUptime || 0) / dt), uses: a.totalUses || 0 }))
    .filter(a => a.uptime > 0.005 || a.uses > 0);
  const takenAbil = tableAbilities(pf.taken);
  const taken = takenAbil.reduce((a, b) => a + b.total, 0);
  const meleeTaken = takenAbil.filter(a => a.id === 1 || /melee/i.test(a.name));
  const meleeLanded = meleeTaken.reduce((a, b) => a + b.landed, 0);
  const s = {
    dur, total, perSec: total / dur, overheal, overhealPct: (total + overheal) ? overheal / (total + overheal) : 0,
    activePct: activeMs ? Math.min(1, activeMs / (dur * 1000)) : null,
    critPct: landed ? crits / landed : 0,
    missPct: (hits + misses) ? misses / (hits + misses) : 0,
    abil, casts, auras, ...(pf.debuffs ? { debuffs } : {}),
    taken, takenPerSec: taken / dur,
    crushPct: meleeLanded ? meleeTaken.reduce((a, b) => a + b.crushing, 0) / meleeLanded : 0,
    deaths: pf.deaths || 0,
    gear: gearInfo(all.gear || []),
    tal: talentSplit(all.talents || pf.talents),
  };
  // Tanks: hvordan bossernes slag landede (hits, crits, crushing, block, dodge, parry, miss)
  if (pf.taken) { const w = swingsOf(pf.taken); if (w) s.swings = w; }
  if (pf.tgt) s.tgt = targetsOf(pf.tgt);
  if (pf.events) s.ev = pf.events.filter(e => e.type === 'cast').map(e => [e.timestamp - fight.startTime, e.abilityGameID]);
  return s;
}

const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
const meanOrNull = xs => (xs.length ? mean(xs) : null);
// Det mest almindelige element i en liste, og hvor mange der har det
function mostCommon(xs) {
  const c = new Map();
  for (const x of xs) if (x != null && x !== '') c.set(x, (c.get(x) || 0) + 1);
  let best = null, n = 0;
  for (const [k, v] of c) if (v > n) { best = k; n = v; }
  return { value: best, count: n };
}

// Sammenlign "mig" med andre evne for evne, og regn hvad forskellen er værd i DPS/HPS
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
      key, id: (mine || (have[0] && have[0].a) || {}).id, name, icon: (mine || (have[0] && have[0].a) || {}).icon,
      mine,
      usedBy: have.length, of: tops.length,
      myShare: mine ? mine.total / (me.total || 1) : 0,
      topShare: mean(theirs.map(share)),
      myCpm: mine ? mine.uses / (me.dur / 60) : 0,
      topCpm: mean(theirs.map(x => (x.a ? x.a.uses : 0) / (x.t.dur / 60))),
      myCrit: mine && mine.landed ? mine.critPct : null,
      topCrit: meanOrNull(have.filter(x => x.a.landed).map(x => x.a.critPct)),
      myMiss: mine ? mine.missPct : null,
      topMiss: meanOrNull(have.map(x => x.a.missPct)),
      myAvgHit: mine ? mine.avgNormal : null, topAvgHit: meanOrNull(have.map(x => x.a.avgNormal)),
      myAvgCrit: mine ? mine.avgCrit : null, topAvgCrit: meanOrNull(have.filter(x => x.a.crits).map(x => x.a.avgCrit)),
      myPerSec: mine ? mine.total / me.dur : 0, topPerSec: mean(theirs.map(x => x.a ? x.a.total / x.t.dur : 0)),
      myOverheal: mine && (mine.total + mine.overheal) ? mine.overheal / (mine.total + mine.overheal) : null,
      topOverheal: meanOrNull(have.filter(x => x.a.total + x.a.overheal).map(x => x.a.overheal / (x.a.total + x.a.overheal))),
    };
    // Værdi i DPS – groft regnet ud fra dine egne tal, så ingen dobbelttælling mellem de tre:
    //  crit: hvis du havde deres crit% på de hits du landede
    //  miss: hvis du missede lige så lidt som dem
    //  casts: hvis du castede evnen lige så ofte som dem (kan tage tid fra andre evner!)
    if (mine && mine.landed && row.topCrit != null) {
      row.valCrit = mine.landed * (row.topCrit - mine.critPct) * Math.max(0, (mine.avgCrit != null ? mine.avgCrit : row.topAvgCrit || mine.avgNormal * 1.5) - mine.avgNormal) / me.dur;
    }
    if (mine && row.topMiss != null && mine.misses + mine.hits) {
      const tries = Math.max(mine.uses, mine.hits + mine.misses);
      row.valMiss = tries * (mine.missPct - row.topMiss) * (mine.avgAll || 0) / me.dur;
    }
    const perCast = mine && mine.uses ? mine.total / mine.uses : mean(have.filter(x => x.a.uses).map(x => x.a.total / x.a.uses));
    if (row.topCpm || row.myCpm) row.valCasts = (row.topCpm - row.myCpm) * perCast / 60;
    rows.push(row);
  }
  rows.sort((a, b) => Math.max(b.myPerSec, b.topPerSec) - Math.max(a.myPerSec, a.topPerSec));
  return rows;
}

// Buffs/consumes: hvad har de andre oppe, som du ikke har?
function compareAuras(me, tops) {
  const ids = new Map();
  for (const a of me.auras) ids.set(a.name, a); // på navn, så ranks med hvert sit ID tælles som én
  for (const t of tops) for (const a of t.auras) if (!ids.has(a.name)) ids.set(a.name, a);
  const rows = [];
  for (const [name, a] of ids) {
    const mine = me.auras.find(x => x.name === name);
    const theirs = tops.map(t => t.auras.find(x => x.name === name));
    rows.push({
      id: a.id, name: a.name, icon: a.icon,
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
const CONSUME_RE = /flask|elixir|potion|well fed|juju|firewater|zanza|mojo|\brum\b|scroll of|oil\b|sharpening|weightstone|\brune\b|healthstone|nourished|draught|greater arcane|mageblood|of the giants|mongoose|titans|supreme power|shadow power|frost power|fire power|stoneshield|stout|dumpling|steak|feast|sapper|dynamite|^greater (strength|agility|armor|intellect)$/i;
const POTION_RE = /potion|\brune\b|healthstone|draught|sapper|dynamite/i;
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

// Rigtig stilstand: tid hvor man hverken caster (fra cast-start), channeler eller er i global cooldown.
// ev/bc: [[tid, spell-id]] for casts og cast-starter (bc kan mangle i ældre data). nameFn: id → navn.
const CHANNEL_MS = { 'Mind Flay': 3000, 'Arcane Missiles': 5000, 'Drain Life': 5000, 'Drain Mana': 5000, 'Drain Soul': 15000, 'Health Funnel': 10000,
  'Blizzard': 8000, 'Hurricane': 10000, 'Tranquility': 10000, 'Volley': 6000, 'Rain of Fire': 8000, 'Evocation': 8000, 'First Aid': 8000, 'Penance': 2000,
  'Hellfire': 15000, 'Starshards': 6000, 'Wrack': 5000 }; // Wrack: channel i WoW Forever (set ~5 s i loggene)
// Lært fra loggene: hvor længe folk typisk er optaget efter en spell (channels som Wrack og Hellfire, som ikke står på listen)
const CHANNEL_LEARNED = new Map();
function learnChannels(players) {
  const delays = new Map();
  for (const s of players) {
    if (!s || !s.ev || s.ev.length < 10) continue;
    const names = new Map((s.casts || []).map(c => [c.id, c.name]));
    for (let i = 0; i + 1 < s.ev.length; i++) {
      const n = names.get(s.ev[i][1]); if (!n) continue;
      (delays.get(n) || delays.set(n, []).get(n)).push(s.ev[i + 1][0] - s.ev[i][0]);
    }
  }
  for (const [n, xs] of delays) {
    if (xs.length < 6) continue;
    xs.sort((a, b) => a - b);
    const med = xs[Math.floor(xs.length / 2)];
    const steady = xs.filter(x => Math.abs(x - med) <= med * 0.3).length / xs.length; // channels tager altid lige lang tid
    if (med >= 2200 && steady >= 0.6) CHANNEL_LEARNED.set(n, Math.min(15000, med));
  }
}
function idleGaps(ev, bc, nameFn, endMs, minGap = 2000) {
  const spans = [];
  for (const [t, id] of ev || []) { const n = nameFn(id); spans.push([t, t + Math.max(1500, CHANNEL_MS[n] || CHANNEL_LEARNED.get(n) || 0)]); }
  const casts = (ev || []).slice().sort((a, b) => a[0] - b[0]);
  for (const [bt, id] of bc || []) { const c = casts.find(([t, cid]) => cid === id && t >= bt && t - bt < 6000); if (c) spans.push([bt, c[0]]); }
  spans.sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let busy = 0;
  for (const [s, e] of spans) { if (s - busy >= minGap) gaps.push({ from: busy, to: s, len: s - busy }); busy = Math.max(busy, e); }
  if (endMs - busy >= minGap) gaps.push({ from: busy, to: endMs, len: endMs - busy });
  return gaps;
}

// ---------- Gear ----------
const SLOT_NAMES = ['Head', 'Neck', 'Shoulder', 'Shirt', 'Chest', 'Waist', 'Legs', 'Feet', 'Wrist', 'Hands', 'Ring 1', 'Ring 2', 'Trinket 1', 'Trinket 2', 'Back', 'Main hand', 'Off hand', 'Ranged', 'Tabard'];
// Slots hvor man (næsten) altid kan få en enchant. Andre slots tjekkes kun, hvis de fleste andre har en der.
const ENCHANT_SLOTS = [0, 2, 4, 6, 7, 8, 9, 14, 15];
function gearInfo(gear) {
  const items = (gear || []).map((g, i) => (g && g.id ? {
    slot: g.slot != null ? g.slot : i, id: g.id, name: g.name || '', icon: g.icon || '', q: g.quality, il: g.itemLevel || 0,
    ench: g.permanentEnchantName || (g.permanentEnchant ? '#' + g.permanentEnchant : ''),
    temp: g.temporaryEnchantName || (g.temporaryEnchant ? '#' + g.temporaryEnchant : ''),
    gems: (g.gems || []).length || 0, set: g.setID || undefined,
  } : null)).filter(g => g && g.slot !== 3 && g.slot !== 18);
  const withIl = items.filter(g => g.il > 0);
  return {
    items,
    ilvl: withIl.length ? mean(withIl.map(g => g.il)) : null,
    missingEnchant: items.filter(g => ENCHANT_SLOTS.includes(g.slot) && !g.ench).map(g => SLOT_NAMES[g.slot]),
    trinkets: items.filter(g => g.slot === 12 || g.slot === 13).map(g => g.id),
  };
}
// Slot for slot: dit item og din enchant mod det de andre har
function compareGear(me, tops) {
  const rows = [];
  const others = tops.filter(t => t.gear && t.gear.items && t.gear.items.length);
  for (let slot = 0; slot < 18; slot++) {
    if (slot === 3) continue;
    const mine = me.gear.items.find(g => g.slot === slot);
    const theirs = others.map(t => t.gear.items.find(g => g.slot === slot)).filter(Boolean);
    if (!mine && !theirs.length) continue;
    const enchanted = theirs.filter(g => g.ench);
    const ench = mostCommon(enchanted.map(g => g.ench));
    const temp = mostCommon(theirs.filter(g => g.temp).map(g => g.temp));
    const item = mostCommon(theirs.map(g => g.name || g.id));
    const row = {
      slot, name: SLOT_NAMES[slot], mine,
      topIl: meanOrNull(theirs.filter(g => g.il).map(g => g.il)),
      enchShare: theirs.length ? enchanted.length / theirs.length : 0,
      ench, temp, item, n: theirs.length,
    };
    // Hvad skal du gøre?
    const shouldEnchant = ENCHANT_SLOTS.includes(slot) || row.enchShare >= 0.5;
    if (mine && !mine.ench && shouldEnchant && (row.enchShare >= 0.3 || !theirs.length)) row.todo = ench.value ? `Enchant it – most use “${ench.value}”` : 'No enchant';
    else if (mine && mine.ench && ench.value && ench.count >= Math.max(2, theirs.length * 0.5) && mine.ench !== ench.value) row.hint = `Most use “${ench.value}”`;
    if (mine && (slot === 15 || slot === 16) && !mine.temp && temp.value && temp.count >= Math.max(2, theirs.length * 0.4)) row.todo = (row.todo ? row.todo + '. ' : '') + `Weapon buff: most use “${temp.value}”`;
    rows.push(row);
  }
  return rows;
}

// ---------- Rotations-coach ----------
// Laver konkrete råd ud fra forskellene mellem dig og dem du sammenlignes med.
// Hver råd: { kind, title, text, value (DPS/HPS, kan mangle), icon }
function castTimes(ev) {
  const m = new Map();
  for (const [t, id] of ev || []) (m.get(id) || m.set(id, []).get(id)).push(t);
  return m;
}
const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// Warcraft Logs kalder en druid "Feral", også når de tanker i bear form. Ud fra casts: flest bear-angreb = Guardian-tank.
const BEAR_RE = /^(maul|swipe|lacerate|growl|demoralizing roar|primal bite|frenzied regeneration|challenging roar|bash|enrage)$/i;
const CAT_RE = /^(shred|rake|rip|ferocious bite|claw|tiger's fury|ravage|pounce|mangle \(cat\)|shifting power)$/i;
function fixSpec(p) {
  const s = p.s || p;
  if (p.cls !== 'Druid' || p.role === 'healers' || p.spec === 'Guardian') return { spec: p.spec, role: p.role };
  const n = re => (s.casts || []).filter(c => re.test(c.name)).reduce((a, c) => a + c.count, 0);
  const bearForm = (s.auras || []).some(a => /bear form/i.test(a.name) && a.uptime >= 0.5);
  return bearForm || n(BEAR_RE) > n(CAT_RE) * 1.5 ? { spec: 'Guardian', role: 'tanks', fixed: true } : { spec: p.spec, role: p.role };
}

// Debuffs på bossen, som kun én i raidet behøver holde oppe (curses, armor, marks …)
const BOSS_DEBUFF_RE = /curse of|sunder armor|expose armor|faerie fire|hunter's mark|demoralizing|thunder clap|judgement of|winter's chill|shadow weaving|improved scorch|insect swarm|scorpid sting|shadow vulnerability|mangle|gift of arthas|stormstrike/i;
// Holdt en anden i raidet den oppe? raid = de andre spilleres opsummeringer fra samme kamp
function keptUpBy(raid, name) {
  for (const s of raid || []) {
    if (s.debuffs && s.debuffs.length) { const d = s.debuffs.find(x => x.name === name); if (d && d.uptime >= 0.4) return { up: d.uptime }; }
    else if ((s.casts || []).some(c => c.name === name && c.count > 0)) return { casts: true };
  }
  return null;
}
// Spells der tager plads fra hinanden: shocks deler cooldown, og der kan kun stå én ild-totem ad gangen
const SHOCK_RE = /^(Earth|Flame|Frost) Shock$/, FIRE_TOTEM_RE = /^(Searing|Magma) Totem$/;
const castName = s => { const m = new Map((s.casts || []).map(c => [c.id, c.name.replace(/ \(Rank \d+\)$/, '')])); return id => m.get(id) || ''; };
const middle = xs => { const a = xs.filter(x => x != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
// Tid mellem to casts af det samme (sekunder, midterste værdi)
const everyS = (s, re) => { const n = castName(s), ts = (s.ev || []).filter(e => re.test(n(e[1]))).map(e => e[0]).sort((a, b) => a - b); return middle(ts.slice(1).map((t, i) => (t - ts[i]) / 1000)); };
// Hvor mange Earth Shocks lægger de mellem to Flame Shocks?
function shocksBetween(s) {
  const n = castName(s), out = []; let k = null;
  for (const e of [...(s.ev || [])].sort((a, b) => a[0] - b[0])) { const x = n(e[1]); if (x === 'Flame Shock') { if (k != null) out.push(k); k = 0; } else if (x === 'Earth Shock' && k != null) k++; }
  return middle(out);
}
// Hvad flere casts er værd, når noget andet må vige for dem. De ledige shocks bruges først
function valueInGroup(r, rows, me) {
  const group = SHOCK_RE.test(r.name) ? SHOCK_RE : FIRE_TOTEM_RE.test(r.name) ? FIRE_TOTEM_RE : null;
  if (!group || !(r.valCasts > 0)) return r.valCasts;
  const others = rows.filter(x => x !== r && group.test(x.name) && x.mine);
  if (group === FIRE_TOTEM_RE) return r.valCasts - others.reduce((a, x) => a + Math.max(0, x.myPerSec - x.topPerSec), 0);
  const all = rows.filter(x => group.test(x.name)), free = Math.max(0, all.reduce((a, x) => a + x.topCpm - x.myCpm, 0)), gone = Math.max(0, r.topCpm - r.myCpm - free);
  const uses = others.reduce((a, x) => a + x.mine.uses, 0), each = uses ? others.reduce((a, x) => a + x.mine.total, 0) / uses : 0;
  return r.valCasts - gone * each / 60;
}
// Flame Shock tikker videre, mens Earth Shock kastes imellem
function flameShockTip(r, rows, me, tops, minutes) {
  const es = rows.find(x => x.name === 'Earth Shock'), between = middle(tops.map(shocksBetween)); if (!es || between == null) return null;
  const mine = everyS(me, SHOCK_RE), theirs = middle(tops.map(t => everyS(t, SHOCK_RE))), seq = Math.max(1, Math.min(4, between)), goal = Math.round(r.topCpm * minutes), n = r.mine ? r.mine.uses : 0;
  return `It keeps burning while you cast Earth Shock. Start with Flame Shock, and put it up again when it runs out. They do: Flame → ${Array(seq).fill('Earth').join(' → ')} → Flame. You cast ${n || 'none'}; they would cast about ${goal} in a fight this long.`
    + (mine && theirs ? mine > theirs * 1.15 ? ` Shocks share one cooldown, but you have room: you shocked every ${mine.toFixed(1)} s, they every ${theirs.toFixed(1)} s.` : ' Shocks share one cooldown, so some Earth Shocks must go – that is taken out of the number.' : '');
}
function coach(me, tops, opt = {}) {
  const unit = opt.unit || 'DPS';
  const out = [];
  if (!tops.length) return out;
  const rows = compareAbilities(me, tops);
  const minutes = me.dur / 60;
  const best = rows.filter(r => r.mine && r.myPerSec > 0).sort((a, b) => b.myPerSec - a.myPerSec)[0];
  const half = Math.ceil(tops.length / 2);
  const mineCasts = castTimes(me.ev);
  const topCasts = tops.map(t => castTimes(t.ev));
  // Lå du død en del af kampen, tælles kun det, de andre nåede på den tid, du var i live
  const castCount = (t, id) => { if (me.life && t !== me && t.ev && t.ev.length) return t.ev.filter(([ms, x]) => x === id && ms <= me.dur * 1000).length; const c = t.casts.find(x => x.id === id); return c ? c.count : 0; };

  for (const r of rows) {
    const dmg = r.myPerSec > 0 || r.topPerSec > 0;
    // Boss-debuffs: har en anden i raidet allerede holdt den oppe, er der intet at rette
    const shared = BOSS_DEBUFF_RE.test(r.name);
    if (shared && opt.raid && keptUpBy(opt.raid, r.name)) continue;
    const sharedNote = shared ? (opt.raid ? ' Nobody else in your raid kept it up on this boss either.' : ' (Only needed if nobody else in the raid keeps it up.)') : '';
    const gain = valueInGroup(r, rows, me), flame = r.name === 'Flame Shock' ? flameShockTip(r, rows, me, tops, minutes) : null;
    const dotEvery = !flame && unit === 'DPS' && !shared ? (t => (t.length >= half ? middle(t.map(x => everyS(x, new RegExp('^' + r.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$')))) : null))(tops.filter(t => { const a = t.abil.find(x => x.key === r.key); return a && a.uses >= 2 && a.ticks >= a.uses * 2; })) : null;
    const dotNote = dotEvery ? ` It does its damage over time, so put it up again when it runs out: they cast it about every ${Math.round(dotEvery)} s.` : '';
    const totem = FIRE_TOTEM_RE.test(r.name) && rows.some(x => x !== r && FIRE_TOTEM_RE.test(x.name) && x.mine) ? ' Only one fire totem can stand at a time, so what your other fire totem did is taken out of the number.' : '';
    // 1. Evner de andre bruger, som du aldrig trykker på
    if (!r.mine && r.usedBy >= half && (r.topShare >= 0.03 || r.topCpm >= 0.5)) {
      out.push({ kind: 'missing', icon: r.icon, for: r.name, title: flame ? 'Keep Flame Shock ticking between your Earth Shocks' : `Start using ${r.name}`,
        text: flame || `${r.usedBy} of ${r.of} use it${dmg ? ` – it is ${(r.topShare * 100).toFixed(0)}% of their ${unit === 'HPS' ? 'healing' : 'damage'}` : ` – about ${Math.max(1, Math.round(r.topCpm * minutes))} times in a fight this long`}. You never cast it.` + sharedNote + dotNote + totem,
        value: gain > 0 ? gain : null });
      continue;
    }
    if (!r.mine) continue;
    const auto = r.id === 1 || /^(melee|auto shot|shoot)$/i.test(r.name); // automatiske angreb trykker man ikke på
    if (!auto && !r.mine.uses && r.topCpm < 0.05) continue;            // procs og andres buffs (Thorns, Windfury)
    const diff = r.topCpm - r.myCpm;
    // 2. For få casts af en evne de andre trykker meget på
    if (!auto && diff >Math.max(0.3, r.topCpm * 0.15) && r.usedBy >= half && r.topCpm >= 0.5) {
      const more = Math.round(diff * minutes);
      out.push({ kind: 'more', for: flame ? r.name : undefined, icon: r.icon, title: flame ? 'Keep Flame Shock ticking between your Earth Shocks' : `Cast ${r.name} more`,
        text: flame || `You cast it ${relPct(r.myCpm, r.topCpm)} less often than them: ${r.mine.uses} times, they about ${Math.round(r.topCpm * minutes)} in a fight this long (${more} more).` + sharedNote
          + (r.topShare > r.myShare + 0.03 ? ` It is ${(r.topShare * 100).toFixed(0)}% of their ${unit === 'HPS' ? 'healing' : 'damage'}, ${(r.myShare * 100).toFixed(0)}% of yours.` : '') + dotNote + totem,
        value: gain > 0 ? gain : null });
    }
    // 3. Meget mere af en evne end de andre (tager tid fra bedre evner)
    else if (!auto && -diff > Math.max(0.8, r.topCpm * 0.6) && r.myShare < (best ? best.myShare : 1) && r.myShare < 0.15) {
      out.push({ kind: 'less', icon: r.icon, title: `Less ${r.name}`,
        text: `You cast it ${r.topCpm > 0.05 ? relPct(r.myCpm, r.topCpm) + ' more often than them' : 'and they almost never do'} (${r.mine.uses} times, they about ${Math.round(r.topCpm * minutes)})` + (r.usedBy < half ? ` (only ${r.usedBy} of ${r.of} use it at all)` : '') +
          `. It does ${(r.myShare * 100).toFixed(0)}% of your ${unit === 'HPS' ? 'healing' : 'damage'}` + (best && best.key !== r.key ? ` – spend those global cooldowns on ${best.name} instead.` : '.'),
        value: null });
    }
    // 4. Misses / dodges / parries / resists
    if (r.myMiss != null && r.topMiss != null && r.myMiss - r.topMiss > 0.04 && (r.mine.hits + r.mine.misses) >= 5) {
      const by = Object.entries(r.mine.missBy || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', ');
      const behind = (r.mine.missBy.Dodge || 0) + (r.mine.missBy.Parry || 0) > (r.mine.misses / 2) && opt.role !== 'tanks';
      const resist = (r.mine.missBy.Resist || 0) > r.mine.misses / 2;
      out.push({ kind: 'hit', icon: r.icon, title: `${r.name} misses too often`,
        text: `${(r.myMiss * 100).toFixed(0)}% of your ${r.name} did not land (${by}); theirs: ${(r.topMiss * 100).toFixed(0)}%. ` +
          (behind ? 'Mostly dodges and parries: stand behind the boss.' : resist ? 'Mostly resists: you need more spell hit.' : 'You need more hit rating (gear, enchants or talents).'),
        value: r.valMiss > 0 ? r.valMiss : null });
    }
    // 5. Overheal på en enkelt heal
    if (unit === 'HPS' && r.myOverheal != null && r.topOverheal != null && r.myOverheal - r.topOverheal > 0.15 && r.mine.uses >= 5) {
      out.push({ kind: 'overheal', icon: r.icon, title: `${r.name} overheals`,
        text: `${(r.myOverheal * 100).toFixed(0)}% of your ${r.name} was overheal, theirs ${(r.topOverheal * 100).toFixed(0)}%. Use a smaller rank, or cast it later (when the target is lower).`, value: null });
    }
  }

  // 6. Cooldowns: få casts pr. fight. Hvor mange og hvornår første gang? (opt.cds kommer fra cooldownRows i insight.js)
  if (opt.cds) for (const r of opt.cds) {
    if (!['none', 'fewer', 'late'].includes(r.status) || out.some(o => o.for === r.name)) continue;
    out.push({ kind: 'cooldown', icon: r.icon, title: r.status === 'none' ? `Use ${r.name}` : r.status === 'late' ? `Use ${r.name} earlier` : `Use ${r.name} more often`,
      text: `They used it ${r.inMyLife.toFixed(1)}× ${me.life ? 'in the time you were alive' : 'per fight'}, first at ${mmss(r.first)}. You: ${r.mine.length}×${r.mine.length ? `, first at ${mmss(r.mine[0])}` : ''}.`, value: null });
  }
  const ids = opt.cds ? new Set() : new Set([...me.casts.map(c => c.id), ...tops.flatMap(t => t.casts.map(c => c.id))]);
  const cds = [];
  for (const id of ids) {
    const theirs = tops.map(t => castCount(t, id));
    const users = theirs.filter(Boolean).length;
    const topN = mean(theirs.filter(Boolean));
    if (users < half || topN > Math.max(6, minutes * 1.2) || topN < 0.8) continue;
    if (POTION_RE.test(nameOf(id))) continue; // potions har deres egen linje
    const mineN = castCount(me, id);
    const myFirst = (mineCasts.get(id) || [])[0];
    const firsts = topCasts.map(m => (m.get(id) || [])[0]).filter(x => x != null);
    const topFirst = firsts.length ? firsts.sort((a, b) => a - b)[Math.floor(firsts.length / 2)] : null;
    const name = nameOf(id), icon = iconOf(id);
    if (out.some(o => o.for === name)) continue; // allerede nævnt
    if (mineN < Math.round(topN) - 0.01 || (myFirst != null && topFirst != null && myFirst - topFirst > 20000)) {
      cds.push({ kind: 'cooldown', icon, title: mineN ? `Use ${name} sooner and more often` : `Use ${name}`,
        text: `They use it ${topN.toFixed(1)}× per fight, first at ${topFirst != null ? mmss(topFirst) : '?'}. You: ${mineN}×` + (myFirst != null ? `, first at ${mmss(myFirst)}.` : '.') +
          (topN >= 2 ? ' Use it on cooldown, not only once.' : ''), value: null });
    }
  }
  out.push(...cds);
  function nameOf(id) { const c = me.casts.find(x => x.id === id) || tops.flatMap(t => t.casts).find(x => x.id === id); return c ? c.name : '#' + id; }
  function iconOf(id) { const c = me.casts.find(x => x.id === id) || tops.flatMap(t => t.casts).find(x => x.id === id); return c ? c.icon : ''; }

  // 7. Potions og andre consumables man bruger (casts)
  const potIds = new Set([...me.casts, ...tops.flatMap(t => t.casts)].filter(c => POTION_RE.test(c.name)).map(c => c.id));
  for (const id of potIds) {
    const theirs = tops.map(t => castCount(t, id)), users = theirs.filter(Boolean).length, mineN = castCount(me, id);
    if (users >= half && mineN < mean(theirs) - 0.5) out.push({ kind: 'consume', icon: iconOf(id), title: `Use ${nameOf(id)}`,
      text: `${users} of ${tops.length} used it (${mean(theirs).toFixed(1)}× per fight). You: ${mineN}×.`, value: null });
  }

  // 8. Buffs du selv skal holde oppe (ikke consumables)
  for (const a of compareAuras(me, tops)) {
    if (a.consume || a.haveCount < Math.max(2, tops.length * 0.6) || a.top < 0.5 || a.top - a.mine < 0.2) continue;
    if (opt.raidBuffs && opt.raidBuffs.test(a.name)) continue; // kommer fra andre i raidet – vises som "ikke din skyld"
    out.push({ kind: 'uptime', icon: a.icon, title: `Keep ${a.name} up`, text: `Up ${(a.mine * 100).toFixed(0)}% of the fight for you, ${(a.top * 100).toFixed(0)}% for them.` + (a.mine ? '' : ' You never had it.'), value: null });
  }
  // 9. Consumables (buffs) de fleste har
  for (const a of compareAuras(me, tops)) {
    if (!a.consume || a.haveCount < Math.ceil(tops.length * 0.6) || a.mine >= 0.3) continue;
    out.push({ kind: 'consume', icon: a.icon, title: `Bring ${a.name}`, text: `${a.haveCount} of ${a.of} had it, on average ${(a.top * 100).toFixed(0)}% of the fight. You: ${(a.mine * 100).toFixed(0)}%.`, value: null });
  }

  // 10. Stilstand: pauser uden casts. Med opt.pauses er mekanikker (hvor de andre også stod stille) trukket fra
  if (opt.pauses) {
    const p = opt.pauses, mine = p.gaps.filter(g => g.why === 'you').sort((a, b) => b.len - a.len).slice(0, 3);
    if (p.extra / me.dur > 0.02) out.push({ kind: 'downtime', icon: '', title: 'Less time without casting',
      text: `${p.own.toFixed(0)} s of your pauses were only you (them: ${p.theirs.toFixed(0)} s in a fight this long). Pauses most of your raid or most of them also had are not counted. Longest: ${mine.map(g => `${(g.len / 1000).toFixed(1)} s at ${mmss(g.from)}`).join(', ')}.`,
      value: p.cost > 0 ? p.cost : null });
  } else if (me.ev && me.ev.length && tops.some(t => t.ev && t.ev.length)) {
    const gapMs = s => { const names = new Map((s.casts || []).map(c => [c.id, c.name])); return idleGaps(s.ev || [], null, id => names.get(id), s.dur * 1000, 2500).reduce((a, g) => a + g.len, 0); };
    const mine = gapMs(me) / me.dur / 10; // procent
    const theirs = mean(tops.filter(t => t.ev && t.ev.length).map(t => gapMs(t) / t.dur / 10));
    if (mine - theirs > 4) out.push({ kind: 'downtime', icon: '', title: 'Less time without casting',
      text: `${mine.toFixed(0)}% of the fight you went 2.5 s or more doing nothing (not casting, channeling or in a global cooldown); them: ${theirs.toFixed(0)}%. Pre-cast while moving and keep a global cooldown rolling.`,
      value: me.activePct != null ? me.perSec * (mine - theirs) / 100 : null });
  }

  // 11. Åbning: de første casts
  const firstOf = ev => (ev || []).slice(0, 6).map(([, id]) => id);
  const best1 = tops.find(t => t.ev && t.ev.length);
  if (best1 && me.ev && me.ev.length) {
    const a = firstOf(me.ev), b = firstOf(best1.ev);
    if (a.join() !== b.join()) out.push({ kind: 'opener', icon: '', title: 'Opener',
      text: `Your first casts: ${a.map(nameOf).join(' → ')}. ${best1.rk ? best1.rk.name : 'The best'}: ${b.map(id => (best1.names && best1.names[id] ? best1.names[id][0] : nameOf(id))).join(' → ')}.`, value: null });
  }
  out.sort((x, y) => (y.value || 0) - (x.value || 0));
  return out;
}

// ---------- Ranks: samme spell med flere ranks (Regrowth rank 5, 6, 7 …) lægges sammen til én ----------
function mergeRanks(s) {
  const nameOf = new Map();
  for (const a of [...(s.casts || []), ...(s.abil || [])]) if (a.id != null && !String(a.key || '').startsWith('pet:')) nameOf.set(a.id, a.name);
  for (const [id, v] of Object.entries(s.names || {})) if (!nameOf.has(+id)) nameOf.set(+id, Array.isArray(v) ? v[0] : v.name);
  // Ét fast ID pr. navn: det der castes mest (ellers det med mest skade/healing)
  const canon = new Map(), weight = new Map();
  const vote = (name, id, w) => { if (w > (weight.get(name) || -1)) { weight.set(name, w); canon.set(name, id); } };
  for (const c of s.casts || []) vote(c.name, c.id, 1e9 + c.count);
  for (const a of s.abil || []) if (!String(a.key || '').startsWith('pet:')) vote(a.name, a.id, a.uses || a.total / 1e9);
  const canonId = id => { const n = nameOf.get(id); return n != null && canon.has(n) ? canon.get(n) : id; };
  // Evner
  const groups = new Map();
  for (const a of s.abil || []) { const k = (String(a.key || '').startsWith('pet:') ? 'pet:' : '') + a.name; (groups.get(k) || groups.set(k, []).get(k)).push(a); }
  const SUM = ['total', 'overheal', 'uses', 'landed', 'hits', 'ticks', 'crits', 'misses', 'glancing', 'crushing', 'partialResist', 'blocked'];
  const abil = [...groups].map(([k, xs]) => {
    const main = xs.slice().sort((a, b) => (b.uses || 0) - (a.uses || 0) || b.total - a.total)[0];
    const m = { ...main, key: k, id: k.startsWith('pet:') ? main.id : canonId(main.id), missBy: {} };
    if (xs.length > 1) {
      for (const f of SUM) m[f] = xs.reduce((a, x) => a + (x[f] || 0), 0);
      for (const x of xs) for (const [t, v] of Object.entries(x.missBy || {})) m.missBy[t] = (m.missBy[t] || 0) + v;
      const normal = x => Math.max(0, (x.landed || 0) - (x.crits || 0));
      const nN = xs.reduce((a, x) => a + normal(x), 0), nC = xs.reduce((a, x) => a + (x.crits || 0), 0);
      m.avgNormal = nN ? xs.reduce((a, x) => a + (x.avgNormal || 0) * normal(x), 0) / nN : main.avgNormal;
      m.avgCrit = nC ? xs.reduce((a, x) => a + (x.avgCrit || 0) * (x.crits || 0), 0) / nC : null;
      m.avgAll = m.landed ? m.total / m.landed : 0;
      m.critPct = m.landed ? m.crits / m.landed : 0;
      m.missPct = m.misses ? m.misses / Math.max(m.uses, m.hits + m.misses, 1) : 0;
    } else m.missBy = { ...(main.missBy || {}) };
    return m;
  });
  // Casts
  const cm = new Map();
  for (const c of s.casts || []) { const id = canonId(c.id), x = cm.get(id); if (x) x.count += c.count; else cm.set(id, { ...c, id }); }
  // Buffs (fx Regrowth-HoT i flere ranks): læg oppetiden sammen (højst 100 %)
  const am = new Map();
  for (const a of s.auras || []) { const x = am.get(a.name); if (x) { x.uptime = Math.min(1, x.uptime + a.uptime); x.uses += a.uses || 0; } else am.set(a.name, { ...a }); }
  return { ...s, abil, auras: [...am.values()], casts: [...cm.values()], ev: (s.ev || []).map(([t, id]) => [t, canonId(id)]) };
}

// ---------- Spillerlisten (site/players.json) ----------
// Navnene på roster-sidens Players-fane er tit korte ("Abe" for "Abe Mad", "Danvers" for "Danværs Forever").
// Et navn parres med en character fra Topforms logs med samme class: helt ens navn > første ord ens > navnet begynder sådan (4+ tegn),
// et af ordene er navnet, eller characterens første ord er en afkortet udgave af navnet.
const looseName = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/æ/g, 'e').replace(/ø/g, 'o').replace(/å/g, 'a').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
// entries: [{ name, cls }], chars: [{ name, cls, kills }]. Svar: Map(listenavn → character-navn)
function matchRoster(entries, chars) {
  const out = new Map();
  for (const e of entries) {
    const want = looseName(e.name), flat = want.replace(/ /g, '');
    if (!flat) continue;
    let best = null, bestScore = 0;
    for (const c of chars) {
      if (e.cls && c.cls && e.cls !== c.cls) continue;
      const have = looseName(c.name), hflat = have.replace(/ /g, '');
      const words = have.split(' ');
      const score = hflat === flat ? 3 : words[0] === want ? 2
        : flat.length >= 4 && hflat.startsWith(flat) ? 1
        : flat.length >= 4 && words.includes(want) ? 1                    // "^Traes^" → "Hun Traes"
        : words[0].length >= 6 && flat.startsWith(words[0]) ? 1 : 0;     // "Dødensdiller" → "Dødensdill Ii" (navnet er afkortet i spillet)
      if (score > bestScore || (score && score === bestScore && (c.kills || 0) > (best.kills || 0))) { best = c; bestScore = score; }
    }
    if (best) out.set(e.name, best.name);
  }
  return out;
}

// GitHub-jobbet (tools/fetch.mjs) bruger de samme udregninger
if (typeof module !== 'undefined') module.exports = { summarize, gearInfo, tableAbilities, matchRoster, looseName, talentSplit, fixSpec, swingsOf, targetsOf };
