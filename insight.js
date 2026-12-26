// ---------- Hvorfor ligger du, hvor du ligger? ----------
// Rene udregninger oven på calc.js: tid som død, pauser (mekanik eller dig), hvor forskellen kommer fra, held, cooldowns og consumables.
// Idéerne til faktorerne kommer fra Parse Mirror af Nordens Paris (MIT, github.com/nordens-paris/tools); koden og metoderne her er vores egne,
// for vi har ingen simulator: alt måles direkte i loggen.

// ===== Død: tiden hvor man ligger ned, må ikke tælle som dårlig rotation eller manglende flask =====
const FEIGN_MS = 10e3;   // en hunter der handler igen så hurtigt, brugte Feign Death
const SPIRIT_S = 16;     // Spirit of Redemption: en priest "dør" to gange med ca. 15 s imellem
// s: opsummering med ev = [[ms, spell-id]]. died: dødstidspunkter i sekunder fra loggen (mangler de, gættes ud fra casts).
function lifeOf(s, { died, cls } = {}) {
  const full = s.dur * 1000, casts = (s.ev || []).map(e => e[0]).sort((a, b) => a - b);
  let times = died || s.died || null, est = false;
  if (!times) {
    if (s.deaths === 0 && died !== undefined) return null;
    // Ingen dødsdata: stopper alle casts længe før kampen slutter, er spilleren næsten sikkert død
    if (casts.length < 15) return null;
    const last = casts[casts.length - 1];
    let longest = 0;
    for (let i = 1; i < casts.length; i++) longest = Math.max(longest, casts[i] - casts[i - 1]);
    if (full - last < Math.max(20e3, full * 0.1, longest * 1.5)) return null;
    times = [(last + 1000) / 1000]; est = true;
  }
  times = times.slice().sort((a, b) => a - b).filter(t => t * 1000 < full);
  if (cls === 'Priest') times = times.filter((t, i) => !(times[i + 1] && times[i + 1] - t <= SPIRIT_S));
  const spans = [];
  for (const t of times) {
    const at = Math.max(0, t * 1000);
    if (spans.length && at < spans[spans.length - 1][1]) continue;
    const next = casts.find(c => c > at + 1500); // casts lige omkring døden er fra før
    if (next != null && cls === 'Hunter' && next - at < FEIGN_MS) continue;
    spans.push([at, next != null ? next : full]);
  }
  const ms = spans.reduce((a, [x, y]) => a + y - x, 0);
  if (ms < 1000) return null;
  return { spans, sec: ms / 1000, pct: ms / full, first: spans[0][0] / 1000, back: spans[0][1] < full ? spans[0][1] / 1000 : null, n: spans.length, est };
}
// Flyt et tidspunkt til "levende tid" (dødstiden klippet ud). null = midt i døden
function aliveAt(t, life) {
  if (!life) return t;
  let cut = 0;
  for (const [a, b] of life.spans) { if (t >= b) cut += b - a; else if (t > a) return null; }
  return t - cut;
}
const cutEv = (ev, life) => (life ? (ev || []).map(([t, id]) => [aliveAt(t, life), id]).filter(([t]) => t != null) : ev || []);
// Buffs der varer hele kampen, men forsvinder når man dør: de måles på tiden før første død
const LASTING_RE = /flask|elixir|well fed|juju|firewater|zanza|scroll|mongoose|greater (strength|agility|arcane|mageblood|armor)|supreme power|shadow power|fire power|frost power|holy power|titans|rumsey|stout/i;
function aliveView(s, life) {
  const base = { ...s, fullDur: s.dur, fullPerSec: s.perSec, evFull: s.ev || [], life: life || null };
  if (!life) return base;
  const alive = Math.max(1, s.dur - life.sec), k = s.dur / alive, k1 = life.first > 5 ? s.dur / life.first : k;
  return {
    ...base, dur: alive, perSec: s.total / alive, takenPerSec: (s.taken || 0) / alive,
    activePct: s.activePct != null ? Math.min(1, s.activePct * k) : null,
    auras: (s.auras || []).map(a => ({ ...a, uptime: Math.min(1, a.uptime * (LASTING_RE.test(a.name) && !/potion/i.test(a.name) ? Math.max(k, k1) : k)) })),
    ...(s.debuffs ? { debuffs: s.debuffs.map(d => ({ ...d, uptime: Math.min(1, d.uptime * k) })) } : {}),
    ev: cutEv(s.ev, life),
  };
}
// For kort levetid til at sige noget om rotationen
const tooShort = s => !!(s.life && (s.dur < 30 || s.life.pct > 0.6));
// Fjern sammenlignings-spillere, der selv lå død en stor del af kampen (men behold mindst 3)
function dropDead(list) {
  const ok = list.filter(t => !(t.life && t.life.pct > 0.2));
  return ok.length >= Math.min(3, list.length) ? ok : list;
}

