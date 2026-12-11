// Henter Topforms logs fra Warcraft Logs og gemmer færdige analyser som JSON til siden.
// Kører på GitHub (se .github/workflows/update.yml). Nøglen findes kun som GitHub-secret.
//   node tools/fetch.mjs <mappe til data>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { summarize, gearInfo } = createRequire(import.meta.url)('../site/calc.js');

const OUT = process.argv[2] || 'data';
const { WCL_ID, WCL_SECRET, LOGS_URL } = process.env;
const TOP_N = 10;              // hvor mange topspillere man sammenlignes med
const KEEP_POINTS = 60;        // så mange API-point lader vi altid være tilbage i timen (gratis client: 1000/time)
const LIVE_MS = 2 * 864e5;     // rapporter yngre end dette tjekkes for nye kills
const PARSE_MS = 14 * 864e5;   // parses ændrer sig, mens andre guilds raider
const TOP_MS = 2 * 864e5;      // hvor længe en liste af topspillere er frisk
const END = Date.now() + 45 * 60e3;

for (const d of ['', 'fights', 'tops', 'names']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
const read = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); } catch { return def; } };
const compact = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);
const write = (f, o) => fs.writeFileSync(path.join(OUT, f), JSON.stringify(o, compact));
const index = read('index.json', { reports: [] });
const save = () => { index.updated = Date.now(); write('index.json', index); };

// ---------- Warcraft Logs ----------
class OutOfPoints extends Error {}
let token = null, points = null;
async function login(host) {
  const res = await fetch(`https://${host}/oauth/token`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${WCL_ID.trim()}:${WCL_SECRET.trim()}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`Warcraft Logs login failed (HTTP ${res.status}) – check WCL_ID and WCL_SECRET`);
  token = (await res.json()).access_token;
}
// Ikke alle Warcraft Logs-sider har deres eget API. Første gang prøves sidens egen adresse og så de andre;
// den der svarer huskes. (forever.warcraftlogs.com svarede 404 den 11/12-2026.)
const API_CANDIDATES = ['www.warcraftlogs.com', 'classic.warcraftlogs.com', 'fresh.warcraftlogs.com', 'vanilla.warcraftlogs.com'];
const apiHost = new Map();
async function gql(host, query, variables) {
  if (apiHost.has(host)) return gqlAt(apiHost.get(host), query, variables);
  const tried = [];
  for (const h of [host, ...API_CANDIDATES.filter(x => x !== host)]) {
    try {
      const d = await gqlAt(h, query, variables);
      // Et svar uden rapporten betyder, at denne API-adresse ikke kender sidens logs
      if (variables && variables.code && d.reportData && !d.reportData.report) { tried.push(h + ': no such report'); continue; }
      if (h !== host) console.log(`  ${host} logs are read through ${h}`);
      apiHost.set(host, h);
      return d;
    } catch (e) {
      if (e instanceof OutOfPoints || !/^HTTP 404|no such report/.test(e.message)) throw e;
      tried.push(`${h}: ${e.message}`);
    }
  }
  throw new Error('no Warcraft Logs API knows this log (' + tried.join(', ') + ')');
}
async function gqlAt(host, query, variables) {
  if (Date.now() > END) throw new OutOfPoints('time is up, continuing in the next run');
  if (points && points.limitPerHour - points.pointsSpentThisHour < KEEP_POINTS) throw new OutOfPoints('API points used for this hour, continuing in the next run');
  if (!token) await login('www.warcraftlogs.com');
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://${host}/api/v2/client`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: query.replace(/\}\s*$/, ' rateLimitData { limitPerHour pointsSpentThisHour } }'), variables }),
      signal: AbortSignal.timeout(60e3),
    });
    if (res.status === 429) throw new OutOfPoints('API limit reached');
    if (res.status >= 500 && attempt < 2) { await new Promise(r => setTimeout(r, 3000)); continue; }
    const j = await res.json().catch(() => null);
    if (!j) throw new Error('HTTP ' + res.status);
    if (j.errors) { const m = j.errors.map(e => e.message).join('; '); if (!j.data) throw new Error(m); console.log('  partial answer:', m); }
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

