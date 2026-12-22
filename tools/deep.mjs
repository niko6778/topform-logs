// Dybe tal for healers og tanks, bossens liv over tid og hele talenttræet.
// Regnestykkerne er Parse Mirrors (MIT, github.com/nordens-paris/tools), samlet i deep.mjs på grenen "sim-build".
// Her er oversættelsen fra Warcraft Logs' v2-API til det v1-format, de regner på, og hvad vi gemmer til siden.
import fs from 'node:fs';
import path from 'node:path';

const q = s => JSON.stringify(String(s));
const VIEWS = { healing: 'Healing', 'damage-taken': 'DamageTaken', 'damage-done': 'DamageDone', summary: 'All', deaths: 'Deaths', buffs: 'Buffs', debuffs: 'Debuffs', casts: 'Casts', resources: 'Resources', 'resources-hp': 'DamageDone' };

// Hent værktøjerne én gang pr. job og læg simulatorens filer ved siden af data, så siden kan bruge dem
const REPO = 'niko6778/topform-logs';
const SIM_FILES = ['wowsim.wasm.gz', 'wasm_exec.js', 'simkit.js', 'kit-data.json', 'talents.json', 'LICENSE-parse-mirror', 'LICENSE-wowsims'];
export async function loadKit(out) {
  // Slå commit'et op først: filer på en gren kan være op til 5 minutter gamle
  const sha = await fetch(`https://api.github.com/repos/${REPO}/commits/sim-build`, { headers: { Accept: 'application/vnd.github.sha', ...(process.env.GITHUB_TOKEN ? { Authorization: 'Bearer ' + process.env.GITHUB_TOKEN } : {}) } }).then(r => (r.ok ? r.text() : '')).catch(() => '');
  const base = `https://raw.githubusercontent.com/${REPO}/${/^[0-9a-f]{40}$/.test(sha) ? sha : 'sim-build'}/`;
  const get = async f => { const r = await fetch(base + f, { signal: AbortSignal.timeout(120e3) }); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
  const dir = path.join(out, 'sim'), ver = path.join(dir, 'version.json');
  const now = (await get('version.json')).toString();
  let have = null; try { have = fs.readFileSync(ver, 'utf8'); } catch { /* første gang */ }
  if (have !== now) {
    fs.mkdirSync(dir, { recursive: true });
    for (const f of SIM_FILES) fs.writeFileSync(path.join(dir, f), await get(f));
    fs.writeFileSync(ver, now);
    console.log('Simulator files updated:', now.trim());
  }
  globalThis.__kitData = JSON.parse(fs.readFileSync(path.join(dir, "kit-data.json"), "utf8"));
  const tmp = path.resolve('.deep-kit.mjs');
  fs.writeFileSync(tmp, await get('deep.mjs'));
  return import('file://' + tmp);
}

// WCL skriver "Sunder Armor (Rank 5)". Beregningerne slår op på det rene navn, fx for at finde threat.
const plain = n => (typeof n === 'string' ? n.replace(/ \(Rank \d+\)$/, '') : n);
const plainAll = x => JSON.parse(JSON.stringify(x), (k, v) => (k === 'name' ? plain(v) : v));

// Læser én kamp og svarer i v1-format. Alt huskes, så flere spillere i samme kamp ikke koster ekstra.
export function reader(gql, code, fightId) {
  const memo = new Map();
  const once = (k, fn) => { if (!memo.has(k)) memo.set(k, fn()); return memo.get(k); };
  const report = async (body, cost) => { const r = (await gql(`{ reportData { report(code:${q(code)}) { ${body} } } }`, {}, cost)).reportData.report; if (!r) throw new Error('report not found: ' + code); return r; };
  const meta = () => once('meta', async () => {
    const r = await report(`fights(fightIDs:[${fightId}]) { id encounterID name kill startTime endTime size friendlyPlayers friendlyPets { id petOwner } enemyNPCs { id gameID } gameZone { id } }
      masterData { abilities { gameID name icon type } actors { id name type subType gameID icon petOwner server } }`, 2);
    const f = r.fights[0]; if (!f) throw new Error('fight not found');
    const actors = new Map(r.masterData.actors.map(a => [a.id, a])), ab = new Map(r.masterData.abilities.map(a => [a.gameID, { guid: a.gameID, name: plain(a.name), abilityIcon: a.icon, type: Number(a.type) || a.type }]));
    const fights = [{ id: f.id, boss: f.encounterID, start_time: f.startTime, end_time: f.endTime, name: f.name, kill: f.kill, size: f.size, zoneID: f.gameZone && f.gameZone.id }];
    const act = (id, type) => { const a = actors.get(id) || { id, name: String(id) }; return { id, name: a.name, type: type || a.subType || a.type, icon: a.icon || a.subType || '', guid: a.gameID, server: a.server, fights: [{ id: f.id }] }; };
    const friendlies = (f.friendlyPlayers || []).map(id => act(id));
    const friendly = id => { const a = actors.get(id); return !!a && (a.type === 'Player' || (a.type === 'Pet' && a.petOwner != null && (actors.get(a.petOwner) || {}).type === 'Player')); };
    return { f, ab, friendly, resp: { title: '', lang: 'en', fights, friendlies, enemies: [...new Map((f.enemyNPCs || []).map(e => [e.id, act(e.id)])).values()] } };
  });
  const range = (m, o = {}) => `fightIDs:[${fightId}], startTime:${m.f.startTime}, endTime:${m.f.endTime}`;
  return {
    meta,
    fights: async () => (await meta()).resp,
    events: (view, _r, s, e, o = {}) => once(`e:${view}:${s}:${e}:${JSON.stringify(o)}`, async () => {
      const m = await meta(), out = [];
      const before = s < m.f.startTime; // noget fra før kampen (fx om Righteous Fury var slået til)
      let from = before ? s : m.f.startTime;
      for (let page = 0; page < 12 && from != null; page++) {
        const who = o.sourceid == null ? '' : view === 'buffs' ? `, targetID:${o.sourceid}` : `, sourceID:${o.sourceid}`;
        const x = (await report(`x: events(dataType:${VIEWS[view]}, ${before ? "" : `fightIDs:[${fightId}], `}startTime:${from}, endTime:${before ? e : m.f.endTime}, limit:10000, includeResources:true${who}${o.abilityid != null ? `, abilityID:${o.abilityid}` : ''}${o.hostility ? ', hostilityType:Enemies' : ''}${o.filter ? `, filterExpression:${q(o.filter)}` : ''}) { data nextPageTimestamp }`, 3)).x;
        for (const ev of (x && x.data) || []) {
          const a = ev.abilityGameID;
          if (a != null) { ev.ability = m.ab.get(a) || { guid: a, name: 'Spell ' + a }; delete ev.abilityGameID; }
          if (ev.auras) ev.auras = ev.auras.map(x => ({ ...x, name: plain(x.name) }));
          ev.sourceIsFriendly = m.friendly(ev.sourceID); ev.targetIsFriendly = m.friendly(ev.targetID);
          out.push(ev);
        }
        from = x && x.nextPageTimestamp;
      }
      return out;
    }),
    table: (view, _r, o = {}) => once(`t:${view}:${JSON.stringify(o)}`, async () => {
      const m = await meta();
      const x = (await report(`x: table(dataType:${VIEWS[view]}, ${range(m)}${o.abilityid != null ? `, abilityID:${o.abilityid}` : ''}${o.sourceid != null ? `, ${view === 'buffs' ? 'targetID' : 'sourceID'}:${o.sourceid}` : ''}${o.hostility ? ', hostilityType:Enemies' : ''}${o.filter ? `, filterExpression:${q(o.filter)}` : ''})`, 2)).x;
      return plainAll((x && x.data) || x || {});
    }),
    buffs(r, start, end, sourceId) { return this.table('buffs', r, { sourceid: sourceId }); },
    bossDebuffs(r, start, end, name) { return this.table('debuffs', r, { hostility: 1, ...(name ? { filter: `source.name="${name}"` } : {}) }); },
  };
}

const r3 = v => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
// Bossens liv: [[ms, promille, boss-nr]], ét punkt hvert 2. sekund
export function hpCurve(kit, events, bosses, start) {
  const pts = kit.bossHpTimeline(events, bosses, start), out = [], ids = [...new Set(bosses.values())];
  let last = -9;
  for (const p of pts) { if (p.t - last < 2) continue; last = p.t; out.push([Math.round(p.t), Math.round(p.pct * 10), ids.indexOf(p.boss)]); }
  return out;
}
export const bossesOf = (kit, m) => new Map(m.resp.enemies.filter(e => kit.isBossEnemy(e, m.f.encounterID)).map(e => [e.id, e.name]));
// Hvad loggen siger om hver spiller ved pull: talenter, enchants (som numre), race-gæt og stats
export function pullInfo(kit, ci) {
  const t = ci.talentTree && ci.talentTree.length ? kit.talentsFromTree(ci.talentTree) : {};
  return {
    ...(t.talents ? { tree: t.talents } : {}),
    ench: Object.fromEntries((ci.gear || []).map((g, i) => [i, [g.permanentEnchant || 0, g.temporaryEnchant || 0]]).filter(([, x]) => x[0] || x[1])),
    base: { str: ci.strength, agi: ci.agility, sta: ci.stamina, int: ci.intellect, spi: ci.spirit, armor: ci.armor }, faction: ci.faction,
    own: [...new Set((ci.auras || []).filter(a => a.source === ci.sourceID).map(a => plain(a.name)).filter(Boolean))],
  };
}
export function healerOut(h) {
  const { source, icon, specLabel, raw, ...o } = h;
  if (o.mana) o.mana = { ...o.mana, curve: o.mana.curve.map(c => [c.t, Math.round(c.pct * 100)]) };
  delete o.name;
  return JSON.parse(JSON.stringify(o, (k, v) => r3(v)));
}
export function tankOut(t) {
  const { source, icon, specLabel, className, name, ...o } = t;
  if (o.gear) delete o.gear.stats;
  if (o.opener) o.opener.actions = o.opener.actions.slice(0, 30).map(a => ({ t: r3(a.t), name: a.name, icon: a.icon, outcome: a.outcome, threat: Math.round(a.threat) }));
  return JSON.parse(JSON.stringify(o, (k, v) => r3(v)));
}

const HEALERS = /^(holy|discipline|restoration)$/i;
/** Alt det dybe for ét af jeres egne kills. players: [{ name, id, role }]. Koster ca. 15-25 point. */
export async function deepFight(kit, gql, code, fight, players) {
  const rd = reader(gql, code, fight.id), m = await rd.meta(), out = { v: 1, at: Date.now() };
  const bosses = bossesOf(kit, m), start = m.f.startTime;
  const raid = await kit.fetchHealerFight(rd, code, fight.id);
  // Bossens liv: står på hvert hit. De to, der gjorde mest skade, er nok til at følge den hele vejen
  const top = ((await rd.table('damage-done', code)).entries || []).filter(e => players.some(p => p.id === e.id && p.role !== 'healers')).sort((a, b) => b.total - a.total).slice(0, 2);
  const hp = (await Promise.all(top.map(p => rd.events('resources-hp', code, start, m.f.endTime, { sourceid: p.id })))).flat();
  out.hp = hpCurve(kit, hp, bosses, start); out.bosses = [...new Set(bosses.values())];
  const deb = await rd.bossDebuffs(code, start, m.f.endTime), tot = deb.totalTime || m.f.endTime - start;
  out.deb = (deb.auras || []).map(a => ({ id: a.guid, name: a.name, icon: a.abilityIcon, uptime: r3(Math.min(1, a.totalUptime / tot)), uses: a.totalUses }));
  const nameOf = id => (m.resp.friendlies.find(a => a.id === id) || {}).name;
  out.ci = Object.fromEntries(raid.combatants.filter(c => nameOf(c.sourceID)).map(c => [nameOf(c.sourceID), pullInfo(kit, c)]));
  const model = new kit.FightModel(raid);
  try {
    const h = kit.healerFightSummary(model);
    out.heal = Object.fromEntries(h.healers.map(x => [x.name, { ...healerOut(x), rank: JSON.parse(JSON.stringify(kit.healerRank(x, m.f.encounterID) || null, (k, v) => r3(v))) }]));
    out.raid = h.raid; out.tanks = h.tanks; out.dead = JSON.parse(JSON.stringify(h.deaths, (k, v) => r3(v)));
  } catch (e) { if (/OutOfPoints/.test(e.constructor.name)) throw e; out.healErr = String(e.message).slice(0, 120); }
  out.tank = {};
  for (const p of players.filter(p => p.role === 'tanks')) {
    try { const d = await kit.fetchTankFight(rd, code, fight.id, p.id); out.tank[p.name] = tankOut(kit.tankMetrics(d, model)); }
    catch (e) { (out.tankErr = out.tankErr || {})[p.name] = String(e.message).slice(0, 120); if (/OutOfPoints/.test(e.constructor.name)) throw e; }
  }
  return out;
}
/** En anden guilds tank på samme boss, til sammenligning (ca. 8-10 point). */
export async function deepTank(kit, gql, code, fightId, name) {
  const d = await kit.fetchTankFightLite(reader(gql, code, fightId), code, fightId, name);
  return tankOut(kit.tankMetrics(d));
}

/** De andre spillere: talenter/enchants ved pull og bossens liv, så pauser og talenter kan sammenlignes. Ca. 2 point pr. spiller.
 *  list: [{ code, fight: {id,startTime,endTime}, enc, id, t }] – t (den gemte spiller) udfyldes direkte. */
export async function addPulls(kit, gql, list) {
  let n = 0;
  for (let i = 0; i < list.length; i += 6) {
    const group = list.slice(i, i + 6);
    const d = await gql(`{ reportData { ${group.map((p, k) => { const f = `fightIDs:[${p.fight.id}], startTime:${p.fight.startTime}, endTime:${p.fight.endTime}`;
      return `r${k}: report(code:${q(p.code)}) { fights(fightIDs:[${p.fight.id}]) { enemyNPCs { id gameID } } masterData { actors(type:"NPC") { id name subType gameID } }
        ci: events(dataType:CombatantInfo, ${f}, sourceID:${p.id}) { data } hp: events(dataType:DamageDone, ${f}, sourceID:${p.id}, includeResources:true, limit:10000) { data } }`; }).join('\n')} } }`, {}, group.length * 3);
    group.forEach((p, k) => {
      const r = d.reportData['r' + k]; if (!r) { p.t.pull = p.t.pull || null; return; }
      const c = ((r.ci && r.ci.data) || []).find(e => e.gear && e.gear.length);
      p.t.pull = c ? pullInfo(kit, kit.normalizeCombatantInfo(c)) : null;
      const inFight = new Set(((r.fights[0] || {}).enemyNPCs || []).map(e => e.id));
      const bosses = new Map(r.masterData.actors.filter(a => inFight.has(a.id) && kit.isBossEnemy({ type: a.subType, guid: a.gameID }, p.enc)).map(a => [a.id, a.name]));
      const hp = hpCurve(kit, (r.hp && r.hp.data) || [], bosses, p.fight.startTime);
      if (hp.length >= 8) { p.t.hp = hp; p.t.hpB = [...new Set(bosses.values())]; }
      n++;
    });
  }
  return n;
}