// ===== Pauser: mekanik eller dig? =====
const medianOf = xs => { const s = xs.filter(x => x != null && !isNaN(x)).sort((a, b) => a - b), m = Math.floor(s.length / 2); return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Pauser på 2 s eller mere i rigtig kamptid, uden den tid man lå død
function pausesOf(s, minGap = 2000) {
  const names = new Map((s.casts || []).map(c => [c.id, c.name])), full = (s.fullDur || s.dur) * 1000;
  let gaps = idleGaps(s.evFull || s.ev || [], null, id => names.get(id), full, minGap).map(g => [g.from, g.to]);
  for (const [a, b] of (s.life && s.life.spans) || []) gaps = gaps.flatMap(([x, y]) => (y <= a || x >= b ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]].filter(([p, q]) => q > p)));
  return gaps.filter(([x, y]) => y - x >= minGap).map(([from, to]) => ({ from, to, len: to - from }));
}
// Bossens liv (promille) i et stykke tid: fra sidste måling før til første måling efter. hp: [[s, promille, boss-nr]], navne i hpB
function hpSpan(p, from, to) {
  const hp = p.s.hp; if (!hp || hp.length < 8) return null;
  let i = hp.findIndex(x => x[0] * 1000 > from); i = i < 0 ? hp.length - 1 : Math.max(0, i - 1);
  const a = hp[i], b = hp.find(x => x[0] * 1000 >= to && x[2] === a[2]) || hp.filter(x => x[2] === a[2]).pop();
  return { hi: Math.max(a[1], b[1]), lo: Math.min(a[1], b[1]), boss: (p.s.hpB || [])[a[2]] };
}
// Samme sted i kampen: enten samme sekund (mekanik på ur), ved samme boss-liv (faser), eller samme andel af kampen (faser følger boss-liv, som følger andelen)
function gapHits(g, full, o, align) {
  if (align === 'hp') return !!g.hp && o.gaps.some(x => x.hp && x.hp.boss === g.hp.boss && x.hp.lo <= g.hp.hi + 20 && x.hp.hi >= g.hp.lo - 20);
  if (align === 'time') return o.gaps.some(x => x.from <= g.to + 2000 && x.to >= g.from - 2000);
  return o.gaps.some(x => x.from / o.full <= g.to / full + 0.02 && x.to / o.full >= g.from / full - 0.02);
}
// me/tops: spillere (aliveView). raid: de andre i samme kamp. Svar: hver pause med hvem der også stod stille
function sharedPauses(me, tops, raid = [], healer = false) {
  const pack = s => { const p = { full: (s.fullDur || s.dur) * 1000, gaps: pausesOf(s), life: s.life, s }; for (const g of p.gaps) g.hp = hpSpan(p, g.from, g.to); return p; };
  const mine = pack(me), group = tops.filter(t => t.evFull && t.evFull.length > 10).map(pack);
  if (!me.evFull || me.evFull.length < 10 || group.length < 2) return null;
  const shareOf = (p, others, align) => { const all = p.gaps.reduce((a, g) => a + g.len, 0); return all ? p.gaps.filter(g => others.filter(o => gapHits(g, p.full, o, align)).length >= Math.ceil(others.length / 2)).reduce((a, g) => a + g.len, 0) / all : 0; };
  const fit = align => mean(group.map(p => shareOf(p, group.filter(o => o !== p), align)));
  // Boss-liv kræver, at du og mindst tre af de andre har det målt. Den måde, der får flest af de andres pauser til at passe sammen, vinder
  const hpOk = me.hp && me.hp.length >= 8 && group.filter(p => p.s.hp && p.s.hp.length >= 8).length >= 3;
  const align = ['time', ...(hpOk ? ['hp'] : group.length >= 3 ? ['part'] : [])].map(a => [a, group.length >= 3 ? fit(a) : 0]).sort((a, b) => b[1] - a[1])[0][0];
  // Jeres eget raid i samme kamp er på præcis samme ur – det sikreste tegn på en mekanik
  const mates = raid.filter(s => s.evFull && s.evFull.length > 10 && (healer || s.role !== 'healers')).map(pack);
  const gaps = mine.gaps.map(g => {
    const awake = mates.filter(m => !((m.life && m.life.spans) || []).some(([a, b]) => a < g.to && b > g.from));
    const still = awake.filter(m => m.gaps.reduce((a, x) => a + Math.max(0, Math.min(x.to, g.to) - Math.max(x.from, g.from)), 0) >= g.len * 0.4).length;
    const them = group.filter(o => gapHits(g, mine.full, o, align)).length;
    const why = awake.length >= 5 && still / awake.length >= 0.5 ? 'raid' : them >= Math.ceil(group.length / 2) ? 'group' : 'you';
    return { ...g, still, awake: awake.length, them, why };
  });
  const own = gaps.filter(g => g.why === 'you').reduce((a, g) => a + g.len, 0) / 1000;
  const theirs = medianOf(group.map(p => { const o = group.filter(x => x !== p); return p.gaps.reduce((a, g) => a + (o.filter(x => gapHits(g, p.full, x, align)).length >= Math.ceil(o.length / 2) ? 0 : g.len), 0) / p.s.dur / 1000; })) * me.dur;
  const all = gaps.reduce((a, g) => a + g.len, 0) / 1000;
  const extra = Math.max(0, own - theirs);
  // Hvad koster det? Auto attacks og procs kører videre i en pause, så kun skaden fra det man trykker på tæller
  const pressed = me.abil.filter(a => a.uses && !isAuto(a)).reduce((a, b) => a + b.total, 0) / (me.total || 1);
  return { gaps, align, n: group.length, all, own, theirs, extra, cost: all < me.dur ? extra * me.perSec * pressed / (me.dur - all) : 0, full: mine.full };
}

