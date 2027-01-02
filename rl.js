// ---------- Raid Leader overblik (kræver login) ----------
// Samme Google-login og adgangsliste som roster-siden: den der kan læse /officers i Firebase, er raid leader.
// Fokus: hele raidet bliver bedre (consumes, enchants, buffs, boss-debuffs, deaths) – ikke min-maxing af den enkelte.
const RL_FIREBASE = {
  apiKey: 'AIzaSyDEUumla0Beh1GCDEMss6RyS3DV4dCwrl0', authDomain: 'pejsen-63f0d.firebaseapp.com',
  databaseURL: 'https://pejsen-63f0d-default-rtdb.europe-west1.firebasedatabase.app', projectId: 'pejsen-63f0d',
  storageBucket: 'pejsen-63f0d.firebasestorage.app', messagingSenderId: '146990349414', appId: '1:146990349414:web:b60a23be77aa8d807fc1a7',
};
const RL = { state: 'idle', user: null, error: '' }; // idle | loading | out | checking | ok | denied
const loadScript = src => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
async function rlInit() {
  if (RL.state !== 'idle') return;
  RL.state = 'loading';
  try {
    for (const m of ['app', 'auth', 'database']) await loadScript(`https://www.gstatic.com/firebasejs/10.12.2/firebase-${m}-compat.js`);
    if (!firebase.apps.length) firebase.initializeApp(RL_FIREBASE);
    firebase.auth().onAuthStateChanged(async user => {
      RL.user = user;
      if (!user) { RL.state = 'out'; return rlRefresh(); }
      RL.state = 'checking'; rlRefresh();
      // Adgang = Firebase lader dig læse adgangslisten (kun ejeren og raid leaders kan det)
      try { await firebase.database().ref('officers').once('value'); RL.state = user.emailVerified ? 'ok' : 'denied'; RL.error = user.emailVerified ? '' : 'Your email is not verified.'; }
      catch (e) { RL.state = 'denied'; RL.error = /permission/i.test(e.message) ? '' : e.message; }
      rlRefresh();
    });
  } catch (e) { RL.state = 'denied'; RL.error = 'Could not load the sign-in.'; rlRefresh(); }
}
const rlRefresh = () => { const h = new URLSearchParams(location.hash.slice(1)); if (h.get('rl') || h.get('notes')) route(); };
async function rlSignIn() { try { await firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider()); } catch (e) { if (!/popup-closed|cancelled/.test(e.code || '')) toast(e.message); } }

