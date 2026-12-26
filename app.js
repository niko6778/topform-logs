// Topform Raid Lab – søgning, spillerside, raid-side og router.
// Al data er færdige JSON-filer i data/, lavet af tools/fetch.mjs.

let IDX = { reports: [], updated: 0 }, PLAYERS = new Map();
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ð/g, 'd').replace(/ß/g, 'ss');
const when = t => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const link = o => esc('#' + new URLSearchParams(o));
const unitOf = k => (k.role === 'healers' ? 'HPS' : 'DPS');
// Loggene skriver nogle gange rank i navnet ("Vanish (Rank 2)"), andre gange ikke. Uden rank tælles det som én og samme spell.
const RANK_RE = /\s*\(Rank \d+\)$/i;
function dropRanks(j) {
  const fix = s => { for (const k of ['abil', 'casts', 'auras', 'debuffs']) for (const a of (s && s[k]) || []) if (a.name && RANK_RE.test(a.name)) a.name = a.name.replace(RANK_RE, ''); };
  if (j && j.players) for (const p of Object.values(j.players)) fix(p.s);
  if (j && j.tops) j.tops.forEach(fix);
  return j;
}
const cache = new Map();
const getJson = f => {
  if (!cache.has(f)) {
    const p = fetch(`data/${f}?t=${IDX.updated || Date.now()}`).then(r => (r.ok ? r.json() : null)).then(j => (/^(fights|tops|peers)\//.test(f) ? dropRanks(j) : j));
    p.catch(() => cache.delete(f));
    cache.set(f, p);
  }
  return cache.get(f);
};

function buildPlayers() {
  PLAYERS = new Map();
  for (const rep of IDX.reports) for (const [name, ch] of Object.entries(rep.chars || {})) for (const f of rep.kills) {
    const k = ch.k[f.id]; if (!k) continue;
    if (!PLAYERS.has(name)) PLAYERS.set(name, { name, cls: ch.cls, kills: [] });
    PLAYERS.get(name).kills.push({ ...k, rep, f });
  }
  for (const p of PLAYERS.values()) {
    p.kills.sort((a, b) => b.rep.start + b.f.startTime - a.rep.start - a.f.startTime);
    const ps = p.kills.filter(k => k.p != null).map(k => k.p);
    p.avg = ps.length ? mean(ps) : null; p.best = ps.length ? Math.max(...ps) : null;
    p.spec = p.kills[0].spec;
  }
}
// Hold: 40-mand, 20-mand A/B, 10-mand. Et raid hører til det hold, hvis spillere det deler flest af (fra ældst til nyest).
// Et 20-mands raid der fortsætter dagen efter, får samme hold, fordi det er de samme spillere.
let TEAMS = [], TEAM_CFG = [];
const nameKey = s => norm(s).replace(/[\s'’-]/g, '');
// To raids på samme tid med hver sine spillere kan ikke være samme hold
const repEnd = r => r.start + Math.max(0, ...r.kills.map(k => k.endTime));
const busy = (t, rep) => rep.kills.length > 0 && t.reps.some(r => r.kills.length && r.start < repEnd(rep) && rep.start < repEnd(r) && Object.keys(rep.chars || {}).filter(n => r.chars[n]).length < 4);
function buildTeams() {
  TEAMS = [];
  const sizeOf = r => Math.max(0, ...r.kills.map(k => k.size || 0)) || Object.keys(r.chars || {}).length;
  // Hold fra site/teams.json: kendes på deres raids, raid leaders og spillere (gælder ikke 40-mands raids, hvor alle er med)
  const named = TEAM_CFG.map(c => ({ cfg: c, name: c.name, leaders: c.leaders || [], keys: new Set([...(c.leaders || []), ...(c.players || [])].map(nameKey)), roster: new Set(), reps: [] }));
  // 5-mands dungeons kommer sidst og tæller ikke med i holdet, da folk går på tværs
  const five = r => sizeOf(r) <= 5;
  for (const rep of IDX.reports.slice().sort((a, b) => five(a) - five(b) || a.start - b.start)) {
    const size = sizeOf(rep), cap = size > 25 ? 40 : size > 12 ? 20 : 10;
    const names = Object.keys(rep.chars || {});
    // Pugs: én samlet gruppe, kun Topforms spillere er med i dataene
    if (rep.pug) { let pg = TEAMS.find(t => t.pug); if (!pg) TEAMS.push(pg = { name: 'Pugs', pug: true, cap: 0, roster: new Set(), reps: [], leaders: [] }); names.forEach(n => pg.roster.add(n)); pg.reps.push(rep); rep.team = pg; continue; }
    let best = named.find(t => (t.cfg.reports || []).includes(rep.code));
    if (!best) {
      const hits = named.filter(t => (t.cfg.size || 20) === cap).map(t => ({ t, n: names.filter(n => t.keys.has(nameKey(n))).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
      if (hits.length) best = hits[0].t;
    }
    if (best) { best.cap = best.cap || cap; if (!TEAMS.includes(best)) TEAMS.push(best); }
    else {
      let bestShare = 0;
      for (const t of TEAMS.filter(t => t.cap === cap && !busy(t, rep))) {
        const share = names.filter(n => t.roster.has(n)).length / Math.max(1, Math.min(names.length, t.roster.size));
        if (share > bestShare) { best = t; bestShare = share; }
      }
      if (!best || bestShare < 0.4) TEAMS.push(best = { cap, roster: new Set(), reps: [], leaders: [] });
    }
    if (!five(rep) || !best.roster.size) names.forEach(n => best.roster.add(n));
    best.reps.push(rep); rep.team = best;
  }
  // Navne: 20-mand får bogstaver (A, B fra teams.json, ellers C, D …). 10-mand får bogstavet fra det 20-mands hold,
  // de fleste spillere kommer fra, dobbelt (AA, BB), ellers et nyt dobbelt bogstav (CC, DD …). 40-mand hedder bare 40-man.
  const used = new Set(TEAMS.filter(t => t.cfg).map(t => t.name.replace(/^Team\s+/i, '').charAt(0).toUpperCase()));
  let li = 0;
  const nextLetter = () => { let L; do { L = String.fromCharCode(65 + li++); } while (used.has(L)); used.add(L); return L; };
  const taken = new Set(TEAMS.filter(t => t.cfg).map(t => t.name));
  const unique = n => { let x = n, i = 2; while (taken.has(x)) x = `${n} ${i++}`; taken.add(x); return x; };
  const forty = TEAMS.filter(t => t.cap === 40);
  forty.forEach((t, i) => { t.name = unique('40-man' + (forty.length > 1 ? ' ' + (i + 1) : '')); });
  for (const t of TEAMS.filter(t => t.cap === 20 && !t.cfg)) t.name = unique('Team ' + nextLetter());
  const twenty = TEAMS.filter(t => t.cap === 20);
  for (const t of TEAMS.filter(t => t.cap === 10 && !t.cfg)) {
    const share = p => [...t.roster].filter(n => p.roster.has(n)).length / Math.max(1, t.roster.size);
    const parent = twenty.map(p => ({ p, s: share(p) })).sort((a, b) => b.s - a.s)[0];
    const L = parent && parent.s >= 0.5 ? parent.p.name.replace(/^Team\s+/i, '').charAt(0).toUpperCase() : nextLetter();
    t.parent = parent && parent.s >= 0.5 ? parent.p.name : null;
    t.name = unique(`Team ${L}${L}`);
  }
  // Raid leaders med deres rigtige navne fra loggene
  for (const t of TEAMS) t.leaders = (t.leaders || []).map(l => [...t.roster].find(n => nameKey(n) === nameKey(l)) || l);
  TEAMS.forEach(t => { t.reps.sort((a, b) => b.start - a.start); t.last = t.reps[0].start; });
  TEAMS.sort((a, b) => b.cap - a.cap || a.name.length - b.name.length || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)); // ikke localeCompare: på dansk er "AA" = "Å"
}
const nameTag = p => `<span class="cls-dot" style="--cls:${CLASS_COLOR[p.cls] || '#888'}"></span><b>${esc(p.name)}</b> <span class="muted small">${esc(p.spec || '')} ${esc(p.cls || '')}</span>`;
const parse = v => `<b style="color:${parseColor(v)}">${v == null ? '–' : Math.floor(v)}</b>`;

// ---------- Søgning ----------
function search(q) {
  const n = norm(q.trim()); if (!n) return [];
  return [...PLAYERS.values()].map(p => ({ p, at: norm(p.name).indexOf(n) })).filter(x => x.at >= 0)
    .sort((a, b) => (a.at > 0) - (b.at > 0) || a.p.name.length - b.p.name.length || a.p.name.localeCompare(b.p.name)).slice(0, 8).map(x => x.p);
}
function wireSearch(form) {
  const input = form.querySelector('.search'), box = form.querySelector('.hits');
  let hits = [], sel = 0;
  const draw = () => {
    hits = search(input.value); sel = Math.min(sel, Math.max(0, hits.length - 1));
    box.hidden = !input.value.trim();
    box.innerHTML = hits.length ? hits.map((p, i) => `<a class="${i === sel ? 'sel' : ''}" href="${link({ p: p.name })}">${nameTag(p)}<span class="spacer"></span>${parse(p.avg)}</a>`).join('')
      : `<p class="small muted">No raider called “${esc(input.value.trim())}” in Topform's logs.</p>`;
  };
  input.addEventListener('input', () => { sel = 0; draw(); });
  input.addEventListener('focus', draw);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, Math.min(hits.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1))); draw(); }
    if (e.key === 'Escape') box.hidden = true;
  });
  form.addEventListener('submit', e => {
    e.preventDefault(); draw();
    if (hits[sel]) { location.hash = new URLSearchParams({ p: hits[sel].name }); input.value = ''; box.hidden = true; input.blur(); }
  });
  form.addEventListener('focusout', () => setTimeout(() => { if (!form.contains(document.activeElement)) box.hidden = true; }, 150));
  box.addEventListener('click', e => { if (e.target.closest('a')) { input.value = ''; box.hidden = true; } });
}

// ---------- Sider ----------
const LIVE = 6 * 3600e3;
const raidLine = r => `<a class="line" href="${link({ r: r.code })}"><b>${esc(r.zone || r.title)}</b>${Date.now() - r.start < LIVE ? ' <span class="pill info">live</span>' : ''}<span class="muted small">${when(r.start)} · ${r.kills.length} ${r.kills.length === 1 ? 'boss' : 'bosses'}${r.wipes ? `, ${r.wipes} wipes` : ''}</span><span class="spacer"></span><span class="muted small">${r.pug ? 'Topform: ' + esc(Object.keys(r.chars || {}).join(', ')) : esc(r.title)}</span></a>`;
function viewHome() {
  const mine = PLAYERS.get(localStorage.getItem('topform.me'));
  return `<div class="hero"><img class="hero-logo" src="logo.png" alt="Topform" width="112" height="112">
      <h1><span class="tf">Topform</span> Raid Lab</h1>
      <p class="muted">Find your character and see how you did on every boss – compared with players at your level and the best in the world.</p>
      <form class="big-search"><input type="text" class="search" placeholder="Character name" aria-label="Character name" autocomplete="off"><div class="hits" hidden></div></form>
      ${mine ? `<p>Last time: <a href="${link({ p: mine.name })}">${esc(mine.name)}</a></p>` : ''}
    </div>
    <div class="features">
      <a class="feature" href="#g=1"><b>📖 Class guides</b><span>What the world's best do on every boss: spell priority, debuffs, trinkets, consumables and opener.</span></a>
      <a class="feature" href="#rl=1"><b>🔒 Raid Leader overblik</b><span>For raid leaders: consumables, enchants, boss debuffs and deaths across the whole raid.</span></a>
    </div>
    ${IDX.reports.length ? teamSections(t => `<div class="card"><div class="row"><h3>${esc(t.name)}</h3><span class="muted small">${t.pug ? 'raids with other guilds · ' : /^\d/.test(t.name) ? '' : t.cap + '-man · '}${t.reps.length} raid${t.reps.length > 1 ? 's' : ''} · ${t.roster.size} ${t.pug ? 'Topform raiders' : 'raiders'}${t.parent ? ` · mostly from ${esc(t.parent)}` : ''}${t.leaders.length ? ` · raid leaders: ${t.leaders.map(n => PLAYERS.has(n) ? `<a href="${link({ p: n })}">${esc(n)}</a>` : esc(n)).join(', ')}` : ''}</span></div>
        ${t.reps.slice(0, 8).map(raidLine).join('')}
        ${t.reps.length > 8 ? `<details><summary class="small muted">Older raids (${t.reps.length - 8})</summary>${t.reps.slice(8).map(raidLine).join('')}</details>` : ''}</div>`)
      : `<div class="card"><p class="empty">No raids here yet. They show up within an hour or two of the log being posted in #logs on Discord.</p></div>`}
    ${IDX.updated ? `<p class="small muted" style="text-align:center">Last updated ${new Date(IDX.updated).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p>` : ''}`;
}

function viewRaider(p) {
  localStorage.setItem('topform.me', p.name);
  const groups = [];
  for (const k of p.kills) { let g = groups.find(x => x.rep === k.rep); if (!g) groups.push(g = { rep: k.rep, kills: [] }); g.kills.push(k); }
  const parsed = p.kills.filter(k => k.p != null).slice().reverse(); // ældst først
  const half = Math.floor(parsed.length / 2);
  const early = half >= 2 ? mean(parsed.slice(0, half).map(k => k.p)) : null, late = half >= 2 ? mean(parsed.slice(half).map(k => k.p)) : null;
  const teams = [...new Set(p.kills.map(k => k.rep.team && k.rep.team.name).filter(Boolean))];
  return `<div class="row head-row"><div><h2 style="color:${CLASS_COLOR[p.cls] || 'inherit'}">${esc(p.name)}</h2><div class="muted small">${esc(p.spec || '')} ${esc(p.cls || '')}${teams.length ? ' · ' + teams.map(esc).join(', ') : ''}</div></div><span class="spacer"></span><button class="btn small" data-act="share">🔗 Share</button></div>
    <div class="stats">
      <div class="stat"><div class="label">Average parse</div><div class="stat-v">${parse(p.avg)}</div></div>
      <div class="stat"><div class="label">Best parse</div><div class="stat-v">${parse(p.best)}</div></div>
      <div class="stat"><div class="label">Boss kills</div><div class="stat-v">${p.kills.length}</div></div>
      ${late != null ? `<div class="stat"><div class="label">Trend</div><div class="stat-v"><b class="${late >= early ? 'ok-txt' : 'bad-txt'}">${late >= early ? '▲' : '▼'} ${Math.abs(late - early).toFixed(0)}</b></div><div class="small muted">latest half vs first half</div></div>` : ''}
    </div>
    ${progressCard(p, parsed)}
    <div id="tips"></div>
    ${groups.map(g => `<div class="card"><div class="row"><h3>${esc(g.rep.zone || g.rep.title)}</h3><span class="muted small">${when(g.rep.start)}${g.rep.team ? ' · ' + esc(g.rep.team.name) : ''}</span><span class="spacer"></span><a class="small" href="${link({ r: g.rep.code })}">Whole raid</a></div>
      ${g.kills.slice().reverse().map(k => `<a class="line" href="${link({ p: p.name, r: g.rep.code, f: k.f.id })}"><span class="pnum">${parse(k.p)}</span><b>${esc(k.f.name)}</b><span class="muted small">${esc(k.spec || '')}${k.r ? ` · #${k.r.toLocaleString('en-US')} in the world` : ''}</span><span class="spacer"></span><span class="num">${fmt(k.a)} <span class="muted small">${unitOf(k)}</span></span></a>`).join('')}</div>`).join('')}
    <p class="small muted">The number first on each line is the parse: how many percent of players of the same spec you beat. Click a boss to see what to improve.</p>`;
}

// Kurve over parses (ældst til venstre) med glidende gennemsnit, og fremgang pr. boss
function progressCard(p, parsed) {
  if (parsed.length < 2) return '';
  const W = 640, H = 170, L = 30, R = 10, T = 10, B = 24;
  const x = i => L + (parsed.length === 1 ? 0 : i / (parsed.length - 1) * (W - L - R)), y = v => T + (100 - v) / 100 * (H - T - B);
  const avg = parsed.map((_, i) => mean(parsed.slice(Math.max(0, i - 4), i + 1).map(k => k.p)));
  const nights = [];
  parsed.forEach((k, i) => { if (!i || k.rep !== parsed[i - 1].rep) nights.push(i); });
  const svg = `<svg viewBox="0 0 ${W} ${H}" class="curve" role="img" aria-label="Parse per kill over time">
    ${[0, 25, 50, 75, 100].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    ${nights.map(i => `<line x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}" class="night"/><text x="${x(i) + 3}" y="${H - 8}">${esc(when(parsed[i].rep.start))}</text>`).join('')}
    <polyline class="avg" points="${avg.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
    ${parsed.map((k, i) => `<a href="${link({ p: p.name, r: k.rep.code, f: k.f.id })}"><circle cx="${x(i)}" cy="${y(k.p)}" r="4.5" fill="${parseColor(k.p)}"><title>${esc(k.f.name)} – ${Math.floor(k.p)} (${esc(when(k.rep.start))})</title></circle></a>`).join('')}
  </svg>`;
  const bosses = new Map();
  for (const k of parsed) (bosses.get(k.f.enc) || bosses.set(k.f.enc, []).get(k.f.enc)).push(k);
  const rows = [...bosses.values()].filter(ks => ks.length);
  return `<div class="card"><h3>Progress</h3>${how("exact", "Parses are exact from Warcraft Logs. Few kills make the trend line jumpy.")}<p class="small muted" style="margin:2px 0 8px">Every kill, oldest to the left. The line is the average of your last 5 kills. Click a dot to open that fight.</p>${svg}
    <div class="table-wrap"><table><thead><tr><th>Boss</th><th class="num">Kills</th><th class="num">First</th><th class="num">Latest</th><th class="num">Best</th><th class="num">Change</th><th class="num">${unitOf(rows[0][0])} first → latest</th></tr></thead><tbody>
    ${rows.map(ks => { const a = ks[0], z = ks[ks.length - 1], best = Math.max(...ks.map(k => k.p));
      return `<tr><td>${esc(a.f.name)}</td><td class="num">${ks.length}</td><td class="num">${parse(a.p)}</td><td class="num">${parse(z.p)}</td><td class="num">${parse(best)}</td>
        <td class="num">${ks.length > 1 ? `<b class="${z.p >= a.p ? 'ok-txt' : 'bad-txt'}">${z.p >= a.p ? '+' : '−'}${Math.abs(z.p - a.p).toFixed(0)}</b>` : '<span class="muted">–</span>'}</td>
        <td class="num">${fmt(a.a)} → ${fmt(z.a)}</td></tr>`; }).join('')}</tbody></table></div></div>`;
}

// Generelle råd: kør coachen på de seneste kills og vis det, der går igen
async function fillTips(p, my) {
  const box = $('tips'); if (!box) return;
  const recent = p.kills.slice(0, 8);
  box.innerHTML = '<div class="card"><h3>How to get better</h3><p class="muted small">Reading your latest fights…</p></div>';
  const res = await Promise.all(recent.map(async k => {
    const data = await getJson(`fights/${k.rep.code}-${k.f.id}.json`).catch(() => null);
    const raw = data && data.players[p.name]; if (!raw) return null;
    const d = { ...raw, ...fixSpec(raw) }; // bear-tank der står som Feral
    const [pe, w] = await Promise.all([getJson(`peers/${topKey(k.f, d)}-b${band(k)}.json`).catch(() => null), getJson(`tops/${topKey(k.f, d)}.json`).catch(() => null)]);
    const pick = [pe, w].find(f => f && f.v === 2 && f.tops && f.tops.length);
    const me = unpack(d.s, { died: diedIn(data, p.name), cls: d.cls });
    return { k, d, me, raid: raidMates(data, p.name), tops: pick ? dropDead(pick.tops.map(x => unpack(x, { cls: d.cls }))) : [] };
  }));
  if (my !== seq) return;
  // Kills hvor man lå død det meste af tiden, siger intet om rotationen
  const got = res.filter(Boolean), compared = got.filter(r => r.tops.length && !tooShort(r.me)), skipped = got.filter(r => tooShort(r.me));
  if (!got.length) { box.innerHTML = ''; return; }
  const tips = new Map();
  for (const r of compared) for (const a of coach(r.me, r.tops, { unit: unitOf(r.k), role: r.d.role, raid: r.raid, raidBuffs: RAID_BUFF_RE, cds: cooldownRows(r.me, r.tops, got.filter(x => x !== r).map(x => x.me)), pauses: sharedPauses(r.me, r.tops, r.raid, r.d.role === 'healers') })) {
    const t = tips.get(a.title) || tips.set(a.title, { ...a, n: 0, value: 0, fights: [] }).get(a.title);
    t.n++; t.value += a.value || 0; t.fights.push(r.k);
  }
  const list = [...tips.values()].filter(t => t.n >= Math.min(2, compared.length)).sort((a, b) => b.n - a.n || b.value - a.value).slice(0, 8);
  // Gear: fra det nyeste kill
  const latest = got[0], gearTodo = latest.tops.length ? compareGear(latest.me, latest.tops).filter(r => r.todo) : [];
  const ilvls = got.map(r => r.me.gear && r.me.gear.ilvl).filter(Boolean);
  const act = got.map(r => r.me.activePct).filter(x => x != null);
  box.innerHTML = `<div class="card"><h3>How to get better</h3>${how("est", "Tips that come back in several of your latest fights. Worked out from the log, so check they fit your job in the raid.")}
    ${compared.length ? `<p class="small muted" style="margin:2px 0 8px">Things that come up again and again in your last ${compared.length} compared kill${compared.length === 1 ? '' : 's'}, against players at your level (or the world top when those are not fetched yet).</p>` : ''}
    ${skipped.length ? `<p class="small"><span class="pill warn">not counted</span> ${skipped.map(r => esc(r.k.f.name)).join(', ')} – you were dead most of the fight.</p>` : ''}
    ${list.length ? `<ol class="coach">${list.map(t => `<li class="k-${t.kind}">${t.icon ? abilityIcon(t) : '<span class="ab-icon k-dot"></span>'}<div><b>${esc(t.title)}</b>
      <p>In ${t.n} of ${compared.length} fights (${[...new Set(t.fights.map(k => k.f.name))].slice(0, 3).map(esc).join(', ')}). Example: ${esc(tips.get(t.title).text)}</p></div>
      ${t.value > 0 ? `<span class="gain">+${fmt(t.value / t.n)} ${unitOf(t.fights[0])}</span>` : '<span></span>'}</li>`).join('')}</ol>`
      : compared.length ? '<p class="ok-txt">No repeated problems – your fights look like theirs. Check each boss for the small things.</p>' : '<p class="muted">The players to compare with are still being fetched. Check back in an hour or two.</p>'}
    ${gearTodo.length ? `<h4>Gear (from your latest kill)</h4><ul class="hit">${gearTodo.map(r => `<li><b>${esc(r.name)}:</b> ${esc(r.todo)}</li>`).join('')}</ul>` : ''}
    ${ilvls.length > 1 || act.length > 1 ? `<p class="small muted">${ilvls.length > 1 ? `Item level: ${fmt1(ilvls[ilvls.length - 1])} → ${fmt1(ilvls[0])}. ` : ''}${act.length > 1 ? `Active time, average: ${pct(mean(act))}.` : ''}</p>` : ''}
  </div>`;
}

function viewRaid(rep) {
  const order = { tanks: 0, healers: 1, dps: 2 }, title = ['Tanks', 'Healers', 'Damage'];
  const rows = Object.entries(rep.chars).map(([name, ch]) => {
    const ks = rep.kills.map(f => ch.k[f.id]), got = ks.filter(Boolean), ps = got.filter(k => k.p != null).map(k => k.p);
    return { name, cls: ch.cls, spec: got[0] && got[0].spec, role: got.length ? order[got[0].role] : 2, ks, n: got.length, avg: ps.length ? mean(ps) : null };
  }).filter(r => r.n).sort((a, b) => a.role - b.role || (b.avg ?? -1) - (a.avg ?? -1));
  let last = -1;
  return `<div class="row head-row"><div><h2>${esc(rep.zone || rep.title)}${rep.pug ? ' <span class="pill info">pug – only Topform players shown</span>' : ''}</h2><div class="muted small">${when(rep.start)} · ${rep.kills.length} kills, ${rep.wipes} wipes · <a href="https://${esc(rep.host)}/reports/${esc(rep.code)}" target="_blank" rel="noopener">Warcraft Logs ↗</a></div></div><span class="spacer"></span><button class="btn small" data-act="share">🔗 Share</button></div>
    <div class="card table-wrap">${rows.length ? `<table class="raid-table"><thead><tr><th>Raider</th><th class="num">Avg</th>${rep.kills.map(f => `<th class="num" title="${esc(f.name)}">${esc(f.name.length > 14 ? f.name.slice(0, 13) + '…' : f.name)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r => { const head = r.role !== last ? `<tr class="group"><td colspan="${2 + rep.kills.length}">${title[r.role]}</td></tr>` : ''; last = r.role;
        return head + `<tr><td><a class="plain" href="${link({ p: r.name })}">${nameTag(r)}</a></td><td class="num">${parse(r.avg)}</td>${r.ks.map((k, i) => `<td class="num">${k ? `<a class="parse" href="${link({ p: r.name, r: rep.code, f: rep.kills[i].id })}">${parse(k.p)}</a>` : ''}</td>`).join('')}</tr>`; }).join('')}
      </tbody></table>` : '<p class="empty">No boss kills in this raid.</p>'}</div>
    <div id="raidplan"></div><div id="raidcmp"></div>`;
}

// Skal være magen til topKey i tools/fetch.mjs
const topKey = (f, p) => `${f.enc}-${f.size || 0}-${f.diff || 0}-${p.cls}-${p.spec}-${p.role === 'healers' ? 'hps' : 'dps'}`.replace(/[^\w-]/g, '');
// Miss % regnes om her, så data hentet før rettelsen 11/12 også bliver rigtige
const fixMiss = a => ({ ...a, missPct: a.misses ? a.misses / Math.max(a.uses || 0, a.hits + a.misses, 1) : 0 });
// opt: { died: [sekunder], cls } – tiden som død klippes ud (insight.js), så den ikke tæller som dårlig rotation
const unpack = (raw, opt = {}) => {
  const s = mergeRanks({ ...raw, abil: (raw.abil || []).map(fixMiss) }); // én række pr. spell, uanset rank
  // Navne til tidslinjen: fra spellerne og casts i samme fight
  const names = new Map(Object.entries(s.names || {}).map(([id, [name, icon]]) => [+id, { name, icon }]));
  for (const a of [...(s.casts || []), ...(s.abil || [])]) if (a.id != null && !names.has(a.id)) names.set(a.id, { name: a.name.replace(/ \(.*\)$/, ''), icon: a.icon });
  const gear = s.gear && s.gear.items ? s.gear : { items: [], ilvl: s.gear && s.gear.ilvl, missingEnchant: (s.gear && s.gear.missingEnchant) || [], trinkets: [] };
  return { ...aliveView(s, lifeOf(s, opt)), gear, events: (s.ev || []).map(([timestamp, abilityGameID]) => ({ timestamp, abilityGameID })), abilityById: names };
};
// Hvornår døde en spiller i kampen? Fra raidets dødsliste (undefined = ukendt, så gættes der ud fra casts)
const diedIn = (data, name) => { const p = data.players[name]; return data.raid && data.raid.deaths ? data.raid.deaths.filter(x => x.n === name).map(x => x.t) : p && p.s.died; };
// Resten af raidet i samme kamp, med hvem der lå døde hvornår
const raidMates = (data, name) => Object.entries(data.players).filter(([n]) => n !== name).map(([n, x]) => ({ ...x.s, role: x.role, cls: x.cls, spec: x.spec, evFull: x.s.ev || [], life: lifeOf(x.s, { died: diedIn(data, n), cls: x.cls }) }));
const band = k => Math.min(9, Math.floor(((k && k.p) || 0) / 10)); // samme som i tools/fetch.mjs

let hitP = null;
const getHit = () => (hitP = hitP || fetch('hit.json').then(r => (r.ok ? r.json() : null)).catch(() => null));
async function viewBoss(p, rep, f, group) {
  const data = await getJson(`fights/${rep.code}-${f.id}.json`);
  const raw = data && data.players[p.name];
  const d = raw && { ...raw, ...fixSpec(raw) }; // bear-tank der står som Feral sammenlignes med Guardian-tanks
  if (!d) return `<a class="btn small ghost" href="${link({ p: p.name })}">← ${esc(p.name)}</a><div class="card"><p class="empty">This fight is not analysed yet. It is usually ready within an hour or two.</p></div>`;
  const mine = p.kills.filter(k => k.rep === rep).reverse();
  const k = mine.find(x => x.f === f);
  const [w, pe, deep] = await Promise.all([getJson(`tops/${topKey(f, d)}.json`), getJson(`peers/${topKey(f, d)}-b${band(k)}.json`), getJson(`deep/${rep.code}-${f.id}.json`).catch(() => null)]);
  const dropped = {};
  const others = (file, g) => {
    const all = ((file && file.v === 2 && file.tops) || []).filter(x => !(x.code === rep.code && x.actor.name === p.name)).map(x => unpack(x, { cls: d.cls })), ok = dropDead(all);
    dropped[g] = all.length - ok.length; return ok;
  };
  // Dine andre kills samme aften: bruges til at se, om crits og misses var held
  const night = (await Promise.all(rep.kills.filter(x => x.id !== f.id).map(x => getJson(`fights/${rep.code}-${x.id}.json`).catch(() => null))))
    .map(x => x && x.players[p.name]).filter(x => x && x.spec === raw.spec).map(x => mergeRanks({ ...x.s, abil: (x.s.abil || []).map(fixMiss) }));
  if (!HIT) HIT = await getHit();
  // Fra deep/: præcise talenter og enchants, bossens liv og debuffs fra hele raidet
  const me = unpack(d.s, { died: diedIn(data, p.name), cls: d.cls });
  if (deep) { me.pull = deep.ci && deep.ci[p.name]; me.hp = deep.hp; me.hpB = deep.bosses; me.deb = deep.deb; }
  if (!TALENTS) TALENTS = await fetch('data/sim/talents.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  return viewPlayer({ code: rep.code, host: rep.host, kills: mine.map(x => x.f) }, {
    actor: { id: d.id, name: p.name }, det: { icon: d.icon }, spec: d.spec, cls: d.cls, role: d.role, me, deep, night, dropped,
    groups: { peers: others(pe, 'peers'), world: others(w, 'world') }, group, edge: !!(pe && pe.edge), raid: raidMates(data, p.name),
    parse: k, fight: { ...f, startTime: 0, endTime: f.endTime - f.startTime } });
}

// Del-knap: telefonens del-menu, ellers kopiér linket
async function share() {
  const url = location.href;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: document.title, url }); return; }
    await navigator.clipboard.writeText(url);
    toast('Link copied – paste it in Discord');
  } catch (e) { if (e && e.name !== 'AbortError') prompt('Copy this link:', url); }
}