// ===== Hvor kommer forskellen fra? =====
const isAuto = a => a.id === 1 || /^(melee|auto shot|shoot|wand)$/i.test(a.name) || String(a.key || '').startsWith('pet:');
const PARTS = {
  dead: ['Time dead', 'You did no damage while dead, but Warcraft Logs counts the whole fight.'],
  cast: ['Spells you press', 'How often you use each spell or ability, including ones you never use.'],
  auto: ['Auto attacks, procs & pets', 'How often things happen that you don\'t press: attack speed, weapon procs, Windfury, pets.'],
  miss: ['Misses', 'Missed, dodged, parried or resisted.'],
  reach: ['Targets & ticks', 'How many hits you get out of each cast: more targets hit, or DoTs/HoTs running their full time.'],
  hit: ['How hard you hit', 'Gear, raid buffs, consumables, boss debuffs, and hitting inside cooldowns.'],
  crit: ['Crits', 'Crit chance from gear and buffs, plus luck.'],
};
// Et tal som et gangestykke: forsøg/s × lander × hits pr. forsøg × normalt hit × crit-bonus = DPS for evnen
function factorsOf(a, dur) {
  const tries = Math.max(a.uses || 0, (a.hits || 0) + (a.misses || 0)) || a.landed || 0;
  if (!tries || !a.total) return null;
  const land = Math.max(0.001, (tries - Math.min(a.misses || 0, tries - 0.5)) / tries);
  const reach = a.landed / tries / land, all = a.total / Math.max(1, a.landed), normal = a.avgNormal > 0 ? a.avgNormal : all;
  return { rate: tries / dur, miss: land, reach: reach || 1, hit: a.landed ? normal : a.total / tries / land / (reach || 1), crit: a.landed ? all / normal : 1 };
}
// Deler hver evnes forskel op, så delene tilsammen giver præcis forskellen (logaritmisk middel, LMDI)
function gapParts(me, tops) {
  if (!tops.length) return null;
  const sum = Object.fromEntries(Object.keys(PARTS).map(k => [k, 0])), by = Object.fromEntries(Object.keys(PARTS).map(k => [k, new Map()]));
  const add = (part, a, v) => { sum[part] += v / tops.length; const m = by[part], x = m.get(a.name) || m.set(a.name, { name: a.name, icon: a.icon, v: 0 }).get(a.name); x.v += v / tops.length; };
  for (const t of tops) {
    const keys = new Set([...me.abil, ...t.abil].map(a => a.key));
    for (const key of keys) {
      const m = me.abil.find(a => a.key === key), o = t.abil.find(a => a.key === key), a = m || o;
      const vm = m ? m.total / me.dur : 0, vo = o ? o.total / t.dur : 0;
      const pressed = !isAuto(a) && ((m && m.uses) || (o && o.uses)), often = pressed ? 'cast' : 'auto';
      const fm = m && factorsOf(m, me.dur), fo = o && factorsOf(o, t.dur);
      if (!fm || !fo || !(vm > 0) || !(vo > 0)) { if (vo !== vm) add(often, a, vo - vm); continue; }
      const L = Math.abs(vo - vm) < 1e-9 ? vm : (vo - vm) / Math.log(vo / vm);
      let used = 0;
      for (const [f, part] of [['rate', often], ['miss', 'miss'], ['reach', 'reach'], ['crit', 'crit']]) { const v = L * Math.log(fo[f] / fm[f]); if (isFinite(v)) { add(part, a, v); used += v; } }
      add('hit', a, vo - vm - used); // resten, så summen altid passer
    }
  }
  const lost = s => (s.fullPerSec != null ? s.perSec - s.fullPerSec : 0);
  sum.dead = lost(me) - mean(tops.map(lost));
  const theirs = mean(tops.map(t => (t.fullPerSec != null ? t.fullPerSec : t.perSec))), mine = me.fullPerSec != null ? me.fullPerSec : me.perSec;
  return { mine, theirs, gap: theirs - mine, parts: Object.keys(PARTS).map(k => ({ k, v: sum[k], top: [...by[k].values()].sort((a, b) => Math.sign(sum[k]) * (b.v - a.v)).slice(0, 4).filter(x => x.v * sum[k] > 0) })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)) };
}