const report = async (host, code, body, decl = '', vars = {}) =>
  (await gql(host, `query($code:String${decl}) { reportData { report(code:$code) { ${body} } } }`, { code, ...vars })).reportData.report;

const detailList = pd => {
  const g = (pd && pd.data && pd.data.playerDetails) || (pd && pd.playerDetails) || {};
  return ['tanks', 'healers', 'dps'].flatMap(role => (Array.isArray(g[role]) ? g[role] : []).map(p => ({ ...p, role })));
};
const specOf = d => (d.specs && d.specs[0] && (d.specs[0].spec || d.specs[0])) || (d.icon || '').split('-')[1] || '';
const abilityNames = list => new Map((list || []).map(a => [a.gameID, [a.name, a.icon]]));

// Alt om én spiller i én fight
async function playerFight(host, code, fight, id, role, det, names, withEvents) {
  const type = role === 'healers' ? 'Healing' : 'DamageDone';
  const args = 'fightIDs:$f, startTime:$s, endTime:$e';
  const r = await report(host, code, `
      main: table(dataType:${type}, ${args}, sourceID:$src)
      all: table(dataType:${type}, ${args})
      casts: table(dataType:Casts, ${args}, sourceID:$src)
      buffs: table(dataType:Buffs, ${args}, sourceID:$src)
      taken: table(dataType:DamageTaken, ${args}, sourceID:$src)
      deaths: table(dataType:Deaths, ${args}, sourceID:$src)
      ${withEvents ? `events(dataType:Casts, ${args}, sourceID:$src, limit:5000) { data }` : ''}`,
    ',$f:[Int],$s:Float,$e:Float,$src:Int', { f: [fight.id], s: fight.startTime, e: fight.endTime, src: id });
  const t = x => (x && x.data) || x || {};
  const s = summarize({ main: t(r.main), all: t(r.all), casts: t(r.casts), buffs: t(r.buffs), taken: t(r.taken), deaths: t(r.deaths) }, id, fight);
  s.gear = gearInfo(det);
  s.gear.gear = s.gear.gear.map(g => (g && g.id ? { id: g.id, itemLevel: g.itemLevel, permanentEnchant: g.permanentEnchant, gems: g.gems && g.gems.length ? g.gems.map(x => ({ id: x.id })) : undefined } : null));
  if (withEvents) {
    s.ev = ((r.events && r.events.data) || []).filter(e => e.type === 'cast' && e.sourceID === id).map(e => [e.timestamp - fight.startTime, e.abilityGameID]);
    s.names = {};
    for (const [, a] of s.ev) if (names.has(a)) s.names[a] = names.get(a);
  }
  return s;
}

