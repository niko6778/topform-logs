// ---------- Simulatoren: hvad er et item, en buff eller en consumable værd for dig? ----------
// WoWSims Forever kører som WebAssembly i din egen browser. Filerne (ca. 8 MB) hentes først, når nogen trykker.
const SIM = { kit: null, pool: null, loading: null };
const simFile = f => `data/sim/${f}`;
function addScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('could not load ' + src)); document.head.append(s); }); }
async function loadKit() {
  if (SIM.kit) return SIM.kit;
  SIM.version = await fetch(simFile('version.json'), { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('the simulator is not published yet'); return r.json(); });
  const q = '?v=' + encodeURIComponent(SIM.version.built);
  globalThis.__kitData = await fetch(simFile('kit-data.json') + q).then(r => r.json());
  await addScript(simFile('simkit.js') + q);
  return (SIM.kit = SimKit);
}
// Få baggrundstråde, så computeren kan bruges imens
async function simPool() {
  if (SIM.pool) return SIM.pool;
  return (SIM.loading = SIM.loading || (async () => {
    try {
      const kit = await loadKit();
      const res = await fetch(simFile('wowsim.wasm.gz') + '?v=' + encodeURIComponent(SIM.version.built));
      if (!res.ok) throw new Error('the simulator is not published yet');
      const buf = new Uint8Array(await res.arrayBuffer());
      // Nogle servere pakker selv filen ud; ellers gør vi det
      const wasm = buf[0] === 0x1f && buf[1] === 0x8b ? await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buf;
      const module = await WebAssembly.compile(wasm);
      const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2)), jobs = new Map(), queue = [], idle = [];
      let id = 0;
      const next = () => {
        while (idle.length && queue.length) {
          const j = queue.shift();
          if (j.dead && j.dead()) { j.no(new Error('stopped')); continue; }
          const w = idle.pop(); jobs.set(j.id, j);
          w.postMessage({ id: j.id, request: j.request });
        }
      };
      await Promise.all(Array.from({ length: n }, () => new Promise((ok, no) => {
        const w = new Worker('simworker.js?v=1');
        w.onerror = e => no(new Error(e.message || 'the simulator could not start'));
        w.onmessage = ({ data: m }) => {
          if (m.type === 'ready') { idle.push(w); ok(); return; }
          if (m.type === 'failed') { no(new Error(m.error)); return; }
          const j = jobs.get(m.id); jobs.delete(m.id); idle.push(w); next();
          if (j) m.error ? j.no(new Error(m.error)) : j.ok(m);
        };
        w.postMessage({ type: 'init', module });
      })));
      return (SIM.pool = { kit, n, run: (request, o = {}) => new Promise((ok, no) => { queue.push({ id: ++id, request: JSON.stringify(request), ok, no, ...o }); next(); }) });
    } catch (e) { SIM.loading = null; throw e; }
  })());
}

// Vores gemte spiller → simulatorens format. ctx: siden for en spiller i en kamp
function simPlayer(ctx, s = ctx.me, name = ctx.actor.name) {
  const gear = {}, pull = s.pull || {};
  for (const g of (s.gear && s.gear.items) || []) { const e = (pull.ench && pull.ench[g.slot]) || [0, 0]; gear[g.slot] = { id: g.id, permanentEnchant: e[0], temporaryEnchant: e[1] }; }
  const times = castTimes(s.evFull || s.ev), deb = new Map();
  // Debuffs på bossen fra hele raidet. Mangler de i loggen, samles de fra hver enkelt spiller
  for (const x of (s.deb ? [{ debuffs: s.deb }] : [s, ...(ctx.raid || [])])) for (const d of x.debuffs || []) { const o = deb.get(d.name); if (!o || d.uptime > o.uptime) deb.set(d.name, d); }
  return {
    name, cls: ctx.cls, spec: ctx.spec, tank: ctx.role === 'tanks', enc: ctx.fight.enc, boss: ctx.fight.name, dur: s.dur, gear, talents: pull.tree, split: s.tal, horde: pull.faction !== 1, stats: pull.base,
    auras: s.auras || [], debuffs: [...deb.values()], own: [...(pull.own || []), ...(s.debuffs || []).map(d => d.name)],
    casts: (s.casts || []).map(c => ({ ...c, times: (times.get(c.id) || []).map(t => t / 1000) })), abil: s.abil,
    shamans: (ctx.raid || []).filter(x => x.cls === "Shaman").length, icons: [{ cls: ctx.cls, spec: ctx.spec }, ...(ctx.raid || [])].map(x => `${x.cls}-${x.spec}`),
  };
}

