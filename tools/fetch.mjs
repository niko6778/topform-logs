// Henter Topforms logs fra Warcraft Logs og gemmer færdige analyser som JSON til siden.
// Kører på GitHub (se .github/workflows/update.yml). Nøglen findes kun som GitHub-secret.
//   node tools/fetch.mjs <mappe til data>
//   node tools/fetch.mjs <mappe til data> live   (raid-aftener: kun nye boss kills, 1-2 point når intet er sket)
//
// Rækkefølge hver time, indtil timens API-point er brugt (gratis client: 1000 point/time, ca. 1 point pr. tabel):
//   1. find logs (Discord #logs, logs.txt, og andre logs fra dem der plejer at uploade Topforms raids)
//   2. hver Topform-spiller i hvert kill
//   3. verdens top 5 i samme spec på samme boss
//   4. 5 spillere på dit eget niveau (lidt over din placering, med gear og kill-tid som dit)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadKit, deepFight, deepTank, addPulls } from './deep.mjs';
import { mechFight, REFERENCE } from './mech.mjs';
import { sunderFight } from './sunder.mjs';
const { summarize, matchRoster, looseName, talentSplit, fixSpec, swingsOf, targetsOf } = createRequire(import.meta.url)('../site/calc.js');

const OUT = process.argv[2] || 'data', LIVE = process.argv[3] === 'live';
const { WCL_ID, WCL_SECRET, LOGS_URL } = process.env;
const WORLD_N = 5;             // verdens top: så mange
const PEER_N = 5;              // dit niveau: så mange
const KEEP_POINTS = 25;        // så mange API-point lader vi være tilbage i timen
const RAID_KEEP = 600;         // mens I raider: så mange point gemmes til nye boss kills (et kill koster ca. 60)
let keep = KEEP_POINTS;
const LIVE_MS = 2 * 864e5;     // rapporter yngre end dette tjekkes for nye kills
const PARSE_MS = 14 * 864e5;   // parses ændrer sig, mens andre guilds raider
const WORLD_MS = 4 * 864e5;    // hvor længe en liste over verdens top er frisk (for raids fra den seneste uge)
const PEER_MS = 7 * 864e5;
const NEW_MS = 7 * 864e5;      // raids ældre end dette: sammenligningen hentes, hvis den mangler, men opdateres ikke igen
const RETRY_MS = 864e5;        // et opslag der fejlede, prøves igen efter et døgn – ikke hver time
const RANK_MS = 12 * 3600e3;   // parses på raids ældre end LIVE_MS
const MAX_PAGE = 20;           // Warcraft Logs viser kun de første 20 sider af en rangliste (nr. 1-2000)
const DISCOVER_DAYS = 21;      // hvor langt tilbage vi leder efter uploadernes andre logs
const MIN_KNOWN = 6;           // så mange kendte Topform-raiders skal være med, før en log tælles med
const GUILD_SHARE = 0.5;       // guild-run: mindst halvdelen af spillerne er kendte Topform-raiders
const isRaidBoss = f => f.encounterID > 0 && !(f.size && f.size <= 5); // 5-mands dungeons er ikke raids
const LINKED = new Set();      // logs nogen selv har sendt ind (#logs, logs.txt, teams.json): dem tager vi altid med
let DISCORD = null;            // links i #logs lige nu (null = kunne ikke læses)
const END = Date.now() + 55 * 60e3; // én omgang; jobbet venter selv på nye point og kører en ny omgang

for (const d of ['', 'deep', 'fights', 'tops', 'peers', 'raids', 'mech', 'sunder']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
const read = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); } catch { return def; } };
const compact = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);
const write = (f, o) => fs.writeFileSync(path.join(OUT, f), JSON.stringify(o, compact));
const index = read('index.json', { reports: [] });
index.rejected = index.rejected || [];
const save = () => { index.updated = Date.now(); write('index.json', index); };
const status = { world: 0, peers: 0, fights: 0 };