// ---------- 1. Find logs ----------
async function findLogs() {
  const found = new Map(index.reports.map(r => [r.code, r.host]));
  const add = text => {
    for (const m of String(text).matchAll(/((?:[a-z]+\.)?warcraftlogs\.com)\/reports\/([A-Za-z0-9]{14,20})/gi)) {
      const host = m[1].toLowerCase();
      found.set(m[2], host === 'warcraftlogs.com' ? 'www.' + host : host);
    }
  };
  try { add(fs.readFileSync('logs.txt', 'utf8')); } catch { /* valgfri fil */ }
  if (LOGS_URL) {
    try {
      const res = await fetch(LOGS_URL.trim(), { signal: AbortSignal.timeout(20e3) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      for (const l of (await res.json()).links || []) add(l.url);
    } catch (e) { console.log('Could not read #logs:', e.message); }
  }
  return found;
}

// ---------- 2. Rapport: bosser, spillere, parses ----------
async function updateReport(host, code) {
  const old = index.reports.find(r => r.code === code);
  const age = old ? Date.now() - old.start : 0;
  if (old && age > PARSE_MS) return;
  let rep = old;
  if (!old || age < LIVE_MS) {
    const r = await report(host, code, `title startTime endTime zone { id name }
      fights { id encounterID name kill startTime endTime size difficulty fightPercentage }
      masterData { actors(type:"Player") { id name subType server } abilities { gameID name icon } }`);
    if (!r) { console.log('  not found or private:', code); return; }
    const boss = r.fights.filter(f => f.encounterID > 0);
    rep = {
      code, host, title: r.title, zone: r.zone && r.zone.name, start: r.startTime,
      kills: boss.filter(f => f.kill).map(f => ({ id: f.id, enc: f.encounterID, name: f.name, size: f.size, diff: f.difficulty, startTime: f.startTime, endTime: f.endTime })),
      wipes: boss.filter(f => !f.kill).length,
      chars: old ? old.chars : {},
    };
    // Samme kill logget af to personer tælles én gang
    rep.kills = rep.kills.filter(k => !index.reports.some(o => o.code !== code && o.start <= rep.start && o.kills.some(x => x.enc === k.enc && Math.abs(o.start + x.endTime - rep.start - k.endTime) < 30e3)));
    write(`names/${code}.json`, Object.fromEntries(abilityNames(r.masterData.abilities)));
    if (old) index.reports[index.reports.indexOf(old)] = rep; else index.reports.push(rep);
    index.reports.sort((a, b) => b.start - a.start);
  }
  const ids = rep.kills.map(f => f.id);
  if (!ids.length) return;
  const rk = await report(host, code, 'dps: rankings(fightIDs:$f, playerMetric:dps) hps: rankings(fightIDs:$f, playerMetric:hps)', ',$f:[Int]', { f: ids });
  const put = (raw, roles) => {
    for (const fight of (raw && raw.data) || []) for (const role of roles) for (const c of (fight.roles && fight.roles[role] && fight.roles[role].characters) || []) {
      const ch = rep.chars[c.name] = rep.chars[c.name] || { cls: c.class, k: {} };
      ch.k[fight.fightID] = { p: c.rankPercent, a: Math.round(c.amount || 0), role, spec: c.spec };
    }
  };
  if (rk) { put(rk.dps, ['dps', 'tanks']); put(rk.hps, ['healers']); }
}

// ---------- 3. Hver spiller i hvert kill ----------
async function updateFight(rep, fight) {
  const file = `fights/${rep.code}-${fight.id}.json`;
  const cur = read(file, { players: {} });
  if (cur.done) return cur;
  const names = new Map(Object.entries(read(`names/${rep.code}.json`, {})).map(([k, v]) => [+k, v]));
  const pd = await report(rep.host, rep.code, 'playerDetails(fightIDs:$f, startTime:$s, endTime:$e, includeCombatantInfo:true)', ',$f:[Int],$s:Float,$e:Float', { f: [fight.id], s: fight.startTime, e: fight.endTime });
  const list = detailList(pd && pd.playerDetails);
  let failed = 0;
  try {
    await pool(list, 3, async d => {
      if (cur.players[d.name]) return;
      const ok = await attempt(`a player on ${fight.name}`, async () => {
        const s = await playerFight(rep.host, rep.code, fight, d.id, d.role, d, names, true);
        cur.players[d.name] = { id: d.id, cls: d.type, spec: specOf(d), role: d.role, icon: d.icon, s };
        // Nogle logs har ingen parses endnu; så skal spilleren stadig kunne findes i søgningen
        const ch = rep.chars[d.name] = rep.chars[d.name] || { cls: d.type, k: {} };
        ch.k[fight.id] = ch.k[fight.id] || { p: null, a: Math.round(s.perSec), role: d.role, spec: specOf(d) };
        return true;
      });
      if (!ok) failed++;
    });
    cur.tries = (cur.tries || 0) + 1;
    cur.done = list.length > 0 && (!failed || cur.tries > 3);
  } finally { write(file, cur); }
  console.log(`  ${rep.code} ${fight.name}: ${Object.keys(cur.players).length}/${list.length} players`);
  return cur;
}

// ---------- 4. Topspillere pr. boss/spec ----------
const topKey = (f, p) => `${f.enc}-${f.size || 0}-${f.diff || 0}-${p.cls}-${p.spec}-${p.role === 'healers' ? 'hps' : 'dps'}`.replace(/[^\w-]/g, '');
async function updateTops(host, fight, p) {
  const file = `tops/${topKey(fight, p)}.json`;
  const cur = read(file, null);
  if (cur && cur.done && Date.now() - cur.at < TOP_MS) return;
  const d = await gql(host, `query($id:Int,$c:String,$s:String,$m:CharacterRankingMetricType,$size:Int,$diff:Int) { worldData { encounter(id:$id) {
      characterRankings(className:$c, specName:$s, metric:$m, size:$size, difficulty:$diff) } } }`,
    { id: fight.enc, c: p.cls, s: p.spec, m: p.role === 'healers' ? 'hps' : 'dps', size: fight.size || null, diff: fight.diff || null });
  const cr = d.worldData.encounter && d.worldData.encounter.characterRankings;
  if (cr && cr.error) throw new Error(cr.error);
  const ranked = ((cr && cr.rankings) || []).map((r, i) => ({ ...r, rank: i + 1 })).filter(r => r.report && r.report.code && !r.hidden).slice(0, TOP_N);
  // Genbrug dem vi allerede har hentet
  const id = (code, f, name) => `${code}/${f}/${name}`;
  const have = new Map(((cur && cur.tops) || []).map(t => [id(t.code, t.fight.id, t.actor.name), t]));
  const tops = [];
  let first = true, done = false;
  try {
    for (const rk of ranked) {
      const info = { name: rk.name, rank: rk.rank, server: rk.server && { name: rk.server.name }, guild: rk.guild && { name: rk.guild.name }, bracketData: rk.bracketData };
      const key = id(rk.report.code, rk.report.fightID, rk.name), known = have.get(key);
      if (known && (!first || known.ev)) { tops.push({ ...known, rk: info }); have.delete(key); first = false; continue; }
      const t = await attempt('a top player', async () => {
        const r = await report(host, rk.report.code, `fights(fightIDs:$f) { id startTime endTime } playerDetails(fightIDs:$f, includeCombatantInfo:true)
          masterData { actors(type:"Player") { id name } ${first ? 'abilities { gameID name icon }' : ''} }`, ',$f:[Int]', { f: [rk.report.fightID] });
        const f = r && r.fights && r.fights[0];
        const det = f && detailList(r.playerDetails).find(x => x.name === rk.name);
        const actor = f && (det || r.masterData.actors.find(x => x.name === rk.name));
        if (!actor) return null;
        const s = await playerFight(host, rk.report.code, f, actor.id, p.role, det, abilityNames(r.masterData.abilities), first);
        return { ...s, rk: info, code: rk.report.code, fight: { id: f.id }, actor: { id: actor.id, name: rk.name } };
      });
      if (t) { tops.push(t); have.delete(key); first = false; }
    }
    done = true;
  } finally {
    // Blev vi afbrudt, beholdes de gamle, så intet er spildt
    write(file, { at: done ? Date.now() : 0, done, tops: done ? tops : [...tops, ...have.values()].slice(0, TOP_N) });
  }
  console.log(`  top ${p.spec} ${p.cls} on ${fight.name}: ${tops.length}`);
}

// ---------- Kør ----------
if (!WCL_ID || !WCL_SECRET) {
  console.log('No API key yet. Add the GitHub secrets WCL_ID and WCL_SECRET, then run this again.');
  console.log(`Logs found: ${(await findLogs()).size}`);
  save();
} else {
  try {
    const logs = await findLogs();
    console.log(`Logs: ${logs.size}`);
    for (const [code, host] of logs) await attempt('report ' + code, () => updateReport(host, code));
    save();
    const wanted = new Map();
    for (const rep of index.reports) for (const fight of rep.kills) {
      const res = await attempt(`${rep.code} ${fight.name}`, () => updateFight(rep, fight));
      save();
      if (!res || Date.now() - rep.start > PARSE_MS) continue;
      for (const p of Object.values(res.players)) { const k = topKey(fight, p); if (p.spec && !wanted.has(k)) wanted.set(k, [rep.host, fight, p]); }
    }
    // Dem der mangler helt først, så de ældste
    const at = new Map([...wanted.keys()].map(k => [k, (read(`tops/${k}.json`, null) || { at: 0 }).at]));
    const order = [...wanted].sort((a, b) => at.get(a[0]) - at.get(b[0]));
    await pool(order, 3, ([k, args]) => attempt('top list ' + k, () => updateTops(...args)));
    console.log('All done.');
  } catch (e) {
    if (!(e instanceof OutOfPoints)) { save(); throw e; }
    console.log('Stopping:', e.message);
  }
  save();
  if (points) console.log(`API points: ${Math.round(points.pointsSpentThisHour)} of ${points.limitPerHour}`);
}