const RL_CONSUMES = [
  ['Flask / elixir', { test: n => CONSUME_CATS[0][1]({ name: n }) || CONSUME_CATS[1][1]({ name: n }) || /firewater/i.test(n) }, 0.5],
  ['Food', /well fed|nourished|food/i, 0.5],
];
const RL_BUFFS = [['Intellect', /arcane (intellect|brilliance)/i, 'Mage'], ['Mark of the Wild', /(mark|gift) of the wild/i, 'Druid'], ['Fortitude', /fortitude/i, 'Priest'], ['Blessing', /blessing of/i, 'Paladin'], ['Spirit', /divine spirit|prayer of spirit/i, 'Priest']];
// Boss-debuffs raidet bør holde oppe: hvem der kan lægge dem, hvor længe de varer, mål for oppetid og hvad de gør
const RL_DUTIES = [
  { name: 'Sunder Armor', stacks: 5, re: /sunder armor/i, cls: 'Warrior', dur: 30, target: 0.9, what: 'Lowers the boss\'s armor (5 stacks), so all physical damage – melee, hunters, pets – hits harder. Usually the tank keeps it up. The number is the time with all 5 stacks, when the log has it. See the build-up below.' },
  { name: 'Faerie Fire', re: /faerie fire/i, cls: 'Druid', dur: 40, target: 0.9, what: 'Lowers the boss\'s armor, so all physical damage hits harder. Stacks with Sunder Armor. One druid is enough.' },
  { name: "Hunter's Mark", re: /hunter's mark/i, cls: 'Hunter', dur: 120, target: 0.9, what: 'Raises ranged attack power against the boss for every hunter (and attack power for melee if improved). One hunter is enough.' },
  { name: 'Demoralizing Shout/Roar', re: /demoralizing (shout|roar)/i, cls: ['Warrior', 'Druid'], dur: 30, target: 0.8, what: 'Lowers the boss\'s attack power, so the tank takes less damage. Mostly a tank job on bosses that hit in melee.' },
  { name: 'Thunder Clap', re: /thunder clap/i, cls: 'Warrior', dur: 30, target: 0.6, what: 'Slows the boss\'s attack speed, so the tank takes less damage. Only matters on bosses that melee the tank.' },
  { name: 'Judgement of Wisdom', re: /judgement of wisdom/i, cast: /^judgement$/i, seal: /seal of wisdom/i, cls: 'Paladin', dur: 10, target: 0.6, what: 'Attacks on the boss give mana back to the attacker. The first paladin keeps it up (Seal of Wisdom → Judgement).' },
  { name: 'Judgement of Light', re: /judgement of light/i, cast: /^judgement$/i, seal: /seal of light/i, cls: 'Paladin', min: 2, dur: 10, target: 0.6, what: 'Attacks on the boss heal the attacker. With 2 or more paladins, the second one keeps it up (Seal of Light → Judgement).' },
  { name: 'Judgement of the Crusader', re: /judgement of the crusader/i, cast: /^judgement$/i, seal: /seal of the crusader/i, cls: 'Paladin', min: 3, dur: 10, target: 0.6, what: 'The boss takes more Holy damage – helps Retribution and Holy paladins. With 3 or more paladins.' },
  { name: 'Stormstrike', re: /stormstrike/i, cls: 'Shaman', spec: 'Enhancement', dur: 12, target: 0.5, what: 'Enhancement shaman: the boss takes more Nature damage (Elemental shamans, Nature spells). Used on cooldown.' },
  { name: 'Insect Swarm', re: /insect swarm/i, cls: 'Druid', spec: 'Balance', dur: 12, target: 0.6, what: 'Balance druid: the boss misses more with melee, so the tank takes fewer hits.' },
  { name: 'Shadow Weaving', re: /shadow weaving/i, passive: true, cls: 'Priest', spec: 'Shadow', dur: 15, target: 0.9, what: 'From a Shadow priest\'s spells: the boss takes more shadow damage (shadow priests and warlocks). Only with a Shadow priest.' },
  { name: "Winter's Chill", re: /winter's chill/i, passive: true, cls: 'Mage', spec: 'Frost', dur: 15, target: 0.9, what: 'From a Frost mage\'s talent: more critical strikes with frost spells against the boss. Only with a Frost mage.' },
  { name: 'Fire Vulnerability (Scorch)', re: /fire vulnerability|^scorch$/i, cls: 'Mage', spec: 'Fire', dur: 30, target: 0.9, what: 'Improved Scorch from a Fire mage: the boss takes more fire damage. Only with a Fire mage.' },
];
const dutyFits = (x, p) => (Array.isArray(x.cls) ? x.cls.includes(p.cls) : p.cls === x.cls) && (!x.spec || p.spec === x.spec);
// Oppetid: målt (debuff-tabellen) eller anslået ud fra hvornår den blev castet og hvor længe den varer
function dutyUptime(x, ps, lenMs, deb) {
  // Tom liste hos alle = Warcraft Logs gav ingen data. Det er ikke det samme som 0 %
  const measured = ps.filter(([, p]) => p.s.debuffs && p.s.debuffs.length);
  if (measured.length) {
    let up = 0; const who = [];
    for (const [n, p] of measured) { const d = p.s.debuffs.filter(a => x.re.test(a.name)).reduce((a, b) => Math.max(a, b.uptime), 0); if (d > 0) { who.push(n); up = Math.max(up, d); } }
    return { up, who, measured: true };
  }
  const spans = [], who = [];
  // Judgements: castet hedder bare "Judgement" – den tæller under den seal paladinen brugte mest (Wisdom / Light / Crusader)
  const SEALS = [/seal of wisdom/i, /seal of light/i, /seal of the crusader/i];
  const sealOf = p => { const n = SEALS.map(re => (p.s.casts || []).filter(c => re.test(c.name)).reduce((a, c) => a + c.count, 0)); const m = Math.max(...n); return m ? SEALS[n.indexOf(m)] : null; };
  for (const [n, p] of ps) {
    if (x.seal && String(sealOf(p) || SEALS[0]) !== String(x.seal)) continue; // ingen seal set: regnes som Wisdom
    const names = new Map((p.s.casts || []).map(c => [c.id, c.name]));
    const castRe = x.cast || x.re;
    const ts = (p.s.ev || []).filter(([, id]) => castRe.test(names.get(id) || '') || x.re.test(names.get(id) || '')).map(([t]) => t);
    if (ts.length) who.push(n);
    for (const t of ts) spans.push([t, Math.min(lenMs, t + x.dur * 1000)]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let cov = 0, end = 0;
  for (const [s, e] of spans) { if (e > end) { cov += e - Math.max(s, end); end = e; } }
  // Hele raidets debuffs fra deep/: rigtig oppetid. Hvem der lagde den, ses på deres casts
  if (deb && deb.length) {
    const up = deb.filter(a => x.re.test(a.name)).reduce((a, b) => Math.max(a, b.uptime), 0);
    if (up > 0 && !who.length) who.push(...ps.filter(([, p]) => x.cls && dutyFits(x, p)).map(([n]) => n));
    return { up, who: up > 0 ? who : [], measured: true };
  }
  return { up: lenMs ? cov / lenMs : 0, who, measured: false };
}

// Raids til vælgeren: delt efter størrelse (en log med Onyxia i 40 og Hyjal i 20 bliver til to), hold og alder
const RL_OLD = 14 * 864e5;
const capOf = size => (size > 25 ? 40 : size > 12 ? 20 : size > 5 ? 10 : 0); // 5-mands dungeons er ikke raids
const zoneOf = (rep, kills) => { const n = {}; for (const k of kills) { const z = (IDX.zones || []).find(z => z.encounters.some(e => e.id === k.enc)); if (z) n[z.name] = (n[z.name] || 0) + 1; } return (byCount(n)[0] || [rep.zone || rep.title])[0]; };
function rlRaids(reports) {
  const out = [];
  for (const rep of reports) for (const cap of [40, 20, 10]) {
    const kills = rep.kills.filter(k => capOf(k.size) === cap); if (!kills.length) continue;
    const names = Object.entries(rep.chars || {}).filter(([, c]) => kills.some(k => c.k[k.id])).map(([n]) => n), near = t => names.filter(n => t.roster.has(n)).length;
    const team = rep.team && rep.team.cap === cap ? rep.team : TEAMS.filter(t => t.cap === cap && !t.pug && near(t) > 0).sort((a, b) => near(b) - near(a))[0] || rep.team;
    out.push({ ...rep, kills, team, cap, zoneName: zoneOf(rep, kills), when: rep.start + kills[0].startTime });
  }
  return out.sort((a, b) => b.when - a.when || b.cap - a.cap);
}
function rlPicker(list, cur) {
  const chip = x => `<a class="chip ${x === cur ? 'on' : ''}" href="${link({ rl: 1, r: x.code, s: x.cap })}">${esc(x.zoneName)} <span class="muted small">${when(x.when)} · ${x.kills.length} ${x.kills.length === 1 ? 'boss' : 'bosses'}</span></a>`;
  const table = xs => [40, 20, 10].map(cap => { const here = xs.filter(x => x.cap === cap); if (!here.length) return '';
    const teams = [...new Set(here.map(x => x.team))].sort((a, b) => (a ? TEAMS.indexOf(a) : 99) - (b ? TEAMS.indexOf(b) : 99));
    return `<div class="rp-size"><h4>${cap}-man</h4><div>${teams.map(t => `<div class="rp-team">${cap === 40 && teams.length === 1 ? '' : `<b>${esc((t && t.name) || 'Other')}</b>`}<div class="row wrap">${here.filter(x => x.team === t).map(chip).join('')}</div></div>`).join('')}</div></div>`; }).join('');
  const old = list.filter(x => Date.now() - x.when > RL_OLD), now = list.filter(x => !old.includes(x));
  return `<div class="card rp"><div class="row wrap" style="gap:8px;align-items:center"><h3 style="margin:0">Pick a raid</h3><span class="spacer"></span><span class="small muted">${esc(RL.user.email)} · <a href="#" data-act="rlSignOut">sign out</a></span></div>
    ${now.length ? table(now) : '<p class="muted">No raids in the last two weeks.</p>'}
    ${old.length ? `<details ${old.includes(cur) ? 'open' : ''}><summary>Older than two weeks <span class="muted small">(${old.length})</span></summary>${table(old)}</details>` : ''}</div>`;
}

async function viewRL(h) {
  rlInit();
  const head = `<a class="btn small ghost" href="#">← Home</a><h1 style="margin:10px 0 2px">🔒 Raid Leader overblik</h1>
    <p class="muted" style="margin:0 0 12px">Where the raid as a whole can get better: consumables, enchants, raid buffs, boss debuffs and deaths. Built for helping people, not for min-maxing single players.</p>`;
  if (RL.state === 'idle' || RL.state === 'loading' || RL.state === 'checking') return head + `<div class="card"><p class="empty">Checking access…</p></div>`;
  if (RL.state === 'out') return head + `<div class="card"><p>Sign in with the Google account you use on the raid roster. Only raid leaders on the roster's access list (Settings → Access) can open this page.</p><button class="btn primary" data-act="rlSignIn">Sign in with Google</button></div>`;
  if (RL.state === 'denied') return head + `<div class="card"><p><b>${esc(RL.user && RL.user.email)}</b> doesn't have access.${RL.error ? ' ' + esc(RL.error) : ''} Ask the guild owner to add you under Settings → Access on the raid roster.</p><button class="btn ghost" data-act="rlSignOut">Sign out</button></div>`;
  // Valg af raid
  const raids = IDX.reports.filter(r => !r.pug && r.kills.length);
  if (!raids.length) return head + '<div class="card"><p class="empty">No raids yet.</p></div>';
  const list = rlRaids(raids); if (!list.length) return head + '<div class="card"><p class="empty">No raids yet.</p></div>';
  const mine = list.filter(x => x.code === h.get('r')), pool = mine.length ? mine : list.filter(x => x.code === list[0].code);
  const rep = pool.find(x => String(x.cap) === h.get('s')) || [...pool].sort((a, b) => b.kills.length - a.kills.length)[0]; RL.rep = rep;
  const picker = rlPicker(list, rep);
  const load = async (rep, f) => (await Promise.all([getJson(`fights/${rep.code}-${f.id}.json`), getJson(`deep/${rep.code}-${f.id}.json`).catch(() => null), ...sunFiles(rep, f)]).then(([d, deep, sun, sunRef]) => (d ? { f, rep, d: { ...d, deb: deep && deep.deb, sun, sunRef } } : null)));
  const fights = (await Promise.all(rep.kills.map(f => load(rep, f)))).filter(Boolean).sort((a, b) => inWeek(a) - inWeek(b));
  if (!fights.length) return head + picker + '<div class="card"><p class="empty">This raid is not analysed yet.</p></div>';
  // Boss plan dækker hele raid-ugen: også bosserne fra holdets anden aften, i den rækkefølge de blev dræbt
  const week = [...fights, ...(await Promise.all(otherBosses(rep).map(o => load(o.rep, o.f).catch(() => null)))).filter(Boolean)].sort((a, b) => inWeek(a) - inWeek(b));
  // Hvilke curses bruger verdens bedste warlocks på de samme bosser? (fra class guides / world top)
  const lockTops = {};
  await Promise.all(week.map(async ({ f, d }) => { const specs = [...new Set(Object.values(d.players).filter(p => p.cls === 'Warlock').map(p => p.spec))];
    lockTops[f.enc] = (await Promise.all(specs.map(spec => getJson(`tops/${topKey(f, { cls: 'Warlock', spec, role: 'dps' })}.json`).catch(() => null)))).flatMap(x => (x && x.tops) || []); }));
  const curses = curseRows(fights, lockTops);
  await Promise.all([bossNotesLoad(week), nextLoad(rep)]);
  return head + picker + rlBossPlan(week, curseRows(week, lockTops)) + await rlNext(rep) + rlSummary(fights) + rlPlayers(fights) + rlDuties(fights, curses) + rlSunder(fights);
}

// Pr. spiller over alle kills i raidet
const shortBoss = n => String(n).split(',')[0];
function rlRows(fights) {
  const by = new Map();
  // En slot tæller kun som "mangler enchant", når mindst halvdelen af raidet har en enchant på den slot
  const slotHave = new Map(), slotAll = new Map();
  for (const { d } of fights) for (const p of Object.values(d.players)) for (const g of (p.s.gear && p.s.gear.items) || []) { slotAll.set(g.slot, (slotAll.get(g.slot) || 0) + 1); if (g.ench) slotHave.set(g.slot, (slotHave.get(g.slot) || 0) + 1); }
  const usual = slot => (slotHave.get(slot) || 0) >= 0.5 * (slotAll.get(slot) || 1);
  for (const { f, d } of fights) for (const [name, p] of Object.entries(d.players)) {
    const r = by.get(name) || by.set(name, { name, cls: p.cls, role: p.role, n: 0, cons: RL_CONSUMES.map(() => 0), miss: { cons: RL_CONSUMES.map(() => []), pot: [], weapon: [], deaths: [] }, pots: 0, deaths: 0, dead: 0, deadAt: [], time: 0, active: [], weapon: 0, weaponN: 0, ench: new Set(), parses: [] }).get(name);
    const kp = RL.rep && RL.rep.chars && RL.rep.chars[name] && RL.rep.chars[name].k[f.id]; if (kp && kp.p != null) r.parses.push([shortBoss(f.name), kp.p]);
    // Tiden som død tæller ikke imod folk: oppetider måles på den tid, de var i live
    const s = aliveView(p.s, lifeOf(p.s, { died: diedIn(d, name), cls: p.cls })), boss = shortBoss(f.name); r.n++;
    if (s.life) { r.dead += s.life.sec; r.deadAt.push(`${boss}: ${clock(s.life.first)}, dead ${clock(s.life.sec)}`); }
    r.time += s.fullDur;
    RL_CONSUMES.forEach(([, re, min], i) => { if ((s.auras || []).some(a => re.test(a.name) && a.uptime >= min)) r.cons[i]++; else r.miss.cons[i].push(boss); });
    const potted = (s.pots || 0) + (s.casts || []).filter(c => POTION_RE.test(c.name) && !/healthstone/i.test(c.name)).reduce((a, c) => a + c.count, 0) > 0;
    if (potted) r.pots++; else r.miss.pot.push(boss);
    if (s.deaths) { r.deaths += s.deaths; r.miss.deaths.push(boss + (s.deaths > 1 ? ` ×${s.deaths}` : '')); }
    if (s.activePct != null) r.active.push(s.activePct);
    const items = (s.gear && s.gear.items) || [];
    const mh = items.find(g => g.slot === 15);
    if (mh) { r.weaponN++; if (mh.temp) r.weapon++; else r.miss.weapon.push(boss); }
    for (const g of items) if (!g.ench && ENCHANT_SLOTS.includes(g.slot) && usual(g.slot)) r.ench.add(SLOT_NAMES[g.slot]);
  }
  return [...by.values()].map(r => {
    const issues = [r.cons[0] < r.n, r.cons[1] < r.n, r.weaponN && r.weapon < r.weaponN, r.ench.size, r.deaths].filter(Boolean);
    return { ...r, act: r.active.length ? mean(r.active) : null, parse: r.parses.length ? mean(r.parses.map(x => x[1])) : null, issues };
  }).sort((a, b) => b.issues.length - a.issues.length || a.name.localeCompare(b.name));
}

function rlSummary(fights) {
  const rows = rlRows(fights), n = rows.length, all = fights.length;
  const nm = r => `<a href="${link({ p: r.name })}" style="color:${CLASS_COLOR[r.cls] || 'inherit'}">${esc(r.name)}</a>`;
  const bosses = xs => (xs.length >= all ? '<span class="muted">all bosses</span>' : `<span class="muted">${xs.map(esc).join(', ')}</span>`);
  // Hver linje kan foldes ud: hvem, og på hvilke bosser
  const items = [
    ['without a flask or elixir on a boss', rows.filter(r => r.miss.cons[0].length), r => bosses(r.miss.cons[0])],
    ['without food buff on a boss', rows.filter(r => r.miss.cons[1].length), r => bosses(r.miss.cons[1])],
    ['skipped a potion on a boss', rows.filter(r => r.miss.pot.length), r => bosses(r.miss.pot)],
    ['without weapon oil or sharpening stone', rows.filter(r => r.miss.weapon.length), r => bosses(r.miss.weapon)],
    ['with missing enchants', rows.filter(r => r.ench.size), r => `<span class="muted">${esc([...r.ench].join(', '))}</span>`],
    ['died on a kill', rows.filter(r => r.miss.deaths.length), r => `<span class="muted">${r.miss.deaths.map(esc).join(', ')}</span>`],
  ].filter(([, who]) => who.length).sort((a, b) => b[1].length - a[1].length);
  const bad = rlDutyStatus(fights).filter(x => x.status === 'missing' || x.status === 'bad');
  const dutyNames = [...new Set(bad.map(x => x.name))];
  return `<div class="card"><h3>Biggest wins for the raid</h3>${how('exact', `${all} boss kill${all > 1 ? 's' : ''}. Consumables count when up for half the fight or more; enchants only on slots most of the raid has enchanted. Click a line for who and which bosses.`)}
    <div class="wins">${items.map(([t, who, det]) => `<details><summary><b>${who.length} of ${n}</b> ${t}</summary><ul>${who.map(r => `<li>${nm(r)} – ${det(r)}</li>`).join('')}</ul></details>`).join('')}
    ${dutyNames.length ? `<details><summary><b>${dutyNames.length}</b> boss debuff${dutyNames.length > 1 ? 's' : ''} below aim</summary><ul>${dutyNames.map(nmD => { const xs = bad.filter(y => y.name === nmD);
      return `<li><b>${esc(nmD)}</b> – <span class="muted">${xs.map(y => `${esc(shortBoss(y.boss))} ${y.who.length ? pct(y.up, 0) : 'nobody'}`).join(', ')} (aim ${pct(xs[0].x.target, 0)}+)</span></li>`; }).join('')}</ul></details>` : ''}
    ${!items.length && !dutyNames.length ? '<p class="ok-txt">Nothing big to fix – consumables, enchants and boss debuffs look good.</p>' : ''}</div></div>`;
}

function rlPlayers(fights) {
  const rows = rlRows(fights);
  const cell = (ok, txt, miss) => `<td class="num ${ok ? 'ok-txt' : 'bad-txt'}"${!ok && miss && miss.length ? ` title="Missing on: ${esc(miss.join(', '))}"` : ''}>${txt}</td>`;
  return `<div class="card table-wrap"><h3>Players</h3>${how('exact', 'Each column counts boss kills in this raid. Red means it was missing on at least one boss. Sorted by most things to fix. Parse is the Warcraft Logs percentile against everyone of the same spec on the same boss – hover it for each boss.')}
    <table class="cmp rl"><thead><tr><th>Player</th><th class="num">Kills</th><th class="num">Flask / elixir</th><th class="num">Food</th><th class="num">Potion used</th><th class="num">Weapon oil/stone</th><th>Enchants</th><th class="num">Deaths</th><th class="num" title="Share of all boss kills spent dead">Time dead</th><th class="num" title="Time spent casting or attacking">Active</th><th class="num" title="Warcraft Logs parse: how your DPS/HPS ranks against everyone of the same spec on the same boss (0–100)">Parse</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td><a href="${link({ p: r.name })}" style="color:${CLASS_COLOR[r.cls] || 'inherit'}">${esc(r.name)}</a> <span class="muted small">${esc(r.role === 'healers' ? 'healer' : r.role === 'tanks' ? 'tank' : '')}</span></td><td class="num">${r.n}</td>
      ${cell(r.cons[0] === r.n, `${r.cons[0]}/${r.n}`, r.miss.cons[0])}${cell(r.cons[1] === r.n, `${r.cons[1]}/${r.n}`, r.miss.cons[1])}${cell(r.pots === r.n, `${r.pots}/${r.n}`, r.miss.pot)}
      ${r.weaponN ? cell(r.weapon === r.weaponN, `${r.weapon}/${r.weaponN}`, r.miss.weapon) : '<td class="num muted">–</td>'}
      <td class="${r.ench.size ? 'bad-txt' : 'ok-txt'} small">${r.ench.size ? esc([...r.ench].join(', ')) : 'all'}</td>
      ${cell(!r.deaths, r.deaths, r.miss.deaths)}<td class="num ${r.dead / r.time > 0.1 ? 'bad-txt' : ''}"${r.deadAt.length ? ` title="${esc(r.deadAt.join(' · '))}"` : ''}>${r.dead ? pct(r.dead / r.time, 0) : '–'}</td><td class="num ${r.act != null && r.act < 0.85 ? 'bad-txt' : ''}">${pct(r.act, 0)}</td><td class="num"${r.parses.length ? ` title="${esc(r.parses.map(([b, v]) => `${b}: ${Math.floor(v)}`).join(", "))}"` : ""}>${parse(r.parse)}</td></tr>`).join('')}</tbody></table></div>`;
}

// Boss-debuffs: hvor længe var de oppe, når der var en der kunne lægge dem?
function rlDutyStatus(fights) {
  const out = [];
  for (const { f, d } of fights) {
    const ps = Object.entries(d.players), lenMs = f.endTime - f.startTime;
    for (const x of RL_DUTIES) {
      const can = ps.filter(([, p]) => dutyFits(x, p));
      if (can.length < (x.min || 1)) continue; // ingen (eller for få) i raidet kan lægge den – fx Judgement of Light kræver 2 paladins
      const u = dutyUptime(x, ps, lenMs, d.deb), sun = x.stacks ? sunDuty({ f, d }) : null;
      if (sun) { out.push({ boss: f.name, x, name: x.name, up: sun.up, who: sun.who, measured: true, can: can.map(([n]) => n), status: !sun.who.length ? 'missing' : sun.up >= sun.aim - 0.03 ? 'ok' : sun.up >= sun.aim * 0.7 ? 'low' : 'bad' }); continue; }
      if (x.passive && !u.measured) { out.push({ boss: f.name, x, name: x.name, ...u, can: can.map(([n]) => n), status: 'unknown' }); continue; } // talent, castes ikke
      out.push({ boss: f.name, x, name: x.name, ...u, can: can.map(([n]) => n), status: !u.who.length ? 'missing' : u.up >= x.target ? 'ok' : u.up >= x.target * 0.7 ? 'low' : 'bad' });
    }
  }
  return out;
}
function rlDuties(fights, curses = []) {
  const st = rlDutyStatus(fights);
  if (!st.length) return '';
  const duties = RL_DUTIES.filter(x => st.some(s => s.x === x)), bosses = [...new Set(st.map(s => s.boss))];
  const measured = st.some(s => s.measured);
  const cell = s => !s ? '<td class="muted">–</td>' : s.status === 'unknown' ? `<td class="muted small" title="Comes from a talent, not a cast, so it can't be estimated, and Warcraft Logs gave no measured uptime for this raid">no data</td>` : `<td class="${s.status === 'ok' ? 'ok-txt' : s.status === 'low' ? 'warn-txt' : 'bad-txt'}" title="${esc(s.who.length ? 'Applied by ' + s.who.join(', ') : 'Could be applied by ' + s.can.join(', '))}">${s.who.length ? `<b>${pct(s.up, 0)}</b>` : 'nobody'}</td>`;
  return `<div class="card table-wrap"><h3>Boss debuffs</h3>${how(measured ? 'exact' : 'est', measured ? 'Measured uptime on enemies from Warcraft Logs.' : 'Uptime is estimated from when it was cast and how long it lasts – Warcraft Logs gave no measured uptime for this raid. Only debuffs someone in the raid can apply are shown – e.g. Shadow Weaving only with a Shadow priest.')}
    <table class="cmp duties"><thead><tr><th>Debuff</th><th>Aim for</th>${bosses.map(b => `<th>${esc(shortBoss(b))}</th>`).join('')}</tr></thead><tbody>
    ${duties.map(x => `<tr><td><span class="duty" tabindex="0"><b>${esc(x.name)}</b> <span class="muted small">${esc([].concat(x.cls).join('/'))}${x.spec ? ' (' + esc(x.spec) + ')' : ''}</span> <span class="info">i</span><span class="tip">${esc(x.what)}</span></span></td><td class="muted">${pct(x.target, 0)}+</td>${bosses.map(b => cell(st.find(s => s.x === x && s.boss === b))).join('')}</tr>`).join('')}
    ${curses.length ? `<tr><td><span class="duty" tabindex="0"><b>Curse</b> <span class="muted small">Warlock</span> <span class="info">i</span><span class="tip">One curse per warlock on the boss. Recklessness: more damage from melee and hunters. Elements: more fire, frost and arcane damage. Shadow: more shadow and arcane damage. Red = the curse used is not the best pick for this raid; the arrow shows the better one.</span></span></td><td class="muted">90%+</td>${bosses.map(b => curseCell(curses.find(c => c.boss === b))).join('')}</tr>` : ''}</tbody></table>
    <p class="small muted" style="margin:6px 0 0">Green = at or above the aim, yellow = close, red = too low, nobody, or the wrong curse (→ shows the better one). Hover a name for what it does and who applied it. A debuff can be lower on purpose (e.g. Thunder Clap on a boss that doesn't melee).</p></div>`;
}

// Raid-buffs: hvor mange havde dem
function rlBuffs(fights) {
  const rows = RL_BUFFS.map(([name, re, cls]) => {
    let have = 0, all = 0;
    const missing = new Map();
    for (const { d } of fights) {
      if (!Object.values(d.players).some(p => p.cls === cls)) continue;
      for (const [n, p] of Object.entries(d.players)) { all++; if ((p.s.auras || []).some(a => re.test(a.name) && a.uptime >= 0.5)) have++; else missing.set(n, (missing.get(n) || 0) + 1); }
    }
    return { name, cls, have, all, missing };
  }).filter(r => r.all);
  if (!rows.length) return '';
  return `<div class="card"><h3>Raid buffs</h3>${how('exact', 'Share of players who had the buff for at least half of each kill, counted only when that class was in the raid.')}
    <ul class="notes">${rows.map(r => `<li><b>${esc(r.name)}</b> (${esc(r.cls)}): ${pct(r.have / r.all, 0)} of players${r.missing.size ? ` – missing most: ${[...r.missing].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, k]) => `${esc(n)} (${k})`).join(', ')}` : ''}</li>`).join('')}</ul></div>`;
}

// ---------- Warlock curses: hvilken var oppe, hvor længe, og var det den rigtige? ----------
const CURSES = [['Curse of the Elements', /curse of the elements/i, 300], ['Curse of Shadow', /curse of shadow/i, 300], ['Curse of Recklessness', /curse of recklessness/i, 120]];
// Hvem i raidet får mest ud af hver curse (groft, ud fra class/spec)
const curseFor = p => {
  if (p.role === 'healers' || p.role === 'tanks') return null;
  if (['Warrior', 'Rogue', 'Hunter'].includes(p.cls) || (p.cls === 'Druid' && p.spec === 'Feral') || (p.cls === 'Shaman' && p.spec === 'Enhancement') || (p.cls === 'Paladin' && p.spec === 'Retribution')) return 'Curse of Recklessness';
  if (p.cls === 'Warlock' || (p.cls === 'Priest' && p.spec === 'Shadow') || (p.cls === 'Mage' && p.spec === 'Arcane') || (p.cls === 'Druid' && p.spec === 'Balance')) return 'Curse of Shadow';
  if (p.cls === 'Mage' || (p.cls === 'Shaman' && p.spec === 'Elemental')) return 'Curse of the Elements';
  return null;
};
const shortCurse = n => n.replace('Curse of ', '').replace(/^the /, '');
function curseRows(fights, lockTops) {
  return fights.map(({ f, d }) => {
    const ps = Object.entries(d.players);
    const locks = ps.filter(([, p]) => p.cls === 'Warlock').length;
    if (!locks) return null;
    const lenMs = f.endTime - f.startTime;
    const used = CURSES.map(([name, re, dur]) => ({ name, ...dutyUptime({ re, dur, cls: 'Warlock' }, ps, lenMs, d.deb) })).filter(c => c.who.length).sort((a, b) => b.up - a.up);
    const dmg = {}; let all = 0;
    for (const [, p] of ps) { const c = curseFor(p); if (c) { dmg[c] = (dmg[c] || 0) + (p.s.total || 0); all += p.s.total || 0; } }
    const tops = lockTops[f.enc] || [];
    const topUse = name => tops.filter(t => (t.casts || []).some(c => CURSES.find(x => x[0] === name)[1].test(c.name))).length;
    // Én curse pr. warlock: de N curses der hjælper mest af jeres skade, derefter det verdens bedste bruger
    const room = Math.min(locks, CURSES.length);
    const recs = CURSES.map(([name]) => name).sort((a, b) => ((dmg[b] || 0) - (dmg[a] || 0)) || (topUse(b) - topUse(a))).slice(0, room);
    const why = recs.map(n => `${n}: ${all ? pct((dmg[n] || 0) / all, 0) + ' of your damage' : ''}${tops.length ? `, ${topUse(n)} of ${tops.length} top warlocks` : ''}`).join('; ');
    return { boss: f.name, used, recs, why, locks };
  }).filter(Boolean);
}
// Curse-cellen i Boss debuffs: én værdi pr. curse der bør være oppe – rød når en anbefalet mangler
function curseCell(r) {
  if (!r) return '<td class="muted">–</td>';
  const tip = `${r.locks} warlock${r.locks > 1 ? 's' : ''} → room for ${r.recs.length} curse${r.recs.length > 1 ? 's' : ''}. Used: ${r.used.map(u => `${u.name} ${pct(u.up, 0)} (${u.who.join(', ')})`).join(', ') || 'none'}. Best: ${r.why}.`;
  const used = r.used.slice(0, Math.max(r.recs.length, 1));
  const missing = r.recs.filter(n => !used.some(u => u.name === n));
  const parts = used.map(u => `<b class="${!r.recs.includes(u.name) ? 'bad-txt' : u.up >= 0.9 ? 'ok-txt' : 'warn-txt'}">${esc(shortCurse(u.name))} ${pct(u.up, 0)}</b>`);
  return `<td title="${esc(tip)}">${parts.join(' · ') || '<span class="bad-txt">nobody</span>'}${missing.length ? ` <span class="warn-txt small">→ ${missing.map(shortCurse).map(esc).join(' + ')}</span>` : ''}</td>`;
}

// ---------- Boss plan: kort og præcist hvem der gør hvad på bossen – til at forklare raidet før pull ----------
// Bygges ud fra hvem der er i raidet, hvilke debuffs der skal holdes oppe, det bedste curse-valg og sidste kill.
// Raid leaders kan skrive egne linjer (mekanikker, positioner) pr. boss – gemmes i Firebase under /bossPlans.
const BP = { notes: {}, edit: null };
async function bossNotesLoad(fights) {
  try { await Promise.all(fights.map(async ({ f }) => { if (BP.notes[f.enc] === undefined) BP.notes[f.enc] = (await firebase.database().ref('bossPlans/' + f.enc).once('value')).val() || null; })); }
  catch (e) { BP.err = /permission/i.test(e.message) ? 'perm' : e.message; }
}
const PLAN_ORDER = ['Warrior', 'Druid', 'Paladin', 'Hunter', 'Rogue', 'Shaman', 'Priest', 'Mage', 'Warlock'];
const DUTY_SHORT = { 'Sunder Armor': 'Sunder Armor (5 stacks)', 'Faerie Fire': 'Faerie Fire on the boss', "Hunter's Mark": "Hunter's Mark on the boss", 'Demoralizing Shout/Roar': 'Demoralizing Shout/Roar', 'Thunder Clap': 'Thunder Clap', 'Judgement of Wisdom': 'Judgement of Wisdom', 'Judgement of Light': 'Judgement of Light', 'Judgement of the Crusader': 'Judgement of the Crusader', 'Stormstrike': 'Stormstrike on cooldown', 'Insect Swarm': 'Insect Swarm on the boss', 'Shadow Weaving': 'keep Shadow Weaving up' };
function planFor(f, d, curse, st) {
  const ps = Object.entries(d.players), lines = [];
  const add = (cls, who, task, s) => { let l = lines.find(x => x.cls === cls); if (!l) lines.push(l = { cls, who: [], tasks: [] }); for (const n of who) if (!l.who.includes(n)) l.who.push(n); l.tasks.push({ task, s }); };
  if (curse && curse.recs.length) {
    const locks = ps.filter(([, p]) => p.cls === 'Warlock').map(([n]) => n);
    const wrong = curse.used.filter(x => !curse.recs.includes(x.name));
    curse.recs.forEach((n, i) => { const u = curse.used.find(x => x.name === n), other = wrong[i];
      add('Warlock', locks, n, u ? { ok: u.up >= 0.9, txt: pct(u.up, 0) } : { ok: false, txt: other ? `used ${shortCurse(other.name)}` : 'none last time' }); });
  }
  for (const x of RL_DUTIES) {
    const s = st.find(y => y.x === x && y.boss === f.name); if (!s) continue;
    const who = s.who.length ? s.who : s.can, byCls = {};
    for (const n of who) (byCls[d.players[n].cls] = byCls[d.players[n].cls] || []).push(n);
    for (const [cls, ns] of Object.entries(byCls)) add(cls, ns.slice(0, 3), DUTY_SHORT[x.name] || x.name, s.status === 'unknown' ? null : { ok: s.status === 'ok', txt: s.who.length ? pct(s.up, 0) : 'nobody last time' });
  }
  return lines.sort((a, b) => PLAN_ORDER.indexOf(a.cls) - PLAN_ORDER.indexOf(b.cls));
}
function planText(f, lines, note) {
  return [`**${shortBoss(f.name)}**`, ...lines.map(l => `${l.cls}s (${l.who.join(', ')}): ${l.tasks.map(t => t.task).join(', ')}`), ...(note ? note.split('\n').filter(Boolean) : [])].join('\n');
}
function rlBossPlan(fights, curses) {
  const st = rlDutyStatus(fights);
  const f0 = nxCur(fights);
  const { f, d } = f0;
  const lines = planFor(f, d, curses.find(c => c.boss === f.name), st);
  const note = BP.notes[f.enc] && BP.notes[f.enc].text;
  const tabs = nxTabs(fights, f0);
  const st1 = s => !s ? '' : s.ok ? ` <span class="ok-txt small">✓ ${esc(s.txt)}</span>` : ` <span class="bad-txt small">✗ ${esc(s.txt)}</span>`;
  const editing = BP.edit === f.enc;
  const noteHtml = BP.err === 'perm' ? '<p class="small muted">Own notes per boss need the <code>bossPlans</code> rule in Firebase.</p>'
    : editing ? `<form data-form="bossNote" data-enc="${f.enc}" class="bp-edit"><textarea name="text" rows="4" maxlength="1500" placeholder="One line per point – e.g. “Tank boss facing away, melee behind”, “Spread on Frost Nova”">${esc(note || '')}</textarea><div class="row" style="gap:8px"><span class="spacer"></span><a href="#" class="btn small ghost" data-bpedit="">Cancel</a><button class="btn small" type="submit">Save</button></div></form>`
    : `${note ? `<ul class="bp-notes">${note.split('\n').filter(Boolean).map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}<a href="#" class="small" data-bpedit="${f.enc}">✎ ${note ? 'Edit raid notes' : 'Add raid notes (mechanics, positions)'}</a>${BP.notes[f.enc] ? ` <span class="small muted">· ${esc(BP.notes[f.enc].by || '')}</span>` : ''}`;
  return `<div class="card bp"><div class="row wrap" style="gap:8px;align-items:center"><h3 style="margin:0">Boss plan</h3><span class="spacer"></span><button class="btn small" data-bpcopy="${f.id}">📋 Copy for Discord</button></div>
    <div class="row wrap" style="gap:6px;margin:8px 0">${tabs}</div>
    ${how('est', 'Who does what on the boss, from who is in the raid and what the best players keep up. ✓/✗ is how it went on your last kill.')}
    <ul class="bp-lines">${lines.map(l => `<li><b style="color:${CLASS_COLOR[l.cls] || 'inherit'}">${esc(l.cls)}s</b> <span class="muted small">${esc(l.who.join(', '))}</span> → ${l.tasks.map(t => `<b>${esc(t.task)}</b>${st1(t.s)}`).join(' · ')}</li>`).join('')}</ul>
    <div class="bp-own">${noteHtml}</div>
    <textarea hidden id="bp-text-${f.id}">${esc(planText(f, lines, note))}</textarea></div>`;
}
document.addEventListener('click', e => {
  const ed = e.target.closest('[data-bpedit]');
  if (ed) { e.preventDefault(); BP.edit = ed.dataset.bpedit ? +ed.dataset.bpedit : null; route(); return; }
  const cp = e.target.closest('[data-bpcopy]');
  if (cp) { e.preventDefault(); navigator.clipboard.writeText($('bp-text-' + cp.dataset.bpcopy).value).then(() => toast('Boss plan copied – paste it in Discord')); }
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-form="bossNote"]'); if (!f) return;
  e.preventDefault();
  const enc = f.dataset.enc, text = new FormData(f).get('text').trim();
  try { const v = text ? { text, by: RL.user.displayName || RL.user.email.split('@')[0], at: Date.now() } : null; await firebase.database().ref('bossPlans/' + enc).set(v); BP.notes[enc] = v; BP.edit = null; route(); }
  catch (err) { toast(/permission/i.test(err.message) ? 'Not allowed – the bossPlans rule is missing in Firebase' : err.message); }
});

// ---------- What to say on each boss: egne punkter pr. boss og hold, med forslag fra loggen ----------
// Gemmes i Firebase under /bossPlans/next/<hold>/<boss> (samme regel som Boss plan: kun ejeren og raid leaders)
const NX = { data: {}, enc: null, err: '', edit: null }; // edit: 'i:<id>' = gemt punkt, 't:<nr>' = forslag
// Et 40-mands raid med 20-mands bosser hører til det 20-mands hold, de fleste kommer fra – så hold A har én liste
const nxTeam = rep => {
  let t = rep.team; const names = Object.keys(rep.chars || {}), n = x => names.filter(y => x.roster.has(y)).length;
  if (t && t.cap === 40 && rep.kills.some(f => f.size === 20)) { const near = TEAMS.filter(x => x.cap === 20 && !x.pug).sort((a, b) => n(b) - n(a))[0]; if (near) t = near; }
  return String((t && t.name) || 'other').replace(/[^\w-]+/g, '_');
};
const nxRef = (rep, enc, id) => firebase.database().ref(['bossPlans/next', nxTeam(rep), enc, id].filter(Boolean).join('/'));
async function nextLoad(rep) {
  const t = nxTeam(rep); if (NX.data[t]) return;
  try { NX.data[t] = (await firebase.database().ref('bossPlans/next/' + t).once('value')).val() || {}; NX.err = ''; }
  catch (e) { NX.err = /permission/i.test(e.message) ? 'perm' : e.message; }
}
// Rækkefølge: fase først (0 = hele kampen), derefter den rækkefølge raid lederen har valgt
const nxOrd = x => x.ord || x.at || 0;
const nxSay = f => (f.size === 20 && BOSS_SAY[f.enc]) || { ph: [], say: [] };
const nxPhase = (p, f, short) => { const n = f && nxSay(f).ph[p - 1]; return !p ? 'Whole fight' : 'Phase ' + p + (n && !short ? ' – ' + n : ''); };
const nxStored = (rep, enc) => (NX.data[nxTeam(rep)] || {})[enc] || {};
// Listen = de faste fakta om bossen (s1, s2 …) med raid ledernes rettelser lagt over, plus deres egne punkter
const nxItems = (rep, f) => {
  const own = nxStored(rep, f.enc), used = new Set(Object.values(own).map(x => x.text));
  const facts = nxSay(f).say.map(([ph, text], i) => ['s' + (i + 1), { ph, text, ord: i + 1, ...own['s' + (i + 1)] }]).filter(([k, x]) => !x.hidden && (own[k] || !used.has(x.text)));
  return [...facts, ...Object.entries(own).filter(([k, x]) => !/^s\d+$/.test(k) && x.text)].sort((a, b) => (a[1].ph || 0) - (b[1].ph || 0) || nxOrd(a[1]) - nxOrd(b[1]));
};
// Bosserne i den rækkefølge, holdet dræbte dem i raid-ugen (onsdag til onsdag), også når ugen er delt over to aftener
const WEEK = 7 * 864e5, WEEK0 = Date.UTC(2026, 11, 9, 4);
const nxGroups = l => [...new Set(l.map(([, x]) => x.ph || 0))].map(p => [p, l.filter(([, x]) => (x.ph || 0) === p)]);
const inWeek = ({ f, rep }) => (((rep.start + f.startTime - WEEK0) % WEEK) + WEEK) % WEEK;
const nxBosses = rep => [...rep.kills.map(f => ({ f, rep })), ...otherBosses(rep)].sort((a, b) => inWeek(a) - inWeek(b));
const nxCur = all => all.find(x => x.f.enc === NX.enc) || all[0];
const nxTabs = (all, cur) => all.map(x => `<a href="#" class="chip ${x === cur ? 'on' : ''}" data-nxboss="${x.f.enc}">${esc(shortBoss(x.f.name))}</a>`).join('');
const nxBossText = (rep, f) => { const l = nxItems(rep, f); return l.length ? [`**${shortBoss(f.name)}**`, ...nxGroups(l).flatMap(([p, xs]) => [...(l.some(([, x]) => x.ph) ? [`__${nxPhase(p, f)}__`] : []), ...xs.map(([, x]) => '- ' + x.text)])].join('\n') : ''; };
const nxText = (rep, enc) => nxBosses(rep).filter(x => !enc || x.f.enc === enc).map(({ f }) => nxBossText(rep, f)).filter(Boolean).join('\n\n');
const nxEdit = (key, text) => `<li><form data-form="nxEdit" data-key="${esc(key)}" class="bp-edit"><textarea name="text" rows="3" maxlength="300" aria-label="Edit the text" required>${esc(text)}</textarea><div class="row" style="gap:8px"><span class="spacer"></span><button type="button" class="btn small ghost" data-nxedit="">Cancel</button><button class="btn small primary" type="submit">${key[0] === 't' ? 'Add' : 'Save'}</button></div></form></li>`;
async function rlNext(rep) {
  const all = nxBosses(rep), cur = nxCur(all); if (!cur) return '';
  NX.rep = rep; NX.cur = cur.f.enc; NX.f = cur.f;
  const [m, ref] = await Promise.all([getJson(`mech/${cur.rep.code}-${cur.f.id}.json`).catch(() => null), getJson(`mech/ref-${cur.f.enc}-${cur.f.size || 0}-${cur.f.diff || 0}.json`).catch(() => null)]);
  const say = nxSay(cur.f), items = nxItems(rep, cur.f), have = new Set(items.flatMap(([, x]) => [x.text, x.src]));
  const [cd, sun, sunRef] = await Promise.all([getJson(`fights/${cur.rep.code}-${cur.f.id}.json`).catch(() => null), ...sunFiles(cur.rep, cur.f)]);
  const tips = [...planTips(cur.rep, cur.f, m && m.v === 1 ? m : null, ref && ref.v === 1 ? ref : null), ...(cd ? sunTips({ f: cur.f, d: { ...cd, sun, sunRef } }) : [])].filter(t => !have.has(t.slice(0, 300))); NX.tips = tips;
  const pen = (key, what) => `<button class="btn small ghost" data-nxedit="${esc(key)}" title="${what}" aria-label="${what}">✎</button>`;
  const line = ([id, x], i, g) => NX.edit === 'i:' + id ? nxEdit('i:' + id, x.text) : `<li><span class="nx-move"><button data-nxmove="-1" data-id="${esc(id)}" ${i ? '' : 'disabled'} title="Move up" aria-label="Move up">▲</button><button data-nxmove="1" data-id="${esc(id)}" ${i < g.length - 1 ? '' : 'disabled'} title="Move down" aria-label="Move down">▼</button></span>
    <span class="nx-text">${esc(x.text)} <span class="muted small">${esc(x.by || '')}</span></span><select data-nxphase="${esc(id)}" aria-label="Phase">${[0, 1, 2, 3, 4, 5].map(p => `<option value="${p}" ${p === (x.ph || 0) ? 'selected' : ''}>${nxPhase(p, null, true)}</option>`).join('')}</select>${pen('i:' + id, 'Reword')}<button class="btn small ghost" data-nxdel="${esc(id)}" title="Remove" aria-label="Remove">✕</button></li>`;
  const phased = items.some(([, x]) => x.ph), gone = Object.entries(nxStored(rep, cur.f.enc)).filter(([, x]) => x.hidden).length;
  const list = items.length ? nxGroups(items).map(([p, g]) => `${phased ? `<h5 class="nx-ph">${esc(nxPhase(p, cur.f))}</h5>` : ''}<ul class="nx-list">${g.map(line).join('')}</ul>`).join('') : '<p class="muted">Nothing written for this boss yet. Write your own, or add a point from the right.</p>';
  // Højre side: jeres kill mod reference-killet (fx Unmuted), derefter hvad der bør gøres bedre
  const ok = m && m.v === 1 ? m : null, r = ref && ref.v === 1 ? ref : null, plan = planOf(cur.rep, cur.f);
  const went = x => x.int.reduce((a, y) => a + y.done, 0), dash = '<span class="muted">–</span>', dp = x => { const d = x && dispelTotal(x); return d == null ? dash : pct(d, 0); };
  const cmp = ok ? `<table class="cmp nx-cmp"><thead><tr><th></th><th class="num">You</th><th class="num">${r ? `<a href="https://forever.warcraftlogs.com/reports/${esc(r.code)}?fight=${r.fight}" target="_blank" rel="noopener">${esc(r.guild || 'Fast guild')} ↗</a>` : 'Fast guild'}</th></tr></thead><tbody>
      ${[['Kill time', x => clock(x.dur)], ['Deaths', x => x.dead.length], ['Debuffs dispelled', dp], ...(ok.int.length || (r && r.int.length) ? [['Casts not interrupted', went]] : [])].map(([t, fn]) => `<tr><td>${t}</td><td class="num"><b>${fn(ok)}</b></td><td class="num">${r ? fn(r) : dash}</td></tr>`).join('')}</tbody></table>
      <p class="small muted" style="margin:4px 0 10px">Some bosses had less health when they killed them, so kill time is not always a fair comparison.</p>` : '';
  const better = `<div class="nx-better"><h4>What went wrong, and what to do better <span class="muted">· ${when(cur.rep.start)}</span></h4>${cmp}${plan && plan.why ? `<p class="nx-why">${esc(plan.why)}</p>` : ''}
      ${tips.length ? `<h5 class="nx-ph">Do better next time</h5><ul class="nx-tips">${tips.map((t, i) => NX.edit === 't:' + i ? nxEdit('t:' + i, t.slice(0, 300)) : `<li><button class="btn small" data-nxtip="${i}" title="Add to what you say">+ Add</button> <span class="nx-text">${esc(t)}</span>${pen('t:' + i, 'Reword and add')}</li>`).join('')}</ul>` : `<p class="muted">${ok ? 'Nothing more stands out on this kill.' : ''}</p>`}${ok ? '' : '<p class="muted">No numbers from the log for this kill, so there is nothing to compare yet.</p>'}</div>`;
  return `<div class="card nx"><div class="row wrap" style="gap:8px;align-items:center"><h3 style="margin:0">What to say on each boss</h3><span class="spacer"></span><button class="btn small" data-nxcopy="${cur.f.enc}">📋 Copy this boss</button><button class="btn small ghost" data-nxcopy="all">Copy all</button></div>
    <p class="small muted" style="margin:6px 0 8px">Left: the facts to say before the pull. Right: how your last kill went and how it compares. Only raid leaders see this, and each team has its own list.</p>
    <div class="row wrap" style="gap:6px;margin-bottom:12px">${nxTabs(all, cur)}</div>
    ${NX.err ? `<p class="bad-txt">Could not load your own points${NX.err === 'perm' ? ' – the bossPlans rule is missing in Firebase' : ': ' + esc(NX.err)}.</p>` : ''}<div class="nx-cols"><div><h4>Say this before the pull <span class="muted">· ${esc(shortBoss(cur.f.name))}</span></h4>${list}
      <form data-form="nxAdd" class="nx-add"><input type="text" name="text" class="search" maxlength="300" placeholder="Write your own point" aria-label="New point" required><button class="btn small primary" type="submit">Add</button></form>
      <p class="small muted" style="margin:8px 0 0">Pick a phase to sort a point, ▲▼ moves it, ✎ rewords it.${gone ? ` <a href="#" data-nxrestore="1">Bring back ${gone} removed</a>.` : ''}${say.slug ? ` Facts from <a href="https://umbralmarket.com/forever/guides/hyjal-summit/${say.slug}" target="_blank" rel="noopener">Umbral Market's guide ↗</a>, checked against a second guide on 25 December. Times are approximate and can change with hotfixes.` : ''}</p></div>
      ${better}</div></div>`;
}
async function nxSave(id, v) {
  const rep = NX.rep, enc = NX.cur, t = nxTeam(rep);
  try {
    const ref = id ? nxRef(rep, enc, id) : nxRef(rep, enc).push();
    await ref.set(v);
    const b = (NX.data[t] = NX.data[t] || {})[enc] = (NX.data[t] || {})[enc] || {};
    if (v) b[ref.key] = v; else delete b[ref.key];
    NX.edit = null; route();
  } catch (e) { toast(/permission/i.test(e.message) ? 'Not allowed – only raid leaders can write here' : e.message); if (!NX.edit) route(); }
}
async function nxMove(id, dir) {
  const rep = NX.rep, enc = NX.cur, items = nxItems(rep, NX.f), a = items.find(([k]) => k === id); if (!a) return;
  const g = items.filter(([, x]) => (x.ph || 0) === (a[1].ph || 0)), i = g.indexOf(a), b = g[i + dir]; if (!b) return;
  const [oa, ob] = [nxOrd(b[1]), nxOrd(a[1])];
  try { await nxRef(rep, enc).update({ [`${a[0]}/ord`]: oa, [`${b[0]}/ord`]: oa === ob ? ob - dir : ob });
    const t = nxTeam(rep), all = (NX.data[t] = NX.data[t] || {}), own = (all[enc] = all[enc] || {}); own[a[0]] = { ...own[a[0]], ord: oa }; own[b[0]] = { ...own[b[0]], ord: oa === ob ? ob - dir : ob }; }
  catch (e) { toast(/permission/i.test(e.message) ? 'Not allowed – only raid leaders can write here' : e.message); }
  route();
}
document.addEventListener('change', e => {
  const id = e.target.dataset && e.target.dataset.nxphase; if (!id) return;
  nxSave(id, { ...nxOwn(id), ph: +e.target.value, ord: Date.now() }); // sidst i den nye fase
});
const nxOwn = id => nxStored(NX.rep, NX.cur)[id] || {}, nxMe = () => RL.user.displayName || RL.user.email.split('@')[0];
// src = forslaget punktet kom fra, så det ikke foreslås igen, når teksten er skrevet om
const nxNew = (text, src) => nxSave(null, { text: text.slice(0, 300), by: nxMe(), at: Date.now(), ...(src ? { src: src.slice(0, 300) } : {}) });
document.addEventListener('click', async e => {
  const on = k => e.target.closest(`[data-nx${k}]`); let x;
  if ((x = on('boss'))) {
    e.preventDefault(); NX.enc = +x.dataset.nxboss; NX.edit = null; BP.edit = null;
    // Begge kort følger den valgte boss: hold den klikkede knap samme sted på skærmen, når kortet over skifter højde
    const sel = `${x.closest('.nx') ? '.nx' : '.bp'} [data-nxboss="${NX.enc}"]`, y = x.getBoundingClientRect().top;
    await route(); const b = document.querySelector(sel); if (b) window.scrollBy(0, b.getBoundingClientRect().top - y);
  }
  else if ((x = on('tip'))) { x.disabled = true; NX.edit = null; nxNew(NX.tips[+x.dataset.nxtip]); }
  else if ((x = on('edit'))) { NX.edit = x.dataset.nxedit || null; await route(); const t = document.querySelector('[data-form="nxEdit"] textarea'); if (t) { t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); } }
  else if ((x = on('move'))) nxMove(x.dataset.id, +x.dataset.nxmove);
  else if ((x = on('del'))) { const id = x.dataset.nxdel; nxSave(id, /^s\d+$/.test(id) ? { hidden: true } : null); } // faste fakta skjules, så de kan hentes tilbage
  else if (on('restore')) { e.preventDefault(); for (const [k, v] of Object.entries(nxStored(NX.rep, NX.cur))) if (v.hidden) await nxSave(k, null); }
  else if ((x = on('copy'))) { const t = nxText(NX.rep, +x.dataset.nxcopy || 0); if (!t) toast('Nothing to copy yet'); else navigator.clipboard.writeText(t).then(() => toast(t.length > 2000 ? 'Copied – too long for one Discord message, so paste it in parts or copy one boss at a time' : 'Copied – paste it in Discord')); }
});
document.addEventListener('keydown', e => {
  const f = e.target.closest && e.target.closest('[data-form="nxEdit"]'); if (!f) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } else if (e.key === 'Escape') { NX.edit = null; route(); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form="nxAdd"], [data-form="nxEdit"]'); if (!f) return;
  e.preventDefault(); const t = new FormData(f).get('text').replace(/\s+/g, ' ').trim(); if (!t) return;
  if (f.dataset.form === 'nxAdd') return void nxNew(t);
  const [k, id] = [f.dataset.key[0], f.dataset.key.slice(2)];
  if (k === 't') nxNew(t, NX.tips[+id]); else nxSave(id, { ...nxOwn(id), text: t, by: nxMe(), at: nxOwn(id).at || Date.now() });
});