// ===== Held: crits og misses mod dit eget gennemsnit samme aften =====
// night: dine andre kills samme raid. Samme gear og næsten samme buffs, så forskellen er mest tilfældigheder.
function luckOf(me, night) {
  const all = [me, ...night];
  let dmg = 0, vari = 0, covered = 0;
  for (const a of me.abil) {
    if (!a.landed || !a.total) continue;
    const same = all.map(s => s.abil.find(x => x.key === a.key)).filter(Boolean);
    const N = same.reduce((x, y) => x + y.landed, 0);
    if (N < 40 || N < a.landed * 2) continue; // for lidt at måle på
    const p = same.reduce((x, y) => x + y.crits, 0) / N;
    const extra = Math.max(0, (a.avgCrit != null ? a.avgCrit : (medianOf(same.map(x => x.avgCrit)) || a.avgNormal * 1.5)) - a.avgNormal);
    dmg += (a.crits - a.landed * p) * extra; vari += a.landed * p * (1 - p) * extra * extra;
    const T = same.reduce((x, y) => x + y.hits + y.misses, 0), tries = a.hits + a.misses;
    if (T >= 40 && tries) { const pm = same.reduce((x, y) => x + y.misses, 0) / T; dmg += (tries * pm - a.misses) * a.avgAll; vari += tries * pm * (1 - pm) * a.avgAll * a.avgAll; }
    covered += a.total;
  }
  if (covered < me.total * 0.5) return null;
  return { dps: dmg / me.dur, band: 1.96 * Math.sqrt(vari) / me.dur, kills: night.length };
}