// ---------- Hvad vi prøver ----------
// Buffs og debuffs i simulatoren: [gruppe, felt, værdi, navn, hvem giver den, til fysisk (p) / caster (c)]
const SIM_BUFFS = [
  ['raidBuffs', 'windfuryTotem', true, 'Windfury Totem', 'Shaman', 'm'], ['raidBuffs', 'strengthOfEarthTotem', 2, 'Strength of Earth', 'Shaman', 'm'], ['raidBuffs', 'graceOfAirTotem', 2, 'Grace of Air', 'Shaman', 'p'],
  ['raidBuffs', 'battleShout', 2, 'Battle Shout', 'Warrior', 'm'], ['raidBuffs', 'trueshotAura', true, 'Trueshot Aura', 'Hunter', 'h'], ['raidBuffs', 'leaderOfThePack', true, 'Leader of the Pack', 'Druid', 'p'], ['raidBuffs', 'moonkinAura', true, 'Moonkin Aura', 'Druid', 'c'],
  ['raidBuffs', 'markOfTheWild', true, 'Mark of the Wild', 'Druid', 'pc'], ['raidBuffs', 'arcaneIntellect', true, 'Arcane Intellect', 'Mage', 'c'], ['raidBuffs', 'prayerOfSpirit', true, 'Divine Spirit', 'Priest', 'c'],
  ['individualBuffs', 'greaterBlessingOfKings', true, 'Blessing of Kings', 'Paladin', 'pc'], ['individualBuffs', 'greaterBlessingOfMight', 2, 'Blessing of Might', 'Paladin', 'p'], ['individualBuffs', 'greaterBlessingOfWisdom', 2, 'Blessing of Wisdom', 'Paladin', 'c'], ['individualBuffs', 'powerInfusions', 1, 'Power Infusion', 'Priest', 'c'],
  ['partyBuffs', 'manaSpringTotem', 'TristateEffectRegular', 'Mana Spring', 'Shaman', 'c'],
  ['debuffs', 'sunderArmor', true, 'Sunder Armor', 'Warrior', 'p'], ['debuffs', 'faerieFire', true, 'Faerie Fire', 'Druid', 'p'], ['debuffs', 'curseOfRecklessness', true, 'Curse of Recklessness', 'Warlock', 'p'], ['debuffs', 'huntersMark', true, "Hunter's Mark", 'Hunter', 'h'], ['debuffs', 'giftOfArthas', true, 'Gift of Arthas', 'Consumable', 'm'],
  ['debuffs', 'curseOfElements', true, 'Curse of the Elements', 'Warlock', 'c'], ['debuffs', 'judgementOfWisdom', true, 'Judgement of Wisdom', 'Paladin', 'c'], ['debuffs', 'judgementOfTheCrusader', 'TristateEffectRegular', 'Judgement of the Crusader', 'Paladin', 'c'],
];
const SIM_SLOT = { 0: 'Head', 1: 'Neck', 2: 'Shoulder', 4: 'Chest', 5: 'Waist', 6: 'Legs', 7: 'Feet', 8: 'Wrist', 9: 'Hands', 10: 'Ring', 11: 'Ring', 12: 'Trinket', 13: 'Trinket', 14: 'Back', 15: 'Main hand', 16: 'Off hand', 17: 'Ranged' };
const ITEM_SLOTS = { 1: [0], 2: [1], 3: [2], 4: [14], 5: [4], 6: [8], 7: [9], 8: [5], 9: [6], 10: [7], 11: [10, 11], 12: [12, 13], 14: [17] };
const ONE_KIND = c => ['Flask', 'Food'].includes(c.category) || /^Weapon/.test(c.category);
// Loggen siger kun "Well Fed"; simulatoren bruger den mest almindelige mad med samme virkning
const foodName = n => (n.startsWith('Well Fed, simmed as ') ? `Food (like ${n.slice(20)})` : n);
const simKind = (cls, spec) => (cls === 'Hunter' ? 'ph' : CASTER(cls, spec) ? 'c' : 'pm');

