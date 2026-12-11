// Topform Logs – søgning, spillerside, raid-side og router.
// Al data er færdige JSON-filer i data/, lavet af tools/fetch.mjs.

let IDX = { reports: [], updated: 0 }, PLAYERS = new Map();
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ð/g, 'd').replace(/ß/g, 'ss');
const when = t => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const link = o => esc('#' + new URLSearchParams(o));
const unitOf = k => (k.role === 'healers' ? 'HPS' : 'DPS');
const cache = new Map();
const getJson = f => {
  if (!cache.has(f)) {
    const p = fetch(`data/${f}?t=${IDX.updated || Date.now()}`).then(r => (r.ok ? r.json() : null));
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
function viewHome() {
  const mine = PLAYERS.get(localStorage.getItem('topform.me'));
  return `<div class="hero"><h1>Find your character</h1>
      <p class="muted">See your parses on every boss, and what the best players of your spec do differently.</p>
      <form class="big-search"><input type="text" class="search" placeholder="Character name" aria-label="Character name" autocomplete="off"><div class="hits" hidden></div></form>
      ${mine ? `<p>Last time: <a href="${link({ p: mine.name })}">${esc(mine.name)}</a></p>` : ''}
    </div>
    ${IDX.reports.length ? `<div class="card"><h4>Raids</h4>${IDX.reports.map(r => `<a class="line" href="${link({ r: r.code })}"><b>${esc(r.zone || r.title)}</b><span class="muted small">${when(r.start)} · ${r.kills.length} ${r.kills.length === 1 ? 'boss' : 'bosses'} killed</span><span class="spacer"></span><span class="muted small">${esc(r.title)}</span></a>`).join('')}</div>`
      : `<div class="card"><p class="empty">No raids here yet. They show up within an hour or two of the log being posted in #logs on Discord.</p></div>`}
    ${IDX.updated ? `<p class="small muted" style="text-align:center">Last updated ${new Date(IDX.updated).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p>` : ''}`;
}

function viewRaider(p) {
  localStorage.setItem('topform.me', p.name);
  const groups = [];
  for (const k of p.kills) { let g = groups.find(x => x.rep === k.rep); if (!g) groups.push(g = { rep: k.rep, kills: [] }); g.kills.push(k); }
  return `<div class="row head-row"><div><h2 style="color:${CLASS_COLOR[p.cls] || 'inherit'}">${esc(p.name)}</h2><div class="muted small">${esc(p.spec || '')} ${esc(p.cls || '')}</div></div><span class="spacer"></span><button class="btn small" data-act="share">🔗 Share</button></div>
    <div class="stats">
      <div class="stat"><div class="label">Average parse</div><div class="stat-v">${parse(p.avg)}</div></div>
      <div class="stat"><div class="label">Best parse</div><div class="stat-v">${parse(p.best)}</div></div>
      <div class="stat"><div class="label">Boss kills</div><div class="stat-v">${p.kills.length}</div></div>
    </div>
    ${groups.map(g => `<div class="card"><div class="row"><h3>${esc(g.rep.zone || g.rep.title)}</h3><span class="muted small">${when(g.rep.start)}</span><span class="spacer"></span><a class="small" href="${link({ r: g.rep.code })}">Whole raid</a></div>
      ${g.kills.slice().reverse().map(k => `<a class="line" href="${link({ p: p.name, r: g.rep.code, f: k.f.id })}"><span class="pnum">${parse(k.p)}</span><b>${esc(k.f.name)}</b><span class="muted small">${esc(k.spec || '')}</span><span class="spacer"></span><span class="num">${fmt(k.a)} <span class="muted small">${unitOf(k)}</span></span></a>`).join('')}</div>`).join('')}
    <p class="small muted">The number first on each line is the parse: how many percent of players of the same spec you beat. Click a boss to see what to improve.</p>`;
}

function viewRaid(rep) {
  const order = { tanks: 0, healers: 1, dps: 2 }, title = ['Tanks', 'Healers', 'Damage'];
  const rows = Object.entries(rep.chars).map(([name, ch]) => {
    const ks = rep.kills.map(f => ch.k[f.id]), got = ks.filter(Boolean), ps = got.filter(k => k.p != null).map(k => k.p);
    return { name, cls: ch.cls, spec: got[0] && got[0].spec, role: got.length ? order[got[0].role] : 2, ks, n: got.length, avg: ps.length ? mean(ps) : null };
  }).filter(r => r.n).sort((a, b) => a.role - b.role || (b.avg ?? -1) - (a.avg ?? -1));
  let last = -1;
  return `<div class="row head-row"><div><h2>${esc(rep.zone || rep.title)}</h2><div class="muted small">${when(rep.start)} · ${rep.kills.length} kills, ${rep.wipes} wipes · <a href="https://${esc(rep.host)}/reports/${esc(rep.code)}" target="_blank" rel="noopener">Warcraft Logs ↗</a></div></div><span class="spacer"></span><button class="btn small" data-act="share">🔗 Share</button></div>
    <div class="card table-wrap">${rows.length ? `<table class="raid-table"><thead><tr><th>Raider</th><th class="num">Avg</th>${rep.kills.map(f => `<th class="num" title="${esc(f.name)}">${esc(f.name.length > 14 ? f.name.slice(0, 13) + '…' : f.name)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r => { const head = r.role !== last ? `<tr class="group"><td colspan="${2 + rep.kills.length}">${title[r.role]}</td></tr>` : ''; last = r.role;
        return head + `<tr><td><a class="plain" href="${link({ p: r.name })}">${nameTag(r)}</a></td><td class="num">${parse(r.avg)}</td>${r.ks.map((k, i) => `<td class="num">${k ? `<a class="parse" href="${link({ p: r.name, r: rep.code, f: rep.kills[i].id })}">${parse(k.p)}</a>` : ''}</td>`).join('')}</tr>`; }).join('')}
      </tbody></table>` : '<p class="empty">No boss kills in this raid.</p>'}</div>`;
}

// Skal være magen til topKey i tools/fetch.mjs
const topKey = (f, p) => `${f.enc}-${f.size || 0}-${f.diff || 0}-${p.cls}-${p.spec}-${p.role === 'healers' ? 'hps' : 'dps'}`.replace(/[^\w-]/g, '');
// Miss % regnes om her, så data hentet før rettelsen 11/12 også bliver rigtige
const fixMiss = a => ({ ...a, missPct: a.misses ? a.misses / Math.max(a.uses || 0, a.hits + a.misses, 1) : 0 });
const unpack = s => {
  // Navne til tidslinjen: fra spellerne og casts i samme fight
  const names = new Map(Object.entries(s.names || {}).map(([id, [name, icon]]) => [+id, { name, icon }]));
  for (const a of [...(s.casts || []), ...(s.abil || [])]) if (a.id != null && !names.has(a.id)) names.set(a.id, { name: a.name.replace(/ \(.*\)$/, ''), icon: a.icon });
  const gear = s.gear && s.gear.items ? s.gear : { items: [], ilvl: s.gear && s.gear.ilvl, missingEnchant: (s.gear && s.gear.missingEnchant) || [], trinkets: [] };
  return { ...s, gear, abil: (s.abil || []).map(fixMiss), events: (s.ev || []).map(([timestamp, abilityGameID]) => ({ timestamp, abilityGameID })), abilityById: names };
};
const band = k => Math.min(9, Math.floor(((k && k.p) || 0) / 10)); // samme som i tools/fetch.mjs

async function viewBoss(p, rep, f, group) {
  const data = await getJson(`fights/${rep.code}-${f.id}.json`);
  const d = data && data.players[p.name];
  if (!d) return `<a class="btn small ghost" href="${link({ p: p.name })}">← ${esc(p.name)}</a><div class="card"><p class="empty">This fight is not analysed yet. It is usually ready within an hour or two.</p></div>`;
  const mine = p.kills.filter(k => k.rep === rep).reverse();
  const k = mine.find(x => x.f === f);
  const [w, pe] = await Promise.all([getJson(`tops/${topKey(f, d)}.json`), getJson(`peers/${topKey(f, d)}-b${band(k)}.json`)]);
  const others = file => ((file && file.v === 2 && file.tops) || []).filter(x => !(x.code === rep.code && x.actor.name === p.name)).map(unpack);
  return viewPlayer({ code: rep.code, host: rep.host, kills: mine.map(x => x.f) }, {
    actor: { id: d.id, name: p.name }, det: { icon: d.icon }, spec: d.spec, cls: d.cls, role: d.role, me: unpack(d.s),
    groups: { peers: others(pe), world: others(w) }, group,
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
  let html;
  try {
    if (p && f) { if (!v.querySelector('.seg')) v.innerHTML = '<p class="empty">Loading…</p>'; html = await viewBoss(p, rep, f, h.get('c')); }
    else if (p) html = viewRaider(p);
    else if (rep) html = viewRaid(rep);
    else html = (h.get('p') ? `<p class="empty">No raider called “${esc(h.get('p'))}” in Topform's logs.</p>` : '') + viewHome();
  } catch (e) { console.error(e); html = '<p class="empty">Could not load this page. Check your connection and reload.</p>'; }
  if (my !== seq) return;
  const sameBoss = location.hash.replace(/&?c=\w+/, '') === lastHash.replace(/&?c=\w+/, '');
  v.innerHTML = html; if (!sameBoss) window.scrollTo(0, 0);
  lastHash = location.hash;
  document.title = p ? `${p.name} · Topform Logs` : 'Topform Logs';
  const big = v.querySelector('.big-search');
  $('top-search').hidden = !!big;
  if (big) wireSearch(big);
  try { window.$WowheadPower && window.$WowheadPower.refreshLinks(); } catch { /* ignorer */ }
}
window.addEventListener('hashchange', route);
document.addEventListener('click', e => {
  const g = e.target.closest('[data-group]');
  if (g && !g.disabled) { e.preventDefault(); const h = new URLSearchParams(location.hash.slice(1)); h.set('c', g.dataset.group); location.hash = h; return; }
  if (e.target.closest('[data-act="share"]')) { e.preventDefault(); share(); }
});
document.addEventListener('change', e => { if (e.target.dataset.change === 'pickFight') { const h = new URLSearchParams(location.hash.slice(1)); h.set('f', e.target.value); location.hash = h; } });
$('theme').addEventListener('click', () => { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('topform.theme', r.dataset.theme); });
document.documentElement.dataset.theme = localStorage.getItem('topform.theme') || 'dark';
wireSearch($('top-search'));
getJson('index.json').then(i => { if (i) IDX = i; buildPlayers(); return route(); }).catch(() => { $('view').innerHTML = '<p class="empty">Could not load the raids. Reload the page to try again.</p>'; });