// ---------- Router ----------
let seq = 0, lastHash = '';
async function route() {
  const my = ++seq, h = new URLSearchParams(location.hash.slice(1)), v = $('view');
  const rep = IDX.reports.find(r => r.code === h.get('r')), p = PLAYERS.get(h.get('p')), f = rep && rep.kills.find(x => x.id === +h.get('f'));
  let html, after = null;
  try {
    if (h.get('rl')) html = await viewRL(h);
    else if (h.get('notes')) html = await viewNotes(h);
    else if (h.get('g')) html = await viewGuide(h);
    else if (p && f) { if (!v.querySelector('.seg')) v.innerHTML = '<p class="empty">Loading…</p>'; html = await viewBoss(p, rep, f, h.get('c')); }
    else if (p) { html = viewRaider(p); after = () => fillTips(p, my); }
    else if (rep) { html = viewRaid(rep); after = () => fillRaidCompare(rep, +h.get('b'), my); }
    else html = (h.get('p') ? `<p class="empty">No raider called “${esc(h.get('p'))}” in Topform's logs.</p>` : '') + viewHome();
  } catch (e) { console.error(e); html = '<p class="empty">Could not load this page. Check your connection and reload.</p>'; }
  if (my !== seq) return;
  const sameBoss = location.hash.replace(/&?[cb]=\w+/, '') === lastHash.replace(/&?[cb]=\w+/, '');
  v.innerHTML = html; if (!sameBoss) window.scrollTo(0, 0);
  if (after) after();
  lastHash = location.hash;
  document.title = p ? `${p.name} · Topform Raid Lab` : h.get('g') ? 'Class guides · Topform Raid Lab' : h.get('rl') ? 'Raid Leader overblik · Topform Raid Lab' : h.get('notes') ? 'Notes · Topform Raid Lab' : 'Topform Raid Lab';
  const tab = h.get('rl') ? 'rl' : h.get('notes') ? 'notes' : h.get('g') ? 'g' : 'home';
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  const big = v.querySelector('.big-search');
  $('top-search').hidden = !!big;
  if (big) wireSearch(big);
  try { window.$WowheadPower && window.$WowheadPower.refreshLinks(); } catch { /* ignorer */ }
}
window.addEventListener('hashchange', route);
document.addEventListener('click', e => {
  const mb = e.target.closest("[data-mboss]");
  if (mb && !e.ctrlKey && !e.metaKey) { e.preventDefault(); pickRaidBoss(mb.dataset.mboss); return; }
  const g = e.target.closest('[data-group]');
  if (g && !g.disabled) { e.preventDefault(); const h = new URLSearchParams(location.hash.slice(1)); h.set('c', g.dataset.group); location.hash = h; return; }
  const z = e.target.closest('[data-tlzoom]');
  const pt = e.target.closest('[data-ptab]');
  if (pt) { e.preventDefault(); showPtab(pt.dataset.ptab, true); return; }
  if (z && TL) { TL.zoom = +z.dataset.tlzoom; $('timeline').innerHTML = timelineInner(); return; }
  if (e.target.closest('[data-act="rlSignIn"]')) { e.preventDefault(); rlSignIn(); return; }
  if (e.target.closest('[data-act="rlSignOut"]')) { e.preventDefault(); firebase.auth().signOut(); return; }
  if (e.target.closest('[data-act="share"]')) { e.preventDefault(); share(); }
});
document.addEventListener('change', e => { if (e.target.dataset.change === 'tlwho' && TL) { TL.who = +e.target.value; $('timeline').innerHTML = timelineInner(); return; } if (e.target.dataset.change === "pickRaidBoss") { pickRaidBoss(e.target.value); return; } if (e.target.dataset.change === 'pickFight') { const h = new URLSearchParams(location.hash.slice(1)); h.set('f', e.target.value); location.hash = h; } });
$('theme').addEventListener('click', () => { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('topform.theme', r.dataset.theme); });
document.documentElement.dataset.theme = localStorage.getItem('topform.theme') || 'dark';
wireSearch($('top-search'));
Promise.all([getJson('index.json'), fetch('teams.json?t=' + Date.now()).then(r => (r.ok ? r.json() : {})).catch(() => ({}))]).then(([i, t]) => { if (i) IDX = i; TEAM_CFG = (t && t.teams) || []; buildPlayers(); buildTeams(); return route(); }).catch(() => { $('view').innerHTML = '<p class="empty">Could not load the raids. Reload the page to try again.</p>'; });