// Et item i en slot, med dine egne enchants. Giver null, hvis det ikke kan bæres sammen med resten
function wear(kit, gear, slot, id) {
  const it = kit.itemInfo(id), out = {}; if (!it) return null;
  if (Object.values(gear).some(g => g && g.id === id)) return null;
  const mine = gear[slot] || {}, two = it.h === 4, main = gear[15] && kit.itemInfo(gear[15].id);
  if (slot === 16 && main && main.h === 4) return null; // du bærer et tohåndsvåben
  out[slot] = { id, permanentEnchant: mine.permanentEnchant || 0, temporaryEnchant: mine.temporaryEnchant || 0 };
  if (slot === 15 && two && gear[16] && gear[16].id) out[16] = { id: 0 };
  return out;
}

// Alle forsøg, i grupper. Hver række: { label, sub, icon, have, tries: [{ o, note }] } – ved "have" fjernes tingen
function simPlan(kit, ctx, base) {
  const { p, r } = base, tops = ctx.tops || [], kind = simKind(ctx.cls, ctx.spec), fits = t => [...t].some(x => kind.includes(x));
  const env = kit.envOf(r), rows = { buffs: [], consumes: [], items: [], enchants: [], talents: [], stats: [] };
  // Buffs og debuffs
  const own = new Set([...p.own, ...p.casts.filter(c => c.count > 0).map(c => c.name)]), brings = c => c === 'Consumable' || (ctx.raid || []).some(x => x.cls === c);
  for (const [sec, key, val, label, by, who] of SIM_BUFFS) {
    if (!fits(who) || (own.has(label) && ctx.cls === by)) continue; // det du selv kaster, ligger i din rotation
    // Faerie Fire og Curse of Recklessness deler plads på bossen: har I den ene, giver den anden intet
    if ((key === 'curseOfRecklessness' && env.debuffs.faerieFire) || (key === 'faerieFire' && env.debuffs.curseOfRecklessness)) continue;
    const have = env[sec][key] !== undefined, unknown = sec === 'debuffs' && !have && !ctx.me.deb;
    rows.buffs.push({ label, sub: have ? '' : unknown ? 'not collected yet if the boss had it' : by === 'Consumable' ? 'weapon/potion effect' : brings(by) ? `your raid has a ${by}` : `needs a ${by}`, have, ask: !have && !unknown && brings(by), tries: [{ o: { env: e => { if (have) delete e[sec][key]; else e[sec][key] = val; } } }] });
  }
  // World buffs, som du eller de andre havde
  const seenW = new Set();
  for (const [id, wb] of Object.entries(kit.WORLD_BUFFS)) {
    if (seenW.has(wb.name) || !wb.stats) continue;
    const ids = Object.entries(kit.WORLD_BUFFS).filter(([, b]) => b.name === wb.name).map(([i]) => +i), up = s => Math.max(0, ...(s.auras || []).filter(a => ids.includes(a.id)).map(a => a.uptime));
    const mine = up(ctx.me), n = tops.filter(t => up(t) > 0.3).length; if (!(mine > 0.3) && !n) continue;
    seenW.add(wb.name); const sign = mine > 0.3 ? -mine : 1;
    rows.buffs.push({ label: wb.name, sub: `world buff${n ? ` · ${n} of ${tops.length} had it` : ''}`, have: mine > 0.3, tries: [{ o: { bonus: Object.fromEntries(Object.entries(wb.stats).map(([k, v]) => [kit.STAT[k], v * sign])) } }] });
  }
  // Consumables: dine egne, og dem mindst to af de andre brugte
  const mineC = kit.consumesOf(r).filter(c => c.simulated && c.simId), theirs = new Map();
  for (const t of tops) for (const c of kit.consumesFrom(simPlayer(ctx, t, 'x'))) if (c.simulated && c.simId) { const x = theirs.get(c.category + c.name) || theirs.set(c.category + c.name, { ...c, n: 0 }).get(c.category + c.name); x.n++; }
  for (const c of mineC) rows.consumes.push({ label: foodName(c.name), icon: c.icon, sub: c.category.toLowerCase(), have: true, tries: [{ o: { consumes: l => l.filter(x => x.name !== c.name || x.category !== c.category) } }] });
  for (const c of [...theirs.values()].filter(c => c.n >= 2 && !mineC.some(m => m.name === c.name && m.category === c.category)).sort((a, b) => b.n - a.n).slice(0, 10)) {
    const { n, ...use } = c, swap = ONE_KIND(c) && mineC.find(m => m.category === c.category);
    rows.consumes.push({ label: foodName(c.name), icon: c.icon, sub: `${c.category.toLowerCase()} · ${n} of ${tops.length} used it${swap ? ` · instead of ${swap.name}` : ''}`, have: false, ask: true, tries: [{ o: { consumes: l => [...l.filter(x => !swap || x.category !== c.category), use] } }] });
  }
  // Items fra dem du sammenlignes med: de mest brugte i hver slot
  const cand = new Map(), slotOf = s => (s === 11 ? 10 : s === 13 ? 12 : s);
  for (const t of tops) for (const g of (t.gear && t.gear.items) || []) {
    if (!SIM_SLOT[g.slot] || !kit.hasItem(g.id) || Object.values(p.gear).some(x => x.id === g.id)) continue;
    const k = slotOf(g.slot) + ':' + g.id, x = cand.get(k) || cand.set(k, { ...g, slot: slotOf(g.slot), n: 0 }).get(k); x.n++;
  }
  const perSlot = new Map(); for (const c of [...cand.values()].sort((a, b) => b.n - a.n || b.il - a.il)) { const l = perSlot.get(c.slot) || perSlot.set(c.slot, []).get(c.slot); if (l.length < (c.slot === 12 || c.slot >= 15 ? 3 : 2)) l.push(c); }
  const nameAt = s => { const g = ctx.me.gear.items.find(x => x.slot === s); return g ? g.name : 'nothing'; };
  const tryItem = (slot, id) => [slot, ...(slot === 10 ? [11] : slot === 12 ? [13] : [])].map(s => ({ s, g: wear(kit, p.gear, s, id) })).filter(x => x.g).map(x => ({ o: { gear: x.g }, note: `instead of ${nameAt(x.s)}` }));
  for (const c of [...perSlot.values()].flat()) { const tries = tryItem(c.slot, c.id); if (tries.length) rows.items.push({ label: c.name, q: c.q, icon: c.icon, item: c.id, sub: `${SIM_SLOT[c.slot]} · ${c.n} of ${tops.length} wear it`, tries }); }
  // Enchants de har, hvor du intet har
  for (const [slot, g] of Object.entries(p.gear)) {
    if (g.permanentEnchant || !SIM_SLOT[slot] || +slot === 17) continue;
    const c = {}; for (const t of tops) { const e = t.pull && t.pull.ench && t.pull.ench[slot]; if (e && e[0] && kit.enchantInfo(e[0])) c[e[0]] = (c[e[0]] || 0) + 1; }
    const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; if (!best) continue;
    rows.enchants.push({ label: `${SIM_SLOT[slot]}: ${kit.enchantInfo(+best[0]).n}`, sub: `${best[1]} of ${tops.length} use it · you have none`, ask: true, tries: [{ o: { gear: { [slot]: { ...g, permanentEnchant: +best[0] } } } }] });
  }
  // Deres talenter med dit gear
  const builds = new Map(); for (const t of tops) if (t.pull && t.pull.tree && t.pull.tree !== p.talents) { const x = builds.get(t.pull.tree) || builds.set(t.pull.tree, []).get(t.pull.tree); x.push(t.actor.name); }
  if (p.talents) for (const [tree, who] of [...builds].sort((a, b) => b[1].length - a[1].length).slice(0, 4)) rows.talents.push({ label: `${who.length === 1 ? who[0] + "'s" : `The build ${who.length} of them use`}${who.length === 1 ? ' build' : ''}`, sub: tree.split('-').map(x => [...x].reduce((a, d) => a + +d, 0)).join(' / '), tries: [{ o: { talents: tree } }] });
  // Stats: hvad giver en almindelig mængde?
  const S = kit.STAT, st = kind === 'c' ? [['Spell damage', 'spellDamage', 20], ['Intellect', 'intellect', 20]] : [[ctx.cls === 'Hunter' ? 'Ranged attack power' : 'Attack power', ctx.cls === 'Hunter' ? 'rangedAttackPower' : 'attackPower', 40], ['Strength', 'strength', 20], ['Agility', 'agility', 20]];
  for (const [label, key, n] of [...st, ['Hit', 'hitRating', 10, '1%'], ['Crit', 'critRating', 14, '1%'], ['Haste', 'hasteRating', 10, '1%']]) if (!(ctx.cls === 'Hunter' && key === 'strength')) rows.stats.push({ label: `+${n} ${label.toLowerCase()}${/Rating/.test(key) ? ' rating' : ''}`, sub: /Rating/.test(key) ? '= 1%' : '', tries: [{ o: { bonus: { [S[key]]: n } } }] });
  return { rows, tryItem };
}