// ===== Cooldowns: brugt, hvor tit og hvornår =====
// Bevægelse, stances, totems og mana/energi fra items er ikke skade-cooldowns
const NOT_CD = /stance$|form$|^(blink|dash|sprint|travel|totemic call|charge|intercept|feral charge|growl|taunt|fade|feign death|vanish|hamstring|eye of the beast|damage sigmoid|life tap)|totem$|^(restore|replenish) (mana|energy)|^(mighty |great )?rage$|^seal of|^blessing|^mount|shout$|roar$|^(slice and dice|eviscerate|overpower|victory rush|ghostly strike|rend|cat form|serenity|shifting power)$/i;
// Forsvar og mana bruges når der er brug for det: tidspunktet er hverken for tidligt eller for sent
const NO_TIMING = /^(shield wall|last stand|barkskin|evasion|divine shield|divine protection|lay on hands|frenzied regeneration|innervate|evocation|ice block|nature's swiftness|preparation|inner focus|divine favor|bloodrage|berserker rage)$/i;
// night: dine andre kills samme aften. Har du aldrig brugt den der heller, har du den nok ikke (talent, trinket, race)
function cooldownRows(me, tops, night = []) {
  const names = new Map();
  for (const s of [me, ...tops]) for (const c of s.casts || []) if (!names.has(c.name)) names.set(c.name, c);
  const dmg = new Set(tops.flatMap(t => t.abil.filter(a => a.total / (t.total || 1) > 0.03 && !/^(recklessness|death wish)$/i.test(a.name)).map(a => a.name)));
  const times = (s, name) => { const ids = new Set((s.casts || []).filter(c => c.name === name).map(c => c.id)); return (s.evFull || s.ev || []).filter(([, id]) => ids.has(id)).map(([t]) => t); };
  const rows = [];
  for (const [name, c] of names) {
    if (isConsume(name) || NOT_CD.test(name) || BOSS_DEBUFF_RE.test(name)) continue;
    const theirs = tops.map(t => times(t, name)), users = theirs.filter(x => x.length);
    const n = mean(users.map(x => x.length));
    const per = mean(tops.map((t, i) => theirs[i].length / (t.dur / 60)));
    if (users.length < Math.max(2, Math.ceil(tops.length * 0.6)) || per > 1 || (dmg.has(name) && per > 0.6)) continue;
    const mine = times(me, name), first = medianOf(users.map(x => x[0]));
    // Hvor mange gange de nåede på den tid, du var i live
    const inMyLife = mean(theirs.map(x => x.filter(t => t <= me.dur * 1000).length));
    const owned = !night.length || night.some(s => (s.casts || []).some(c => c.name === name));
    const status = !mine.length ? (!owned ? 'nohave' : first < me.dur * 1000 ? 'none' : 'na') : inMyLife - mine.length >= 0.9 ? 'fewer' : NO_TIMING.test(name) ? 'ok' : mine[0] - first > 15e3 ? 'late' : first - mine[0] > 10e3 && users.length >= 3 ? 'early' : 'ok';
    rows.push({ name, icon: c.icon, mine, theirs, n, users: users.length, first, inMyLife, status });
  }
  const order = { none: 0, fewer: 1, late: 2, early: 3, ok: 4, na: 5, nohave: 6 };
  return rows.sort((a, b) => order[a.status] - order[b.status] || a.first - b.first).slice(0, 12);
}

// ===== Consumables pr. slags =====
const CONSUME_CATS = [
  ['Flask', a => /^flask|^supreme power$|^distilled wisdom$|^chromatic resistance$/i.test(a.name)],
  ['Elixirs', a => /elixir|mongoose|^greater (strength|agility|armor|intellect)$|^(fire|frost|shadow|holy) power$|troll's blood/i.test(a.name) && !/^flask|noggenfogger/i.test(a.name)],
  ['Food', a => /well fed/i.test(a.name)],
  ['Juju, Zanza & firewater', a => /juju|zanza|firewater|r\.o\.i\.d|lung juice|scorpok|mojo/i.test(a.name)],
  ['Alcohol', a => /rumsey|stout|\brum\b/i.test(a.name)],
];
function consumeRows(me, tops) {
  const list = s => {
    const out = CONSUME_CATS.map(([cat, ok]) => [cat, [...new Set((s.auras || []).filter(a => a.uptime >= 0.4 && ok(a) && !/xp boost/i.test(a.name)).map(a => a.name))]]);
    const wpn = slot => ((s.gear && s.gear.items) || []).filter(g => g.slot === slot && g.temp).map(g => g.temp);
    out.push(['Weapon oil / stone', wpn(15)], ['Off-hand oil / stone', wpn(16)]);
    const pots = [...new Set([...(s.casts || []), ...(s.auras || [])].filter(x => /potion|^(dark|demonic) rune$|^(mighty |great )?rage$|^restore mana$|stoneshield|infusion of wind|lily root/i.test(x.name)).map(x => x.name))];
    out.push(['Potion', pots.length ? pots : s.pots ? ['Potion'] : []]);
    out.push(['Bombs & sappers', [...new Set((s.casts || []).filter(c => /dynamite|\bbomb|sapper|grenade/i.test(c.name)).map(c => c.name))]]);
    return new Map(out);
  };
  const mine = list(me), theirs = tops.map(list);
  const off = ((me.gear && me.gear.items) || []).find(g => g.slot === 16);
  return [...mine.keys()].map(cat => {
    const have = theirs.filter(t => t.get(cat).length), common = mostCommon(have.flatMap(t => t.get(cat)));
    return { cat, mine: mine.get(cat), n: have.length, of: tops.length, common: common.value, commonN: common.count, bad: !mine.get(cat).length && have.length >= Math.ceil(tops.length * 0.6) && !(cat.startsWith('Off-hand') && !off) };
  }).filter(r => r.mine.length || r.n);
}

// ===== Skade på adds (fra tabellen pr. fjende, hentes fra 22/12 og frem) =====
function addsOf(s, boss) {
  if (!s.tgt || !s.tgt.length) return null;
  const words = String(boss).toLowerCase(), all = s.tgt.reduce((a, t) => a + t[1], 0) || 1;
  const isBoss = n => { const x = String(n).toLowerCase(); return words.includes(x) || x.includes(words.split(',')[0]) || x.split(/[ ,]/)[0].length > 4 && words.includes(x.split(/[ ,]/)[0]); };
  const adds = s.tgt.filter(([n]) => !isBoss(n));
  if (adds.length === s.tgt.length) return null; // bossens navn blev ikke genkendt (fx et council)
  return { share: adds.reduce((a, t) => a + t[1], 0) / all, dps: adds.reduce((a, t) => a + t[1], 0) / s.dur, names: adds.slice(0, 3).map(t => t[0]) };
}

// ===== Hit fra gear (tallene pr. item kommer fra WoWSims-databasen) =====
let HIT = null;
const CASTER = (cls, spec) => ['Mage', 'Warlock', 'Priest'].includes(cls) || /balance|elemental/i.test(spec || '');
function gearHit(s) {
  if (!HIT || !s.gear || !s.gear.items || !s.gear.items.length) return null;
  return s.gear.items.reduce((a, g) => a + (HIT.items[g.id] || 0), 0) / 10; // 10 rating = 1 %
}

// Buffs der kommer fra andre i raidet: mangler de, er det raidets setup og ikke spillerens skyld
const RAID_BUFF_RE = /battle shout|leader of the pack|moonkin aura|trueshot aura|blessing of|windfury|grace of air|strength of earth|mana spring|mana tide|totem|power infusion|innervate|arcane (intellect|brilliance)|power word|prayer of|(mark|gift) of the wild|divine spirit|devotion aura|retribution aura|concentration aura|sanctity aura|thorns|rallying cry|warchief|songflower|zandalar|ancestral fortitude|inspiration|renew|rejuvenation|regrowth|lifebloom|earth shield/i;

if (typeof module !== 'undefined') module.exports = { lifeOf, aliveView };