// Raid-siden: strats mod de hurtigste guilds på den valgte boss
// Skift boss uden at tegne hele siden om, så man ikke mister sin plads
function pickRaidBoss(id) {
  const h = new URLSearchParams(location.hash.slice(1)), rep = IDX.reports.find(r => r.code === h.get("r")); if (!rep) return;
  h.set("b", id); history.replaceState(null, "", "#" + h); lastHash = location.hash; fillRaidCompare(rep, +id, seq);
}
async function fillRaidCompare(rep, bossId, my) {
  const box = $('raidcmp'); if (!box || !rep.kills.length || rep.pug) return;
  const f = rep.kills.find(k => k.id === bossId) || rep.kills[rep.kills.length - 1];
  planCard(rep, f).then(html => { if (my === seq && $("raidplan") && box.dataset.b === String(f.id)) { const first = !$("raidplan").innerHTML; $("raidplan").innerHTML = html; if (first && bossId) $("plan").scrollIntoView(); } }).catch(e => console.error(e));
  box.dataset.b = f.id;
  const [fight, file] = await Promise.all([getJson(`fights/${rep.code}-${f.id}.json`).catch(() => null), getJson(`raids/${f.enc}-${f.size || 0}-${f.diff || 0}.json`).catch(() => null)]);
  if (my !== seq || box.dataset.b !== String(f.id)) return;
  box.innerHTML = raidCompareCard(fight && fight.raid, rep, f, file);
}

// Forsiden: guildens hold først (40-man, Team A/B og deres 10-mands hold), pugs og andre raids for sig
const guildTeam = t => !!(t.cfg || t.parent || t.cap === 40);
function teamSections(card) {
  const guild = TEAMS.filter(guildTeam), other = TEAMS.filter(t => !guildTeam(t));
  return (guild.length ? `<h2 class="section">Guild teams</h2>${how("est", "Team A and Team B are set by hand. Other names (AA, BB, C …) are guessed from who was in the raid, so a raid with many swaps can land on the wrong team.")}<div class="teams">${guild.map(card).join('')}</div>` : '')
    + (other.length ? `<h2 class="section">Pugs &amp; other raids</h2>${how("est", "Raids where most players are not on a guild team. Topform players are recognised by name, so someone who changed name or plays an alt may be missed.")}<div class="teams">${other.map(card).join('')}</div>` : '');
}