// ---------- Kør ----------
const simRuns = new Map(); // resultater huskes, så længe siden er åben
let SIMCTX = null;
const simReady = ctx => !!((ctx.me.pull && ctx.me.pull.tree) || ctx.me.tal);
const simKey = c => [c.code, c.fight.id, c.actor.name, c.group].join('|');
const simTank = ctx => { // bossen slår på en tank, som den gjorde i loggen
  const t = ctx.deep && ctx.deep.tank && ctx.deep.tank[ctx.actor.name], b = t && t.bossMelee;
  if (!b) return {};
  const up = n => Math.max(0, ...((ctx.deep.deb || []).filter(d => n.test(d.name)).map(d => d.uptime))), ap = Math.max(0, 320 - 204 * up(/^Demoralizing/));
  return { tank: { swingSpeed: b.swingGapSec * (b.dualWield ? 2 : 1) / (1 + 0.2 * up(/^Thunder Clap/)), dualWield: b.dualWield, minBaseDamage: b.hitBeforeArmor / (1.25 + 0.00102 * ap) }, tankHealing: t.dtps };
};
const simVal = (ctx, x) => (ctx.role === 'tanks' ? x.tps : x.dps);
// Forskel og usikkerhed: begge kører med samme terningkast, så parvis forskel er mere præcis end to løse tal
function simDiff(ctx, base, x) {
  const d = simVal(ctx, x) - simVal(ctx, base), n = Math.min((x.all || []).length, (base.all || []).length);
  if (ctx.role === 'tanks' || n < 20) return { d, se: Math.sqrt((x.sd || 0) ** 2 + (base.sd || 0) ** 2) / Math.sqrt(Math.max(20, n || 200)) };
  let s = 0, q = 0; for (let i = 0; i < n; i++) { const v = x.all[i] - base.all[i]; s += v; q += v * v; }
  return { d, se: Math.sqrt(Math.max(0, q / n - (s / n) ** 2) / n) };
}
async function runSim(ctx) {
  const key = simKey(ctx), st = { phase: 'load', done: 0, of: 1 }; simRuns.set(key, st);
  const paint = () => { const el = document.getElementById('sim'); if (el && SIMCTX && simKey(SIMCTX) === key) el.innerHTML = simInner(ctx, st); };
  paint();
  try {
    const pool = await simPool(), kit = pool.kit, p = simPlayer(ctx), r = kit.rawOf(p);
    if (!r) throw new Error(`the simulator has no ${ctx.spec} ${ctx.cls} yet`);
    const it = 400, extra = simTank(ctx), go = o => pool.run(kit.request(r, { iterations: it, ...extra, ...o }));
    const plan = simPlan(kit, ctx, { p, r }); st.missing = kit.missingItems(r); st.detected = kit.envOf(r).detected; st.p = p; st.kit = kit; st.r = r; st.go = go; st.plan = plan;
    st.base = await go({}); st.rows = plan.rows; st.phase = 'run';
    const all = Object.values(plan.rows).flat(), jobs = all.flatMap(row => row.tries.map(t => [row, t])); st.of = jobs.length;
    let last = 0;
    await Promise.all(jobs.map(async ([row, t]) => {
      try { t.res = simDiff(ctx, st.base, await go(t.o)); } catch (e) { t.err = e.message; }
      st.done++; if (Date.now() - last > 700) { last = Date.now(); paint(); }
    }));
    st.phase = 'done';
  } catch (e) { st.phase = 'error'; st.error = e.message; }
  paint();
}
async function simTryItem(id) {
  const ctx = SIMCTX, st = simRuns.get(simKey(ctx)), kit = st && st.kit; if (!kit) return;
  const it = kit.itemInfo(id), slots = it.t === 13 ? (it.h === 3 ? [16] : it.h === 2 ? [15, 16] : [15]) : ITEM_SLOTS[it.t] || [];
  const nameAt = s => { const g = ctx.me.gear.items.find(x => x.slot === s); return g ? g.name : 'nothing'; };
  const tries = slots.map(s => ({ s, g: wear(kit, st.p.gear, s, id) })).filter(x => x.g).map(x => ({ o: { gear: x.g }, note: `instead of ${nameAt(x.s)}` }));
  st.own = st.own || []; const row = { label: it.n, q: it.q, icon: it.i, item: id, sub: slots.length ? SIM_SLOT[slots[0]] : '', tries }; st.own.unshift(row);
  const paint = () => { const el = document.getElementById('sim-own'); if (el) el.innerHTML = simList(ctx, st, st.own, { keep: true }); };
  if (!tries.length) row.none = 'You already wear it, or it can\'t be worn with your weapon.';
  paint();
  for (const t of tries) { try { t.res = simDiff(ctx, st.base, await st.go(t.o)); } catch (e) { t.err = e.message; } }
  paint();
}