// ---------- Warcraft Logs ----------
class OutOfPoints extends Error {}
let token = null, points = null;
const API = 'https://www.warcraftlogs.com/api/v2/client'; // forever.warcraftlogs.com har intet API; www kender alle logs
async function login() {
  const res = await fetch('https://www.warcraftlogs.com/oauth/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${WCL_ID.trim()}:${WCL_SECRET.trim()}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`Warcraft Logs login failed (HTTP ${res.status}) – check WCL_ID and WCL_SECRET`);
  token = (await res.json()).access_token;
}
async function gql(query, variables, cost = 3) {
  if (Date.now() > END) throw new OutOfPoints('time is up, continuing in the next run');
  if (points && points.limitPerHour - points.pointsSpentThisHour < keep + cost) throw new OutOfPoints('API points used for this hour, continuing in the next run');
  if (!token) await login();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn } }'), variables }),
      signal: AbortSignal.timeout(90e3),
    });
    if (res.status === 429) throw new OutOfPoints('API limit reached');
    if (res.status >= 500 && attempt < 2) { await new Promise(r => setTimeout(r, 4000)); continue; }
    const j = await res.json().catch(() => null);
    if (!j) throw new Error('HTTP ' + res.status);
    if (j.errors) { const m = j.errors.map(e => e.message).join('; '); if (!j.data) throw new Error(m); console.log('  partial answer:', m.slice(0, 300)); }
    if (!j.data) throw new Error(j.error || 'empty answer, HTTP ' + res.status);
    if (j.data.rateLimitData) points = j.data.rateLimitData;
    return j.data;
  }
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}
// Én fejl må ikke vælte resten – men er der ikke flere point, stopper vi
async function attempt(what, fn) {
  try { return await fn(); } catch (e) { if (e instanceof OutOfPoints) throw e; console.log('  skipped', what + ':', e.message); return null; }
}
const q = s => JSON.stringify(String(s)); // sikker streng i en GraphQL-forespørgsel
const chunk = (xs, n) => { const out = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const data = x => (x && x.data) || x || {};
const detailList = pd => {
  const g = (pd && pd.data && pd.data.playerDetails) || (pd && pd.playerDetails) || {};
  return ['tanks', 'healers', 'dps'].flatMap(role => (Array.isArray(g[role]) ? g[role] : []).map(p => ({ ...p, role })));
};
const specOf = d => (d.specs && d.specs[0] && (d.specs[0].spec || d.specs[0])) || (d.icon || '').split('-')[1] || '';
const statsOf = d => {
  const s = (d && d.combatantInfo && d.combatantInfo.stats) || {};
  const v = k => (s[k] && s[k].max) || 0;
  return { crit: v('Crit'), haste: v('Haste'), agi: v('Agility'), str: v('Strength'), int: v('Intellect'), spi: v('Spirit'), sta: v('Stamina') };
};
const rankNum = r => (r == null ? null : parseInt(String(r).replace(/[^\d]/g, ''), 10) || null);
const mainType = role => (role === 'healers' ? 'Healing' : 'DamageDone');

// Tabeller for flere spillere i ét kald (aliaser). Hver spiller: { key, code, fight, id, role, tank }
async function playerTables(list, withEvents) {
  const parts = list.map((p, i) => {
    const f = `fightIDs:[${p.fight.id}], startTime:${p.fight.startTime}, endTime:${p.fight.endTime}`;
    return `r${i}: report(code:${q(p.code)}) {
      main: table(dataType:${mainType(p.role)}, ${f}, sourceID:${p.id})
      casts: table(dataType:Casts, ${f}, sourceID:${p.id})
      buffs: table(dataType:Buffs, ${f}, targetID:${p.id})
      ${p.tank ? `taken: table(dataType:DamageTaken, ${f}, sourceID:${p.id})` : ''}
      ${p.all ? '' : `all: table(dataType:${mainType(p.role)}, ${f})`}
      ${p.role === 'healers' ? '' : `tgt: table(dataType:DamageDone, ${f}, sourceID:${p.id}, viewBy:Target)`}
      ${withEvents ? `events(dataType:Casts, ${f}, sourceID:${p.id}, limit:4000) { data }` : ''} }`;
  });
  const cost = list.reduce((a, p) => a + 3 + (p.role === 'healers' ? 0 : 1) + (p.tank ? 1 : 0) + (p.all ? 0 : 1) + (withEvents ? 1 : 0), 1);
  const d = await gql(`{ reportData { ${parts.join('\n')} } }`, {}, cost);
  return list.map((p, i) => {
    const r = d.reportData['r' + i];
    if (!r) return null;
    const allEntries = data(p.all || r.all).entries || [];
    return {
      main: data(r.main), casts: data(r.casts), buffs: data(r.buffs), taken: r.taken ? data(r.taken) : null, tgt: r.tgt ? data(r.tgt) : null,
      allEntry: allEntries.find(e => e.id === p.id) || allEntries.find(e => e.name === p.name) || {},
      events: r.events ? (r.events.data || []).filter(e => e.sourceID === p.id) : null,
    };
  });
}

// ---------- 1. Find logs ----------
// Topforms spillere: alle fra guildens egne raids (ikke de fremmede i pugs)
const knownNames = () => new Set([...ROSTER, ...index.reports.filter(r => !r.pug).flatMap(r => Object.keys(r.chars || {}))]);
// Spillerne fra Players-fanen på roster-siden: site/players.json (og rosterets offentlige Firebase-liste, hvis reglerne tillader det).
// Korte navne ("Abe") parres med den rigtige character ("Abe Mad") fra guildens logs. Navne uden match slås kun op direkte,
// hvis de ligner et WoW Forever-navn (to ord), ellers venter de til spilleren dukker op i en guild-log.
const ROSTER_URL = 'https://pejsen-63f0d-default-rtdb.europe-west1.firebasedatabase.app/public/players.json';
let ROSTER = new Set();
async function loadRoster() {
  let entries = [];
  try { entries = JSON.parse(fs.readFileSync('site/players.json', 'utf8')).players || []; } catch (e) { console.log('Could not read site/players.json:', e.message); }
  try {
    const res = await fetch(ROSTER_URL, { signal: AbortSignal.timeout(15e3) });
    if (res.ok) { const j = await res.json(); for (const n of (j && j.names) || []) if (!entries.some(e => looseName(e.name) === looseName(n))) entries.push({ name: n }); }
  } catch { /* valgfri */ }
  const chars = new Map();
  for (const r of index.reports.filter(r => !r.pug)) for (const [name, c] of Object.entries(r.chars || {})) {
    const x = chars.get(name) || chars.set(name, { name, cls: c.cls, kills: 0 }).get(name);
    x.kills += Object.keys(c.k || {}).length;
  }
  const m = matchRoster(entries, [...chars.values()]);
  const direct = entries.filter(e => !m.has(e.name) && /^\p{L}+( \p{L}+)+$/u.test(String(e.name).trim())).map(e => String(e.name).trim());
  ROSTER = new Set([...m.values(), ...direct]);
  const waiting = entries.filter(e => !m.has(e.name) && !direct.includes(String(e.name).trim())).map(e => e.name);
  console.log(`Players list: ${entries.length} players, ${m.size} matched to characters in the logs, ${direct.length} looked up by name` + (waiting.length ? `, waiting to be seen in a guild log: ${waiting.join(', ')}` : ''));
}
async function findLogs() {
  const found = new Map(index.reports.map(r => [r.code, r.host]));
  const add = (text, host) => {
    for (const m of String(text).matchAll(/((?:[a-z]+\.)?warcraftlogs\.com)\/reports\/([A-Za-z0-9]{14,20})/gi)) {
      const h = m[1].toLowerCase();
      found.set(m[2], h === 'warcraftlogs.com' ? 'www.' + h : h);
      LINKED.add(m[2]);
    }
  };
  try { add(fs.readFileSync('logs.txt', 'utf8')); } catch { /* valgfri fil */ }
  for (const t of TEAMS_CFG) for (const code of t.reports || []) { LINKED.add(code); if (!found.has(code)) found.set(code, "forever.warcraftlogs.com"); }
  if (LOGS_URL) {
    try {
      const res = await fetch(LOGS_URL.trim(), { signal: AbortSignal.timeout(20e3) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const links = (await res.json()).links || [];
      for (const l of links) add(l.url);
      DISCORD = new Set(links.map(l => (String(l.url).match(/reports\/([A-Za-z0-9]+)/) || [])[1]));
    } catch (e) { console.log('Could not read #logs:', e.message); }
  }
  return found;
}
// Andre logs fra de samme uploadere (og guilden, hvis loggen er lagt under en guild)
// Guildens egen side (forever.warcraftlogs.com/guild/eu/pvp/topform) er hovedkilden: alle logs der lægges under guilden tages med.
const GUILD = { name: 'Topform', server: 'pvp', region: 'eu', id: 835610 }; // id: guildens nummer hos Warcraft Logs (opslag via spillere finder den ikke)
index.guildId = index.guildId || GUILD.id;
// Raid-hold og deres raid leaders (site/teams.json – udgives også, så siden kan navngive holdene)
const TEAMS_CFG = (() => { try { return JSON.parse(fs.readFileSync('site/teams.json', 'utf8')).teams || []; } catch { return []; } })();
const nameKey = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ\s'’-]/g, '');
// Hver raiders egne seneste logs (også pugs og raids uden for guilden), nogle få spillere pr. kørsel på skift.
const SCAN_N = 12, SCAN_MS = 4 * 3600e3;
const slug = s => String(s || '').toLowerCase().replace(/['’]/g, '').trim().replace(/\s+/g, '-');
const serverOf = name => {
  for (const r of index.reports) { const c = r.chars && r.chars[name]; if (c && c.srv) return c.srv; }
  // Ukendt server (fx en spiller fra Players-fanen, der ikke har været i en log endnu): den server de fleste andre er på
  const count = {}; for (const r of index.reports) for (const c of Object.values(r.chars || {})) if (c.srv) count[c.srv] = (count[c.srv] || 0) + 1;
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null;
};
async function discover(found) {
  const since = Date.now() - DISCOVER_DAYS * 864e5;
  index.scan = index.scan || {};
  index.pugs = index.pugs || [];
  // Hvilket spil er WoW Forever? Det samme som de logs, der ligger på forever.warcraftlogs.com
  const forever = (index.reports.find(r => /forever/.test(r.host) && r.exp) || {}).exp || null;
  const known = knownNames();
  // Spillere at slå op: raid leaders altid, ellers dem der er længst tid siden
  const leaders = [...new Set(TEAMS_CFG.flatMap(t => t.leaders || []).map(l => [...known].find(n => nameKey(n) === nameKey(l)) || String(l).replace(/\s+/g, '')))];
  const due = [...known].filter(n => !leaders.includes(n) && Date.now() - (index.scan[n] || 0) > SCAN_MS).sort((a, b) => (index.scan[a] || 0) - (index.scan[b] || 0));
  const chars = [...leaders.filter(n => !(index.scan[n] > Date.now())), ...due].slice(0, SCAN_N + leaders.length);
  const owners = [...new Set(index.reports.map(r => r.owner).filter(Boolean))];
  const parts = owners.map((id, i) => `u${i}: reports(userID:${id}, startTime:${since}, limit:50) { data { code startTime endTime } }`);
  if (index.guildId) parts.push(`g: reports(guildID:${index.guildId}, startTime:${since}, limit:100) { data { code startTime endTime } }`);
  const cparts = chars.map((n, i) => `c${i}: character(name:${q(n)}, serverSlug:${q(slug(serverOf(n)) || GUILD.server)}, serverRegion:${q(GUILD.region)}) { guilds { id name } recentReports(limit:10) { data { code startTime endTime } } }`);
  if (!parts.length && !cparts.length) return;
  const d = await gql(`{ ${parts.length ? `reportData { ${parts.join('\n')} }` : ''} ${cparts.length ? `characterData { ${cparts.join('\n')} }` : ''} }`, {}, parts.length * 2 + cparts.length * 3);
  const rd = d.reportData || {}, cd = d.characterData || {};
  chars.forEach((n, i) => { index.scan[n] = Date.now() + (cd['c' + i] ? 0 : RETRY_MS - SCAN_MS); }); // ukendte navne: først igen om et døgn
  // Guilden findes gennem en spiller, der er medlem (opslaget på navn virkede ikke)
  if (!index.guildId) for (const c of Object.values(cd)) { const g = c && (c.guilds || []).find(g => nameKey(g.name) === nameKey(GUILD.name)); if (g) { index.guildId = g.id; console.log(`Guild ${g.name}: ${g.id}`); break; } }
  const guildCodes = new Set(((rd.g && rd.g.data) || []).map(r => r.code));
  for (const code of guildCodes) if (!index.rejected.includes(code)) found.set(code, 'forever.warcraftlogs.com'); // guildens egne logs: altid med
  if (rd.g) console.log(`Guild logs (last ${DISCOVER_DAYS} days): ${guildCodes.size}`);
  const notFound = chars.filter((n, i) => !cd['c' + i]);
  console.log(`Checked ${chars.length} raiders' own logs` + (notFound.length ? ` (not found on Warcraft Logs: ${notFound.join(', ')})` : ''));
  const lists = [...Object.entries(rd).filter(([k]) => k !== 'g').map(([, v]) => v), ...Object.values(cd).map(c => c && c.recentReports)];
  const cands = lists.flatMap(x => (x && x.data) || []).filter(r => r.startTime >= since - 864e5 && !found.has(r.code) && !index.rejected.includes(r.code) && !index.reports.some(x => x.code === r.code));
  for (const group of chunk([...new Map(cands.map(c => [c.code, c])).values()], 10)) {
    const r = await gql(`{ reportData { ${group.map((c, i) => `c${i}: report(code:${q(c.code)}) { zone { expansion { id } } masterData { actors(type:"Player") { name } } fights { encounterID kill size } }`).join('\n')} } }`, {}, group.length * 2);
    group.forEach((c, i) => {
      const rep = r.reportData['c' + i];
      const names = rep ? rep.masterData.actors.map(a => a.name) : [];
      const overlap = names.filter(n => known.has(n)).length;
      const kills = rep ? rep.fights.filter(f => isRaidBoss(f) && f.kill).length : 0;
      // Kun WoW Forever: samme spil (expansion) som Topforms egne Forever-logs
      const exp = rep && rep.zone && rep.zone.expansion ? rep.zone.expansion.id : null;
      if (forever && exp && exp !== forever) { index.rejected.push(c.code); return; }
      if (kills && overlap >= Math.min(MIN_KNOWN, Math.ceil(names.length * 0.5))) { found.set(c.code, 'www.warcraftlogs.com'); console.log(`  found ${c.code}: ${overlap} Topform raiders, ${kills} kills`); }
      else if (Date.now() - c.endTime > 864e5) index.rejected.push(c.code); // færdige pugs, dungeons og logs uden Topform: aldrig igen
    });
  }
}

// ---------- 2. Rapport: bosser, spillere, parses ----------
const killsOf = code => { const r = index.reports.find(x => x.code === code); return r ? r.kills.length : 0; };
async function updateReport(host, code) {
  const old = index.reports.find(r => r.code === code);
  const age = old ? Date.now() - old.start : 0;
  if (old && age > PARSE_MS && old.owner !== undefined) return;
  let rep = old;
  if (!old || age < LIVE_MS || old.owner === undefined || old.exp === undefined) {
    const r = (await gql(`query($c:String) { reportData { report(code:$c) { title startTime endTime zone { id name expansion { id } } owner { id } guild { id }
      ${old ? '' : 'masterData { actors(type:"Player") { id name } }'} fights { id encounterID name kill startTime endTime size difficulty friendlyPlayers } } } }`, { c: code }, 3)).reportData.report;
    if (!r) { console.log('  not found or private:', code); index.rejected.push(code); return; }
    const boss = r.fights.filter(isRaidBoss), over = Date.now() - r.endTime > 864e5;
    // Kun raids: en log uden 10-, 20- eller 40-mands bosser springes over (er den ny, kan raidet stadig nå at komme)
    if (!boss.length) { if (over && !index.rejected.includes(code)) index.rejected.push(code); if (old) index.reports.splice(index.reports.indexOf(old), 1); return; }
    // Kun guild-runs: en log vi selv har fundet, tæller kun, hvis mindst halvdelen er fra Topform. Et link i #logs tæller altid
    if (!old && !LINKED.has(code)) {
      const names = new Map(((r.masterData && r.masterData.actors) || []).map(a => [a.id, a.name])), known = knownNames();
      const who = [...new Set(boss.flatMap(f => f.friendlyPlayers || []))].map(id => names.get(id)).filter(Boolean), n = who.filter(x => known.has(x)).length;
      if (who.length && known.size && n < who.length * GUILD_SHARE) { console.log(`  not a guild run: ${code} (${n} of ${who.length} from Topform)`); if (over) index.rejected.push(code); return; }
    }
    rep = {
      code, host, title: r.title, zone: r.zone && r.zone.name, exp: r.zone && r.zone.expansion ? r.zone.expansion.id : null, start: r.startTime, owner: r.owner ? r.owner.id : null, guild: r.guild ? r.guild.id : null,
      kills: boss.filter(f => f.kill).map(f => ({ id: f.id, enc: f.encounterID, name: f.name, size: f.size, diff: f.difficulty, startTime: f.startTime, endTime: f.endTime })),
      wipes: boss.filter(f => !f.kill).length,
      seen: boss.filter(f => f.kill).length, // alle kills i loggen, også dem en anden logger allerede har
      all: boss.filter(f => f.kill).map(f => [f.encounterID, r.startTime + f.endTime]),
      chars: old ? old.chars : {},
      pug: old && old.pug !== undefined ? old.pug : (index.pugs || []).includes(code) && !TEAMS_CFG.some(t => (t.reports || []).includes(code)),
    };
    if (!rep.pug) delete rep.pug;
    // Samme kill logget af to personer tælles én gang: loggen der allerede har det, beholder det (også når en ekstra log af raidet først kommer til senere)
    const had = k => !!old && old.kills.some(x => x.id === k.id);
    rep.kills = rep.kills.filter(k => !index.reports.some(o => o.code !== code && (o.start <= rep.start || !had(k)) && o.kills.some(x => x.enc === k.enc && Math.abs(o.start + x.endTime - rep.start - k.endTime) < 30e3)));
    if (old) index.reports[index.reports.indexOf(old)] = rep; else index.reports.push(rep);
    index.reports.sort((a, b) => b.start - a.start);
  }
  if (old && old.rkAt && age > LIVE_MS && Date.now() - old.rkAt < RANK_MS) { rep.rkAt = old.rkAt; return; }
  const ids = rep.kills.map(f => f.id);
  if (!ids.length) return;
  const rk = (await gql(`query($c:String,$f:[Int]) { reportData { report(code:$c) { dps: rankings(fightIDs:$f, playerMetric:dps) hps: rankings(fightIDs:$f, playerMetric:hps) } } }`, { c: code, f: ids }, 6)).reportData.report;
  const guild = rep.pug ? knownNames() : null; // i pugs: kun Topforms spillere
  const put = (raw, roles) => {
    for (const fight of (raw && raw.data) || []) {
      const k = rep.kills.find(x => x.id === fight.fightID);
      if (k && fight.speed) k.speed = { rank: rankNum(fight.speed.rank), pct: fight.speed.rankPercent, of: fight.speed.totalParses };
      for (const role of roles) for (const c of (fight.roles && fight.roles[role] && fight.roles[role].characters) || []) {
        if (guild && !guild.has(c.name)) continue;
        const ch = rep.chars[c.name] = rep.chars[c.name] || { cls: c.class, k: {} };
        if (c.server && c.server.name) ch.srv = c.server.name;
        ch.k[fight.fightID] = { ...ch.k[fight.fightID], p: c.rankPercent, a: Math.round(c.amount || 0), role, spec: c.spec, r: rankNum(c.rank), n: c.totalParses, il: c.bracketData };
      }
    }
  };
  if (rk) { put(rk.dps, ['dps', 'tanks']); put(rk.hps, ['healers']); rep.rkAt = Date.now(); }
}

// ---------- Raid-overblik: hele raidet på ét kill (bruges til at sammenligne strats med de hurtigste guilds) ----------
const MELEE = (cls, spec) => /Warrior|Rogue|DeathKnight/.test(cls) || (cls === 'Paladin' && /Retri/.test(spec)) || (cls === 'Shaman' && /Enhance/.test(spec)) || (cls === 'Druid' && /Feral|Guardian|Bear|Cat/.test(spec));
const raidRole = d => (d.role === 'tanks' ? 'tank' : d.role === 'healers' ? 'healer' : MELEE(d.type, specOf(d)) ? 'melee' : 'ranged');
async function raidSummary(code, fight, sh) {
  const f = `fightIDs:[${fight.id}], startTime:${fight.startTime}, endTime:${fight.endTime}`;
  const need = [
    !sh.pd && `pd: playerDetails(${f})`, !sh.dall && `dall: table(dataType:DamageDone, ${f})`, !sh.hall && `hall: table(dataType:Healing, ${f})`,
    !sh.deaths && `deaths: table(dataType:Deaths, ${f})`, `taken: table(dataType:DamageTaken, ${f})`, `tgt: table(dataType:DamageDone, ${f}, viewBy:Target)`,
  ].filter(Boolean);
  const more = (await gql(`query($c:String) { reportData { report(code:$c) { ${need.join('\n')} } } }`, { c: code }, need.length + 2)).reportData.report;
  sh = { ...sh, ...more };
  const dur = Math.max(1, (fight.endTime - fight.startTime) / 1000);
  const det = new Map(detailList(sh.pd).map(d => [d.id, d]));
  const dmg = new Map((data(sh.dall).entries || []).map(e => [e.id, e])), heal = new Map((data(sh.hall).entries || []).map(e => [e.id, e]));
  const players = [...det.values()].map(d => {
    const e = dmg.get(d.id) || {}, h = heal.get(d.id) || {};
    return { n: d.name, cls: d.type, spec: specOf(d), role: raidRole(d), dps: Math.round((e.total || 0) / dur), hps: Math.round((h.total || 0) / dur), il: e.itemLevel || h.itemLevel || null };
  });
  // Skade pr. fjende, delt på melee / ranged / tanks (én tabel pr. gruppe, filtreret på spillernes ID)
  const groupIds = r => [...det.values()].filter(d => raidRole(d) === r).map(d => d.id);
  const roles = ['melee', 'ranged', 'tank'].filter(r => groupIds(r).length);
  const split = roles.length ? await attempt('damage per enemy by role', () => gql(`query($c:String) { reportData { report(code:$c) {
      ${roles.map(r => `${r}: table(dataType:DamageDone, ${f}, viewBy:Target, filterExpression:${q(`source.id in (${groupIds(r).join(',')})`)})`).join('\n')} } } }`, { c: code }, roles.length + 1)) : null;
  const byName = t => { const m = new Map(); for (const e of data(t).entries || []) m.set(e.name, (m.get(e.name) || 0) + (e.total || 0)); return m; };
  const all = byName(sh.tgt), parts = Object.fromEntries(roles.map(r => [r, split ? byName(split.reportData.report[r]) : new Map()]));
  const totalDmg = [...all.values()].reduce((a, b) => a + b, 0) || 1;
  const targets = [...all].sort((a, b) => b[1] - a[1]).filter(([, v]) => v / totalDmg >= 0.005).slice(0, 14)
    .map(([name, total]) => ({ name, total: Math.round(total), ...Object.fromEntries(roles.map(r => [r, Math.round(parts[r].get(name) || 0)])) }));
  const deaths = (data(sh.deaths).entries || []).map(e => ({ n: e.name, t: Math.round(((e.timestamp || 0) - fight.startTime) / 1000), by: e.killingBlow && e.killingBlow.name }));
  const taken = (data(sh.taken).entries || []).reduce((a, e) => a + (e.total || 0), 0);
  return { dur, players, targets, split: !!split, deaths, takenPerSec: Math.round(taken / dur) };
}

// ---------- Mekanikker pr. kill: dispels, interrupts, hvem blev ramt af hvad ----------
async function updateMech(fights) {
  const get = async (file, what, code, id, extra = {}) => {
    const cur = read(file, null);
    if (cur && (cur.v === 1 || (cur.tries || 0) >= 3)) return;
    const got = await attempt(what, () => mechFight(gql, code, id));
    write(file, got ? { ...got, ...extra } : { tries: ((cur && cur.tries) || 0) + 1 }); // privat log eller fejl: højst 3 forsøg
    if (got) console.log(`  ${what}`);
  };
  const ours = fights.filter(([rep]) => !rep.pug); // nyeste raid først, som resten
  for (const [rep, fight] of ours) await get(`mech/${rep.code}-${fight.id}.json`, 'mechanics on ' + fight.name, rep.code, fight.id);
  for (const fight of new Map(ours.map(([, f]) => [raidKey(f), f])).values()) {
    const known = fight.size === REFERENCE.size && REFERENCE.fights[fight.enc];
    const top = known ? { guild: REFERENCE.guild, code: REFERENCE.code, fightID: known } : (read(`raids/${raidKey(fight)}.json`, { kills: [] }).kills || [])[0];
    if (top) await get(`mech/ref-${raidKey(fight)}.json`, `mechanics of ${top.guild} on ${fight.name}`, top.code, top.fightID, { guild: top.guild, code: top.code, fight: top.fightID });
  }
}

// ---------- Sunder Armor pr. kill: opbygning, 5 stacks og hvem der kastede ----------
// Målestokken er op til tre andre kills af samme boss: Unmuted (hvis de har den) og de hurtigste guilds. Den hentes kun én gang.
async function updateSunder(fights) {
  const ours = fights.filter(([rep]) => !rep.pug); // nyeste raid først, som resten
  for (const [rep, fight] of ours) {
    const file = `sunder/${rep.code}-${fight.id}.json`, cur = read(file, null);
    if (cur && (cur.v === 1 || (cur.tries || 0) >= 3)) continue;
    const got = await attempt('sunder on ' + fight.name, () => sunderFight(gql, rep.code, fight.id));
    write(file, got || { tries: ((cur && cur.tries) || 0) + 1 });
  }
  for (const fight of new Map(ours.map(([, f]) => [raidKey(f), f])).values()) {
    const file = `sunder/ref-${raidKey(fight)}.json`, ref = read(file, null) || { v: 1, kills: [], bad: [] };
    const known = fight.size === REFERENCE.size && REFERENCE.fights[fight.enc], tops = read(`raids/${raidKey(fight)}.json`, { kills: [] }).kills || [];
    const want = [...(known ? [{ guild: REFERENCE.guild, code: REFERENCE.code, fightID: known }] : []), ...tops];
    for (const t of want) {
      const key = `${t.code}/${t.fightID}`;
      if (ref.kills.length >= 3) break;
      if (ref.bad.includes(key) || ref.kills.some(k => k.guild === t.guild)) continue;
      const got = await attempt(`sunder of ${t.guild} on ${fight.name}`, () => sunderFight(gql, t.code, t.fightID));
      if (got && !got.partial) ref.kills.push({ guild: t.guild, code: t.code, fight: t.fightID, dur: got.dur, b: got.b }); else ref.bad.push(key);
      write(file, ref);
    }
  }
}

// De hurtigste kills i verden på samme boss (samme størrelse og sværhedsgrad), én pr. guild
const RAIDS_N = 5, RAIDS_MS = 7 * 864e5;
const raidKey = f => `${f.enc}-${f.size || 0}-${f.diff || 0}`;
async function updateRaidTops(fight) {
  const file = `raids/${raidKey(fight)}.json`;
  const cur = read(file, null);
  if (cur && cur.done && Date.now() - cur.at < RAIDS_MS) return;
  const d = await gql(`query($id:Int,$size:Int,$diff:Int) { worldData { encounter(id:$id) { fightRankings(metric:speed, size:$size, difficulty:$diff, page:1) } } }`,
    { id: fight.enc, size: fight.size || null, diff: fight.diff || null }, 3);
  const fr = d.worldData.encounter && d.worldData.encounter.fightRankings;
  if (fr && fr.error) throw new Error(fr.error);
  const seen = new Set(), picks = [];
  ((fr && fr.rankings) || []).forEach((r, i) => {
    const g = (r.guild && r.guild.name) || r.name || '?';
    if (!r.report || !r.report.code || seen.has(g) || picks.length >= RAIDS_N || /^topform$/i.test(g)) return;
    seen.add(g); picks.push({ rank: i + 1, guild: g, server: r.server && r.server.name, duration: r.duration, code: r.report.code, fightID: r.report.fightID });
  });
  const old = new Map(((cur && cur.kills) || []).map(k => [`${k.code}/${k.fightID}`, k]));
  const kills = [];
  try {
    for (const p of picks) {
      const known = old.get(`${p.code}/${p.fightID}`);
      if (known) { kills.push({ ...known, rank: p.rank }); continue; }
      const got = await attempt(`raid of ${p.guild}`, async () => {
        const r = (await gql(`query($c:String) { reportData { report(code:$c) { fights(fightIDs:[${p.fightID}]) { id startTime endTime size } } } }`, { c: p.code }, 2)).reportData.report;
        const fight2 = r && r.fights && r.fights[0];
        return fight2 ? raidSummary(p.code, fight2, {}) : null;
      });
      if (got) kills.push({ ...p, s: got });
    }
  } finally {
    write(file, { v: 1, at: Date.now(), done: kills.length >= picks.length, name: fight.name, kills });
  }
  console.log(`  fastest guilds on ${fight.name}: ${kills.length}`);
}

// ---------- 3. Hver spiller i hvert kill ----------
async function updateFight(rep, fight) {
  const file = `fights/${rep.code}-${fight.id}.json`;
  const cur = read(file, { players: {} });
  if (cur.done && cur.v === 2 && (cur.raid || rep.pug)) {
    // Ældre filer mangler talentpoint: hent dem én gang (playerDetails, ca. 1 point)
    if (!cur.talTry && Object.values(cur.players).some(p => !p.s.tal)) {
      cur.talTry = 1;
      await attempt(`talents on ${fight.name}`, async () => {
        const pd = (await gql(`query($c:String) { reportData { report(code:$c) { pd: playerDetails(fightIDs:[${fight.id}], startTime:${fight.startTime}, endTime:${fight.endTime}, includeCombatantInfo:true) } } }`, { c: rep.code }, 2)).reportData.report.pd;
        for (const d of detailList(pd)) { const p = cur.players[d.name]; const t = talentSplit(d.combatantInfo && d.combatantInfo.talents); if (p && t) p.s.tal = t; }
      });
      write(file, cur);
    }
    return cur;
  }
  if (cur.v !== 2) { cur.players = {}; cur.v = 2; delete cur.done; }
  const f = `fightIDs:[${fight.id}], startTime:${fight.startTime}, endTime:${fight.endTime}`;
  const sh = (await gql(`query($c:String) { reportData { report(code:$c) {
      pd: playerDetails(${f}, includeCombatantInfo:true)
      dall: table(dataType:DamageDone, ${f}) hall: table(dataType:Healing, ${f}) deaths: table(dataType:Deaths, ${f}) } } }`, { c: rep.code }, 7)).reportData.report;
  if (!cur.raid && !rep.pug) { cur.raid = await attempt('raid overview', () => raidSummary(rep.code, fight, sh)); write(file, cur); }
  if (cur.done) return cur;
  // I pugs analyseres kun Topforms spillere
  const relevant = detailList(sh.pd).filter(d => !rep.pug || rep.chars[d.name]);
  const list = relevant.filter(d => !cur.players[d.name]);
  const deaths = data(sh.deaths).entries || [];
  try {
    for (const group of chunk(list, 4)) {
      const got = await attempt(`players on ${fight.name}`, () => playerTables(group.map(d => ({
        code: rep.code, fight, id: d.id, name: d.name, role: d.role, tank: d.role === 'tanks' || (d.type === 'Druid' && specOf(d) === 'Feral'), // en Feral kan være bear-tank
        all: d.role === 'healers' ? sh.hall : sh.dall,
      })), true));
      if (!got) continue;
      group.forEach((d, i) => {
        if (!got[i]) return;
        const s = summarize({ ...got[i], deaths: deaths.filter(e => e.id === d.id || e.name === d.name).length }, fight);
        s.stats = statsOf(d);
        if (!s.tal) s.tal = talentSplit(d.combatantInfo && d.combatantInfo.talents);
        s.pots = d.potionUse || 0; s.hs = d.healthstoneUse || 0;
        const sp = fixSpec({ cls: d.type, spec: specOf(d), role: d.role, s }); // bear-tank der står som Feral
        cur.players[d.name] = { id: d.id, cls: d.type, spec: sp.spec, role: sp.role, icon: d.icon, s };
        const ch = rep.chars[d.name] = rep.chars[d.name] || { cls: d.type, k: {} };
        ch.k[fight.id] = ch.k[fight.id] || { p: null, a: Math.round(s.perSec), role: sp.role, spec: sp.spec };
      });
    }
    const all = relevant.length;
    cur.tries = (cur.tries || 0) + 1;
    cur.done = all > 0 && (Object.keys(cur.players).length >= all || cur.tries > 3);
  } finally { write(file, cur); }
  status.fights++;
  console.log(`  ${rep.code} ${fight.name}: ${Object.keys(cur.players).length} players`);
  return cur;
}

// Skade pr. fjende (adds) og hvordan bossens slag landede på tanks, for spillere der blev hentet før 22/12-2026. 1-2 point pr. spiller.
// list: [{ code, fight, id, tank, s }] – s (opsummeringen) udfyldes direkte
async function addExtras(list) {
  let n = 0;
  for (const group of chunk(list, 12)) await attempt('damage per enemy', async () => {
    const d = await gql(`{ reportData { ${group.map((p, i) => { const f = `fightIDs:[${p.fight.id}], startTime:${p.fight.startTime}, endTime:${p.fight.endTime}, sourceID:${p.id}`;
      return `r${i}: report(code:${q(p.code)}) { tgt: table(dataType:DamageDone, ${f}, viewBy:Target) ${p.tank ? `taken: table(dataType:DamageTaken, ${f})` : ''} }`; }).join('\n')} } }`, {}, group.reduce((a, p) => a + (p.tank ? 2 : 1), 1));
    group.forEach((p, i) => { const r = d.reportData['r' + i]; if (!r) return; p.s.tgt = targetsOf(data(r.tgt)); if (r.taken) p.s.swings = swingsOf(data(r.taken)) || undefined; n++; });
  });
  return n;
}
const EXTRA_MS = 8 * 864e5; // kun de seneste raids: resten er sjældent noget, folk kigger på igen
async function backfillExtras(rep, fight) {
  if (Date.now() - rep.start > EXTRA_MS) return;
  const file = `fights/${rep.code}-${fight.id}.json`, cur = read(file, null);
  if (!cur || !cur.done || cur.extra === 2 || (cur.extra && Object.values(cur.players).some(p => p.s.tgt))) return;
  const list = Object.values(cur.players).filter(p => p.role !== 'healers' && !p.s.tgt);
  const n = await addExtras(list.map(p => ({ code: rep.code, fight, id: p.id, tank: p.role === 'tanks', s: p.s })));
  // Kom der ingenting (fejl hos WCL, eller loggen er gjort privat), prøves der igen, højst 3 gange
  cur.extraTry = (cur.extraTry || 0) + 1;
  if (n || !list.length || cur.extraTry >= 3) cur.extra = 2;
  write(file, cur);
  if (n) console.log(`  damage per enemy on ${fight.name}: ${n} players`);
}

// ---------- 4 + 5. Andre spillere at sammenligne med ----------
const topKey = (f, p) => `${f.enc}-${f.size || 0}-${f.diff || 0}-${p.cls}-${p.spec}-${p.role === 'healers' ? 'hps' : 'dps'}`.replace(/[^\w-]/g, '');
const rankingsPage = async (fight, p, page) => {
  const d = await gql(`query($id:Int,$c:String,$s:String,$m:CharacterRankingMetricType,$size:Int,$diff:Int,$p:Int) { worldData { encounter(id:$id) {
      characterRankings(className:$c, specName:$s, metric:$m, size:$size, difficulty:$diff, page:$p) } } }`,
    { id: fight.enc, c: p.cls, s: p.spec, m: p.role === 'healers' ? 'hps' : 'dps', size: fight.size || null, diff: fight.diff || null, p: page }, 3);
  const cr = d.worldData.encounter && d.worldData.encounter.characterRankings;
  if (cr && cr.error) throw new Error(cr.error);
  return ((cr && cr.rankings) || []).map((r, i) => ({ ...r, rank: (page - 1) * 100 + i + 1 }));
};
// Hent de valgte spilleres fights (2 trin: find deres ID i deres log, hent så tabellerne)
async function loadOthers(chosen, p, old) {
  const have = new Map((old || []).map(t => [`${t.code}/${t.fight.id}/${t.actor.name}`, t]));
  const out = [], todo = [];
  for (const rk of chosen) {
    const info = { name: rk.name, rank: rk.rank, server: rk.server && rk.server.name, guild: rk.guild && rk.guild.name, il: rk.bracketData, amount: Math.round(rk.amount || 0) };
    const known = have.get(`${rk.report.code}/${rk.report.fightID}/${rk.name}`);
    if (known) out.push({ ...known, rk: info }); else todo.push({ rk, info });
  }
  for (const group of chunk(todo, 6)) {
    const d = await gql(`{ reportData { ${group.map((x, i) => `r${i}: report(code:${q(x.rk.report.code)}) { fights(fightIDs:[${x.rk.report.fightID}]) { id startTime endTime } masterData { actors(type:"Player") { id name } } }`).join('\n')} } }`, {}, group.length * 2 + 1);
    const ready = group.map((x, i) => {
      const r = d.reportData['r' + i], f = r && r.fights && r.fights[0];
      const actor = f && r.masterData.actors.find(a => a.name === x.rk.name);
      return actor ? { ...x, code: x.rk.report.code, fight: f, id: actor.id, name: actor.name, role: p.role, tank: p.role === 'tanks' } : null;
    }).filter(Boolean);
    for (const pair of chunk(ready, 2)) {
      const got = await attempt('other players', () => playerTables(pair, true));
      if (!got) continue;
      pair.forEach((x, i) => {
        if (!got[i]) return;
        const s = summarize(got[i], x.fight);
        out.push({ ...s, rk: x.info, code: x.code, fight: { id: x.fight.id }, actor: { id: x.id, name: x.name } });
      });
    }
  }
  // Spillere fra før 22/12-2026 mangler skade pr. fjende (kampens start og slut skal bruges, så slå dem op samtidig)
  const lack = p.role === 'healers' ? [] : out.filter(t => !t.tgt && t.actor && t.fight);
  if (lack.length) await attempt('enemies for known players', async () => {
    const d = await gql(`{ reportData { ${lack.map((t, i) => `r${i}: report(code:${q(t.code)}) { fights(fightIDs:[${t.fight.id}]) { id startTime endTime } }`).join('\n')} } }`, {}, lack.length + 1);
    await addExtras(lack.map((t, i) => { const r = d.reportData['r' + i]; return r && r.fights && r.fights[0] ? { code: t.code, fight: r.fights[0], id: t.actor.id, tank: p.role === 'tanks', s: t } : null; }).filter(Boolean));
  });
  return out.sort((a, b) => a.rk.rank - b.rk.rank);
}
// ---------- 6. Dybe tal: healers, tanks, talenter og bossens liv (tools/deep.mjs) ----------
// Koster flere point end resten, så hver omgang har et loft: det nyeste først, resten i de næste timer.
let KIT = null;
const DEEP_MS = 9 * 864e5, DEEP_MAX = 210, PULL_MAX = 130, TANK_MAX = 45;
const spent = () => (points ? points.pointsSpentThisHour : 0);
async function updateDeep(fights) {
  if (!KIT) return;
  const from = spent(); let n = 0, left = 0;
  for (const [rep, fight, res] of [...fights].sort((a, b) => b[0].start + b[1].startTime - a[0].start - a[1].startTime)) {
    const file = `deep/${rep.code}-${fight.id}.json`, cur = read(file, null);
    if (rep.pug || Date.now() - rep.start > DEEP_MS || (cur && (cur.v >= 1 || cur.tries >= 3))) continue;
    if (spent() - from > DEEP_MAX) { left++; continue; }
    const players = Object.entries(res.players).map(([name, p]) => { const sp = fixSpec(p); return { name, id: p.id, role: sp.role }; });
    try { write(file, await deepFight(KIT, gql, rep.code, fight, players)); n++; }
    catch (e) { if (e instanceof OutOfPoints) throw e; console.log(`  deep ${fight.name}: ${e.message}`); write(file, { tries: ((cur && cur.tries) || 0) + 1, err: String(e.message).slice(0, 100) }); }
  }
  status.queue = { ...status.queue, deep: left };
  if (n || left) console.log(`Healer and tank analysis: ${n} kills, ${left} waiting, ${Math.round(spent() - from)} points`);
}
// Talenter, enchants og boss-liv for dem der sammenlignes med, og threat for de andre tanks
async function updatePulls(files) {
  if (!KIT) return;
  const from = spent(); let n = 0, tanks = 0, tankFrom = 0;
  for (const [file, fight, p] of files) {
    const cur = read(file, null); if (!cur || !cur.tops || !cur.tops.length) continue;
    const lack = cur.tops.filter(t => t.pull === undefined && t.actor && t.fight);
    if (lack.length && spent() - from - tankFrom < PULL_MAX) await attempt('talents ' + file, async () => {
      const d = await gql(`{ reportData { ${lack.map((t, i) => `r${i}: report(code:${q(t.code)}) { fights(fightIDs:[${t.fight.id}]) { id startTime endTime } }`).join('\n')} } }`, {}, lack.length + 1);
      const list = lack.map((t, i) => { const r = d.reportData['r' + i]; if (!r || !r.fights || !r.fights[0]) { t.pull = null; return null; } return { code: t.code, fight: r.fights[0], enc: fight.enc, id: t.actor.id, t }; }).filter(Boolean);
      n += await addPulls(KIT, gql, list); write(file, cur);
    });
    if (p.role !== 'tanks' || tankFrom > TANK_MAX) continue;
    for (const t of cur.tops.slice(0, 3)) {
      if (t.tank !== undefined || tankFrom > TANK_MAX) continue;
      const a = spent();
      try { t.tank = await deepTank(KIT, gql, t.code, t.fight.id, t.actor.name); tanks++; } catch (e) { if (e instanceof OutOfPoints) throw e; t.tank = null; console.log('  tank ' + t.actor.name + ': ' + e.message); }
      tankFrom += Math.max(0, spent() - a); write(file, cur);
    }
  }
  if (n || tanks) console.log(`Compared players: talents and boss health for ${n}, threat for ${tanks} tanks, ${Math.round(spent() - from)} points`);
}
async function updateWorld(fight, p, maxAge = WORLD_MS) {
  const file = `tops/${topKey(fight, p)}.json`;
  const cur = read(file, null);
  if (cur && cur.v === 2 && Date.now() - cur.at < (cur.done ? maxAge : RETRY_MS)) return;
  const ranked = (await rankingsPage(fight, p, 1)).filter(r => r.report && r.report.code).slice(0, WORLD_N);
  const tops = await loadOthers(ranked, p, cur && cur.v === 2 ? cur.tops : []);
  write(file, { v: 2, at: Date.now(), done: tops.length >= Math.min(WORLD_N, ranked.length) - 1, tops });
  status.world++;
  console.log(`  world top ${p.spec} ${p.cls} on ${fight.name}: ${tops.length}`);
}
// ---------- 7. Class-guides: verdens top for alle classes/specs på alle bosser (10-mands, 20-mands, Onyxia) ----------
// Kører til sidst, med de point der er tilbage. Bruger samme tops/-filer som "World top"-sammenligningen.
const GUIDE_MS = 7 * 24 * 3600e3; const GUIDE_OLD_MS = 21 * 864e5; // bosser I har dræbt de seneste 14 dage / resten
const HEAL_SPECS = /^(holy|discipline|restoration)$/i, TANK_SPECS = /^(protection|guardian)$/i;
async function loadGuideIndex() {
  const exp = (index.reports.find(r => /forever/.test(r.host || '') && r.exp != null) || index.reports.find(r => r.exp != null) || {}).exp;
  if (exp == null) return;
  if (index.zones && index.specs && Date.now() - (index.guideAt || 0) < GUIDE_MS) return;
  const d = await gql(`query($e:Int) { worldData { expansion(id:$e) { zones { id name frozen encounters { id name } difficulties { id name sizes } } } }
    gameData { classes { name slug specs { name slug } } } }`, { e: exp }, 3);
  const zones = ((d.worldData.expansion && d.worldData.expansion.zones) || []).filter(z => z.encounters && z.encounters.length);
  index.zones = zones.flatMap(z => (z.difficulties && z.difficulties.length ? z.difficulties : [{ id: 0, sizes: [0] }]).flatMap(df =>
    (df.sizes && df.sizes.length ? df.sizes : [0]).map(size => ({ id: z.id, name: z.name, size, diff: df.id, encounters: z.encounters.map(e => ({ id: e.id, name: e.name })) }))));
  index.specs = ((d.gameData && d.gameData.classes) || []).flatMap(c => (c.specs || []).map(s => ({
    cls: c.name.replace(/\s/g, ''), spec: s.name.replace(/\s/g, ''), role: HEAL_SPECS.test(s.name) ? 'healers' : TANK_SPECS.test(s.name) ? 'tanks' : 'dps' })));
  index.guideAt = Date.now();
  guideScope();
  console.log(`Guides: ${index.zones.length} raid sizes, ${index.specs.length} specs`);
}
// Guiderne dækker kun de raids Topform spiller: Hyjal Summit, Barrow Deeps og Onyxia's Lair.
// WCL har flere udgaver af samme raid (fx "Complete Raid" og en anden sæson) – vi tager den udgave jeres egne kills ligger i, ellers den laveste id.
const GUIDE_ZONES = /^(hyjal summit|barrow(ing)? deeps|onyxia('s lair)?)$/i;
const GUIDE_CLASSES = new Set(['Warrior', 'Paladin', 'Hunter', 'Rogue', 'Priest', 'Shaman', 'Mage', 'Warlock', 'Druid']);
function guideScope() {
  if (!index.zones) return;
  const ours = new Set(index.reports.flatMap(r => r.kills.map(k => k.enc)));
  const byName = new Map();
  for (const z of index.zones.filter(z => GUIDE_ZONES.test(z.name.trim()))) {
    const k = z.name.trim().toLowerCase(), cur = byName.get(k);
    const score = x => (x.encounters.some(e => ours.has(e.id)) ? 1e9 : 0) - x.id;
    if (!cur || score(z) > score(cur[0])) byName.set(k, [z]);
    else if (cur[0].id === z.id) cur.push(z);
  }
  index.zones = [...byName.values()].flat();
  if (index.specs) index.specs = index.specs.filter(s => GUIDE_CLASSES.has(s.cls));
}
async function updateGuides() {
  await attempt('guide list', loadGuideIndex);
  guideScope();
  if (!index.zones || !index.specs) return;
  // Bosser fra jeres seneste raids først, så resten. Tallet er datoen for jeres nyeste kill på bossen (0 = aldrig)
  const ours = new Map(); for (const r of index.reports) for (const k of r.kills) ours.set(k.enc, Math.max(ours.get(k.enc) || 0, r.start));
  const jobs = [];
  for (const z of index.zones) for (const e of z.encounters) for (const p of index.specs)
    jobs.push([{ enc: e.id, size: z.size, diff: z.diff, name: e.name }, p, ours.get(e.id) || 0]);
  const age = j => (read(`tops/${topKey(j[0], j[1])}.json`, null) || { at: 0 }).at;
  const maxOf = j => (Date.now() - j[2] < PARSE_MS ? GUIDE_MS : GUIDE_OLD_MS);
  const todo = jobs.filter(j => Date.now() - age(j) > maxOf(j)).sort((a, b) => (b[2] - a[2]) || (age(a) - age(b)));
  status.queue.guides = todo.length; status.queue.guidesTotal = jobs.length;
  console.log(`Guides waiting: ${todo.length} of ${jobs.length}`);
  for (const [fight, p, last] of todo) {
    try { await updateWorld(fight, p, maxOf([fight, p, last])); }
    catch (e) { if (e instanceof OutOfPoints) throw e; // ingen ranglister for den spec: husk det, så vi ikke spørger igen hver time
      write(`tops/${topKey(fight, p)}.json`, { v: 2, at: Date.now(), done: true, tops: [], none: String(e.message).slice(0, 80) }); }
    status.queue.guides--;
  }
}

// "Dit niveau": spillere lige over din placering, med item level og kill-tid tæt på dine
const band = k => Math.min(9, Math.floor((k.p || 0) / 10));
async function updatePeers(fight, p, k, me, maxAge = PEER_MS) {
  const file = `peers/${topKey(fight, p)}-b${band(k)}.json`;
  const cur = read(file, null);
  if (cur && cur.done && Date.now() - cur.at < maxAge) return;
  if (!k.r) return;
  const target = Math.max(1, Math.round(k.r * 0.75));
  // Ligger niveauet under det, Warcraft Logs viser (nr. 2000), bruges de nærmeste der kan ses. Samme liste for alle på bossen i den spec
  const edge = target > MAX_PAGE * 100;
  if (edge) for (let b = 0; b < 10; b++) {
    const x = read(`peers/${topKey(fight, p)}-b${b}.json`, null);
    if (x && x.edge && x.done && x.tops.length && Date.now() - x.at < maxAge) { write(file, { ...x, band: band(k), myRank: k.r }); status.peers++; return; }
  }
  const pages = edge ? [MAX_PAGE] : [...new Set([Math.floor((target - 1) / 100) + 1, Math.floor((k.r - 1) / 100) + 1])].filter(pg => pg <= MAX_PAGE);
  let ranked = [];
  for (const pg of pages) ranked.push(...await rankingsPage(fight, p, pg));
  ranked = ranked.filter(r => r.report && r.report.code && r.rank < k.r && (edge || r.rank >= k.r * 0.5));
  const il = k.il || (me && me.gear && me.gear.ilvl) || 0, dur = me ? me.dur * 1000 : 0;
  ranked.sort((a, b) => score(a) - score(b));
  function score(r) { return (il && r.bracketData ? Math.abs(r.bracketData - il) * 3 : 0) + (dur && r.duration ? Math.abs(r.duration - dur) / dur * 10 : 0) + Math.abs(r.rank - target) / Math.max(1, k.r) * 10; }
  const tops = await loadOthers(ranked.slice(0, PEER_N), p, cur ? cur.tops : []);
  write(file, { v: 2, at: Date.now(), done: true, band: band(k), myRank: k.r, ...(edge ? { edge: true } : {}), tops });
  status.peers++;
  console.log(`  peers ${p.spec} ${p.cls} on ${fight.name} (rank ~${k.r}): ${tops.length}`);
}

// ---------- Discord: guildens raids slås op i #logs, når den første boss er død ----------
// Kræver DISCORD_WEBHOOK (en webhook til #logs). Én besked pr. raid: ingen dungeons, pugs eller ekstra logs af samme raid.
const DISCORD_WEBHOOK = (process.env.DISCORD_WEBHOOK || '').trim(), POST_MS = 36 * 3600e3;
async function announce() {
  if (!DISCORD_WEBHOOK || !DISCORD) return 0; // kan #logs ikke læses, ved vi ikke, hvad der allerede er slået op
  index.posted = (index.posted || []).slice(-200);
  let n = 0;
  // Er raidet allerede slået op med en anden log af samme kill?
  const told = r => index.reports.some(o => o !== r && (index.posted.includes(o.code) || DISCORD.has(o.code)) && (o.all || []).some(([e, t]) => (r.all || []).some(([e2, t2]) => e === e2 && Math.abs(t - t2) < 30e3)));
  for (const r of [...index.reports].reverse()) {
    if (r.pug || !r.kills.length || Date.now() - r.start > POST_MS || index.posted.includes(r.code) || DISCORD.has(r.code) || told(r)) continue;
    const sizes = [...new Set(r.kills.map(k => (k.size > 25 ? 40 : k.size > 12 ? 20 : 10)))].sort((a, b) => b - a).join(' + ');
    const day = new Date(r.start).toLocaleDateString('en-GB', { timeZone: 'Europe/Copenhagen', weekday: 'short', day: 'numeric', month: 'short' });
    const content = `**${r.zone || r.title}** · ${sizes}-man · ${day}\nLog: https://forever.warcraftlogs.com/reports/${r.code}\nAnalysis: <https://niko6778.github.io/topform-logs/#r=${r.code}>`;
    try {
      const res = await fetch(DISCORD_WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'Topform Raid Lab', content, allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(15e3) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      index.posted.push(r.code); n++; console.log('Discord: posted ' + r.code);
    } catch (e) { console.log('Discord: could not post –', String(e.message).replace(/https?:\S+/g, 'webhook')); }
  }
  return n;
}

// ---------- Live: på raid-aftener kigges der efter nye boss kills hvert par minutter ----------
// Ét opslag (1-2 point) viser alle guildens logs i gang og deres kills. Kun når der er et nyt kill, hentes resten.
// Kræver at loggeren bruger "Live Log" i Warcraft Logs-uploaderen. Skriver live.txt (kig igen snart) og changed.txt (udgiv).
const ACTIVE_MS = 40 * 60e3; // en log der ikke er vokset i så lang tid, er slut
// Raid-tid: mandag og torsdag 19:30-22:45 dansk tid. Kun her gemmes der point til nye kills.
const RAID_DAYS = /Mon|Thu/, RAID_FROM = 19 * 60 + 30, RAID_TO = 22 * 60 + 45;
function raidClock(at = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Copenhagen', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(at)).map(x => [x.type, x.value]));
  return { day: RAID_DAYS.test(p.weekday), min: +p.hour * 60 + +p.minute };
}
function raidTime(at) {
  if (process.env.RAID_TIME) return process.env.RAID_TIME === '1';
  const c = raidClock(at); return c.day && c.min >= RAID_FROM && c.min < RAID_TO;
}
// Point brugt lige før raidet mangler også i raidet, hvis de først nulstilles efter kl. 19:30
const saveForRaid = (at = Date.now(), reset = (points && points.pointsResetIn) || 3600) => raidTime(at) || (raidClock(at).day && raidClock(at).min < RAID_FROM && raidTime(at + reset * 1000));
// Sekunder til raidet er slut (de gemte point er fri igen)
const raidLeft = (at = Date.now()) => { const c = raidClock(at); return c.day && c.min < RAID_TO ? (RAID_TO - c.min) * 60 : Infinity; };
const isLive = () => { const l = read('live.json', { logs: [] }); return l.logs.length > 0 && Date.now() - (l.at || 0) < 3 * 3600e3; };
async function liveRun() {
  const since = Date.now() - 14 * 3600e3, was = read('live.json', { logs: [] });
  const body = 'code title startTime endTime fights(killType:Encounters) { id encounterID kill size }';
  const linked = [...await findLogs()].map(([code]) => code).filter(c => { const r = index.reports.find(x => x.code === c); return r ? r.start > since : !index.rejected.includes(c); }).slice(0, 12);
  const d = await gql(`{ reportData { g: reports(guildID:${index.guildId}, startTime:${since}, limit:15) { data { ${body} } } ${linked.map((c, i) => `r${i}: report(code:${q(c)}) { ${body} }`).join('\n')} } }`, {}, 3);
  const rd = d.reportData || {}, rows = new Map();
  for (const r of [...((rd.g && rd.g.data) || []), ...Object.entries(rd).filter(([k]) => k !== 'g').map(([, v]) => v)]) if (r && r.endTime > since && !index.rejected.includes(r.code)) rows.set(r.code, r);
  const list = [...rows.values()].filter(r => (r.fights || []).some(isRaidBoss)).sort((a, b) => killsOf(b.code) - killsOf(a.code) || a.startTime - b.startTime); // loggen der har raidets kills, får også de næste
  for (const r of list) {
    const n = (r.fights || []).filter(f => isRaidBoss(f) && f.kill).length, known = index.reports.find(x => x.code === r.code);
    if (n > (known ? known.seen ?? known.kills.length : 0)) await attempt('report ' + r.code, () => updateReport('forever.warcraftlogs.com', r.code));
  }
  // To der logger samme raid: kun den log, der startede først, beholder killet
  const recent = index.reports.filter(r => r.start > since && !r.pug).sort((a, b) => a.start - b.start);
  recent.forEach((r, i) => { r.kills = r.kills.filter(k => !recent.slice(0, i).some(o => o.kills.some(x => x.enc === k.enc && Math.abs(o.start + x.endTime - r.start - k.endTime) < 30e3))); });
  const todo = recent.flatMap(r => r.kills.map(k => [r, k])).filter(([r, k]) => { const x = read(`fights/${r.code}-${k.id}.json`, {}); return !x.done || !read(`mech/${r.code}-${k.id}.json`, null); })
    .sort((a, b) => b[0].start + b[1].endTime - a[0].start - a[1].endTime);
  let n = 0;
  try {
    for (const [rep, fight] of todo) {
      const res = await attempt(`${rep.code} ${fight.name}`, () => updateFight(rep, fight));
      if (res) { n++; await updateMech([[rep, fight]]); await updateSunder([[rep, fight]]); }
    }
    if (n) { if (raidTime()) keep = 300; // den dybe analyse må ikke tage pointene fra de næste kills; ellers kommer den efter raidet
      KIT = KIT || await attempt('simulator and analysis files', () => loadKit(OUT)); await updateDeep(todo.map(([r, k]) => [r, k, read(`fights/${r.code}-${k.id}.json`, { players: {} })])); }
  } finally {
    const logs = list.filter(r => Date.now() - r.endTime < ACTIVE_MS).map(r => ({ code: r.code, title: r.title }))
      .filter(l => { const r = index.reports.find(x => x.code === l.code); return r ? r.kills.length || !r.seen : !list.find(x => x.code === l.code).fights.some(f => isRaidBoss(f) && f.kill); }); // en ekstra log af samme raid, og pugs, vises ikke
    if (await announce()) save();
    const changed = n > 0 || logs.map(l => l.code).join() !== (was.logs || []).map(l => l.code).join();
    if (changed) { save(); write('live.json', { at: index.updated, logs }); fs.writeFileSync('changed.txt', '1'); }
    if (raidTime() || logs.length) fs.writeFileSync('live.txt', '1');
    console.log(`Live: ${logs.length} logs running, ${n} new kills` + (points ? `, ${Math.round(points.pointsSpentThisHour)} of ${points.limitPerHour} points` : ''));
  }
}

// Oprydning: dungeon-bosser og tomme logs fra før filteret (kun 10-, 20- og 40-mands raids)
for (const r of index.reports) {
  const out = r.kills.filter(k => k.size && k.size <= 5); if (!out.length) continue;
  r.kills = r.kills.filter(k => !out.includes(k));
  for (const [n, c] of Object.entries(r.chars || {})) { for (const k of out) delete c.k[k.id]; if (!Object.keys(c.k).length) delete r.chars[n]; }
}
// Samme kill i to logs (kom ind, før ekstra logs blev sorteret fra): loggen der startede sidst, er den oprindelige her
for (const r of index.reports) r.kills = r.kills.filter(k => !index.reports.some(o => o !== r && o.start > r.start && o.kills.some(x => x.enc === k.enc && Math.abs(o.start + x.endTime - r.start - k.endTime) < 30e3)));
index.reports = index.reports.filter(r => r.kills.length || r.wipes || r.seen || Object.keys(r.chars || {}).length || Date.now() - r.start < 864e5 * 2);

// ---------- Kør ----------
// FAST REGEL (ønsket af Topform 22/12-2026): de seneste logs hentes altid først, i alle trin. Nye trin skal følge samme orden.
if (!WCL_ID || !WCL_SECRET) {
  console.log('No API key yet. Add the GitHub secrets WCL_ID and WCL_SECRET, then run this again.');
  console.log(`Logs found: ${(await findLogs()).size}`);
  save();
} else if (LIVE) {
  try { await liveRun(); }
  catch (e) { if (raidTime() || isLive()) fs.writeFileSync('live.txt', '1'); if (!(e instanceof OutOfPoints)) throw e; console.log('Live:', e.message); } // prøver igen om lidt
} else {
  try {
    KIT = await attempt('simulator and analysis files', () => loadKit(OUT));
    await loadRoster();
    const logs = await findLogs();
    await attempt('looking for more logs', () => discover(logs));
    console.log(`Logs: ${logs.size}`);
    // Helt nye logs først (dem kender vi ikke datoen på endnu), derefter efter dato
    const startOf = new Map(index.reports.map(r => [r.code, r.start])), when = code => startOf.get(code) ?? Infinity;
    const day = code => Math.floor(when(code) / 864e5); // samme aften: loggen med raidets kills først, så to logs af samme raid ikke deler dem
    const byDate = [...logs].sort(([a], [b]) => (day(a) === day(b) ? killsOf(b) - killsOf(a) || (when(a) === when(b) ? 0 : when(a) - when(b)) : day(b) > day(a) ? 1 : -1));
    for (const [code, host] of byDate) await attempt('report ' + code, () => updateReport(host, code));
    await announce();
    save();
    // Nyeste raids først
    const recent = index.reports.filter(r => Date.now() - r.start < PARSE_MS);
    const fights = [];
    for (const rep of [...index.reports].sort((a, b) => b.start - a.start)) for (const fight of [...rep.kills].sort((a, b) => b.startTime - a.startTime)) {
      const res = await attempt(`${rep.code} ${fight.name}`, () => updateFight(rep, fight));
      save();
      if (res && recent.includes(rep)) fights.push([rep, fight, res]);
    }
    for (const [rep, fight] of fights) await attempt('extras ' + fight.name, () => backfillExtras(rep, fight));
    await updateMech(fights);
    await updateSunder(fights);
    if (saveForRaid()) keep = RAID_KEEP; // sammenligninger må ikke bruge de point, aftenens kills skal bruge
    await updateDeep(fights);
    // Raids fra den seneste uge holdes opdateret mod de bedste. Ældre raids får det, de mangler, og røres så ikke mere
    const ageOf = (rep, ms) => (Date.now() - rep.start < NEW_MS ? ms : Infinity);
    // Én kø, nyeste raid først: "Your level" og "World top" for et raid hentes, før et ældre raid får noget
    const world = new Map(), peers = new Map(), jobs = [];
    for (const [rep, fight, res] of fights) for (let [name, p] of Object.entries(res.players)) {
      if (!p.spec) continue;
      { const sp = fixSpec(p); p = { ...p, spec: sp.spec, role: sp.role }; } // ældre filer: bear-tanks som "Feral"
      const key = topKey(fight, p);
      if (!world.has(key)) { world.set(key, [fight, p]); jobs.push({ rep: rep.start, kind: 1, file: `tops/${key}.json`, args: [fight, p, ageOf(rep, WORLD_MS)], max: ageOf(rep, WORLD_MS), run: updateWorld }); }
      const k = rep.chars[name] && rep.chars[name].k[fight.id];
      if (k && k.r) { const pk = key + '-b' + band(k); if (!peers.has(pk)) { peers.set(pk, [fight, p, k, p.s]); jobs.push({ rep: rep.start, kind: 0, file: `peers/${pk}.json`, args: [fight, p, k, p.s, ageOf(rep, PEER_MS)], max: ageOf(rep, PEER_MS), run: updatePeers }); } }
    }
    jobs.sort((a, b) => b.rep - a.rep || a.kind - b.kind);
    index.failed = Object.fromEntries(Object.entries(index.failed || {}).filter(([, at]) => Date.now() - at < RETRY_MS));
    const waiting = j => { const x = read(j.file, null); return !index.failed[j.file] && !(x && x.v === 2 && Date.now() - x.at < (x.done ? j.max : RETRY_MS)); };
    status.queue = { ...status.queue, world: jobs.filter(j => j.kind === 1 && waiting(j)).length, peers: jobs.filter(j => j.kind === 0 && waiting(j)).length };
    console.log(`Waiting: world top ${status.queue.world}, your level ${status.queue.peers}`);
    await updatePulls(jobs.map(j => [j.file, j.args[0], j.args[1]]));
    for (const j of jobs) {
      if (index.failed[j.file]) continue; // fejlede inden for det seneste døgn: brug pointene på noget andet
      const had = waiting(j);
      try { await j.run(...j.args); } catch (e) { if (e instanceof OutOfPoints) throw e; index.failed[j.file] = Date.now(); console.log('  skipped ' + j.file + ':', e.message); }
      if (had) status.queue[j.kind ? 'world' : 'peers']--;
    }
    // De hurtigste guilds på hver boss (raid-strats) – efter spillernes egne sammenligninger
    const bossKeys = new Map(fights.filter(([rep]) => !rep.pug).map(([, fight]) => [raidKey(fight), fight]));
    for (const fight of bossKeys.values()) await attempt('fastest guilds on ' + fight.name, () => updateRaidTops(fight));
    save();
    await updateGuides();
    console.log('All done.');
  } catch (e) {
    if (!(e instanceof OutOfPoints)) { save(); throw e; }
    console.log('Stopping:', e.message);
    // Sig til jobbet, at der er mere at hente, og hvor længe der er til nye point
    let wait = /time is up/.test(e.message) ? 0 : Math.max(60, (points && points.pointsResetIn) || 900) + 30;
    if (keep === RAID_KEEP) wait = Math.min(wait, raidLeft() + 30); // efter raidet må resten af timens point bruges
    fs.writeFileSync('more.txt', String(wait));
    status.next = Date.now() + wait * 1000;
  }
  if (raidTime() || isLive()) fs.writeFileSync('live.txt', '1');
  index.progress = { at: Date.now(), ...status };
  save();
  if (points) console.log(`API points: ${Math.round(points.pointsSpentThisHour)} of ${points.limitPerHour}`);
}