// ---------- Visning ----------
const bestTry = row => row.tries.filter(t => t.res).sort((a, b) => b.res.d - a.res.d)[0];
function simList(ctx, st, rows, o = {}) {
  const base = simVal(ctx, st.base), unit = ctx.role === 'tanks' ? 'TPS' : 'DPS';
  const list = rows.map(row => { const t = bestTry(row), v = t ? (row.have ? -t.res.d : t.res.d) : null; return { row, t, v, sure: t && Math.abs(v) > 2 * t.res.se && Math.abs(v) / base > 0.001 }; });
  if (!o.keep) list.sort((a, b) => (b.v ?? -1e9) - (a.v ?? -1e9));
  const big = Math.max(...(o.all || list).map(x => Math.abs(x.v || 0)), base * 0.02);
  return `<div class="sim-list">${list.map(({ row, t, v, sure }) => `<div class="sim-row ${row.ask && sure && v > 0 ? 'ask' : ''}">
    ${row.icon !== undefined ? abilityIcon(row) : ''}<div class="sim-name"><b ${row.q ? `style="color:${QUALITY[row.q] || 'inherit'}"` : ''}>${row.item ? `<a class="plain" href="https://www.wowhead.com/forever/item=${row.item}" target="_blank" rel="noopener">${esc(row.label)}</a>` : esc(row.label)}</b><span class="small muted">${row.have ? '<span class="ok-txt">you had it</span>' + (row.sub ? ' · ' : '') : ''}${esc(row.sub)}${t && t.note ? ` · ${esc(t.note)}` : ''}</span></div>
    <span class="sim-bar">${t ? `<i class="${v >= 0 ? 'up' : 'down'}" style="width:${sure ? Math.min(100, Math.abs(v) / big * 100).toFixed(1) : 0}%"></i>` : ''}</span>
    <span class="num sim-v" ${t ? `title="± ${pct(2 * t.res.se / base)} (random variation)"` : ''}>${row.none ? `<span class="small muted">${esc(row.none)}</span>` : !t ? (row.tries.some(x => x.err) ? '<span class="small muted" title="' + esc(row.tries.find(x => x.err).err) + '">can\'t be simulated</span>' : '<span class="muted">…</span>') : sure ? `<b class="${v >= 0 ? 'ok-txt' : 'bad-txt'}">${v >= 0 ? '+' : '−'}${pct(Math.abs(v) / base)}</b><span class="small muted">${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))} ${unit}</span>` : '<span class="muted">about 0</span>'}</span></div>`).join('')}</div>`;
}
function simInner(ctx, st) {
  const unit = ctx.role === 'tanks' ? 'TPS' : 'DPS', what = ctx.role === 'tanks' ? 'threat' : 'damage';
  const intro = `<h3>Simulator: what is it worth?</h3>${how('est', `WoWSims fights a boss with your gear, talents, buffs and consumables from this kill, about 400 times, and then again with one thing changed. It stands still on one target and plays a fixed rotation, so read it as “which is better, and roughly how much” – not as what you would have done on this boss.`)}`;
  // Uden dine rigtige talenter gættes der på et standardbuild, og så kan tallene være helt forkerte (fx Mutilate til en rogue med sværd)
  if (!simReady(ctx)) return `${intro}<p class="warn-txt"><b>Your talents from this kill are not collected yet, and the simulator is not worth much without them.</b></p><p class="small muted">They come with one of the next updates, newest raids first. If the log is private on Warcraft Logs they can't be read – try another kill.</p>`;
  if (!st || st.phase === 'error') return `${intro}${st ? `<p class="bad-txt">Could not run: ${esc(st.error)}</p>` : ''}
    <p><button class="btn" data-act="sim">▶ Run the simulator</button> <span class="small muted">Takes about a minute and runs on your own computer. Downloads 8 MB the first time.</span></p>
    ${!ctx.me.pull ? '<p class="small warn-txt">Only your talent points per tree are known for this kill, so the closest standard build and no enchants are used.</p>' : ''}`;
  if (st.phase === 'load') return `${intro}<p>Getting the simulator ready…</p>`;
  const base = simVal(ctx, st.base), real = ctx.role === 'tanks' ? (((ctx.deep || {}).tank || {})[ctx.actor.name] || { threat: {} }).threat.onTanked : ctx.me.perSec, R = st.rows;
  const card = (t, sub, rows, extra = '') => (rows.length ? `<div class="card sim-card"><h3>${t}</h3><p class="small muted">${sub}</p>${simList(ctx, st, rows)}${extra}</div>` : '');
  const running = st.phase === 'run';
  const wins = running ? [] : [...R.items, ...R.enchants, ...R.talents, ...R.consumes.filter(x => !x.have), ...R.buffs.filter(x => !x.have && x.ask)].map(row => ({ row, t: bestTry(row) })).filter(x => x.t && x.t.res.d > 2 * x.t.res.se && x.t.res.d / base > 0.003).sort((a, b) => b.t.res.d - a.t.res.d).slice(0, 3);
  return `<div class="card">${intro}
    <div class="stats sim-stats"><div class="stat"><div class="label">Your setup, simulated</div><div class="stat-v">${fmt(base)} ${unit}</div></div>
      ${real ? `<div class="stat"><div class="label">What you did</div><div class="stat-v">${fmt(real)} ${unit}</div><div class="small muted">${pct(real / base, 0)} of the simulation</div></div>` : ''}
      ${wins.length ? `<div class="stat sim-best"><div class="label">Biggest upgrades found</div>${wins.map(x => `<div><b class="ok-txt">+${pct(x.t.res.d / base)}</b> ${esc(x.row.label)}</div>`).join('')}</div>` : running ? `<div class="stat sim-best"><div class="label">Simulating</div><div class="sim-progress"><i style="width:${(st.done / st.of * 100).toFixed(0)}%"></i></div><div class="small muted">${st.done} of ${st.of}</div></div>` : ''}</div>
    ${real > base * 1.15 ? '<p class="small warn-txt">You did clearly more than the simulation. That is normal on bosses with adds or extra damage taken, and when buffs are missing in the log. The order below still holds.</p>' : ''}
    ${!ctx.me.pull ? '<p class="small warn-txt">Only your talent points per tree are known for this kill, so the closest standard build and no enchants are used.</p>' : ''}
    ${st.missing.length ? `<p class="small muted">Not in the simulator, so worth nothing here: ${st.missing.map(x => esc(x.name || (ctx.me.gear.items.find(g => g.id === (x.id || x)) || {}).name || 'item ' + (x.id || x))).join(', ')}.</p>` : ''}
    <p class="small muted" style="margin-bottom:0">Percent is of your own simulated ${what}. “About 0” means smaller than the random variation. Don't add numbers up: things overlap.</p></div>
    <div class="sim-grid">
      ${card('Items they wear', 'Swapped in one at a time, with your enchants on them.', R.items)}
      ${card('Raid buffs &amp; debuffs', 'What each one gives you. Yellow line = your raid could have given it, but you didn\'t have it.', R.buffs)}
      ${card('Consumables', 'What yours gave you, and what theirs would add.', R.consumes)}
      ${card('Missing enchants', 'The enchant most of them use, where you have none.', R.enchants)}
      ${card('Their talents', 'Their build with your gear and your buffs. The fixed rotation may not suit every build.', R.talents)}
      ${card('What stats are worth', 'Add this much to your gear and nothing else.', R.stats)}
    </div>
    <div class="card"><h3>Try any item</h3><p class="small muted">Search for an item to see it on your character.</p>
      <div class="sim-search"><input type="text" class="search" id="sim-q" placeholder="Item name" aria-label="Item name" autocomplete="off" ${running ? 'disabled' : ''}><div class="hits" id="sim-hits" hidden></div></div><div id="sim-own">${st.own ? simList(ctx, st, st.own, { keep: true }) : ''}</div></div>`;
}
function simCard(ctx) {
  SIMCTX = ctx;
  const st = simRuns.get(simKey(ctx));
  return `<div id="sim" class="${st && st.base ? '' : ''}">${st && st.phase !== 'error' && st.phase !== 'load' ? simInner(ctx, st) : `<div class="card">${simInner(ctx, st)}</div>`}</div>`;
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-act="sim"]') && SIMCTX) { e.preventDefault(); runSim(SIMCTX); return; }
  const h = e.target.closest('[data-simitem]');
  if (h) { e.preventDefault(); document.getElementById('sim-hits').hidden = true; document.getElementById('sim-q').value = ''; simTryItem(+h.dataset.simitem); }
});
document.addEventListener('input', e => {
  if (e.target.id !== 'sim-q') return;
  const box = document.getElementById('sim-hits'), w = norm(e.target.value).trim().split(/\s+/).filter(Boolean);
  if (w.join('').length < 3) { box.hidden = true; return; }
  const hits = Object.entries(globalThis.__kitData['items.json']).filter(([, i]) => (i.t === 13 || ITEM_SLOTS[i.t]) && w.every(x => norm(i.n).includes(x))).sort((a, b) => b[1].l - a[1].l).slice(0, 12);
  box.innerHTML = hits.map(([id, i]) => `<a href="#" data-simitem="${id}"><b style="color:${QUALITY[i.q] || 'inherit'}">${esc(i.n)}</b> <span class="small muted">item level ${i.l || '–'}</span></a>`).join('') || '<p class="small muted" style="margin:8px">No item with that name.</p>';
  box.hidden = false;
});
