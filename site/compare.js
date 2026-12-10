// ---------- 1. Hjælpere ----------
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n == null || isNaN(n) ? '–' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : Math.abs(n) >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : Math.round(n).toLocaleString('en-US');
const fmt1 = n => n == null || isNaN(n) ? '–' : n.toFixed(1);
const pct = (n, d = 1) => n == null || isNaN(n) ? '–' : (n * 100).toFixed(d) + '%';
const secs = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ICON = i => i ? `https://assets.rpglogs.com/img/warcraft/abilities/${i}` : '';
const SPEC_ICON = i => i ? `https://assets.rpglogs.com/img/warcraft/icons/${i}.jpg` : '';
const ITEM_URL = id => `https://www.wowhead.com/classic/item=${id}`;
const CLASS_COLOR = { Warrior: '#C69B6D', Paladin: '#F48CBA', Hunter: '#AAD372', Rogue: '#FFF468', Priest: '#FFFFFF', Shaman: '#0070DD', Mage: '#3FC7EB', Warlock: '#8788EE', Druid: '#FF7C0A', DeathKnight: '#C41E3A' };
// Parse-farver som på Warcraft Logs
const parseColor = p => p == null ? 'var(--muted)' : p >= 100 ? '#e5cc80' : p >= 99 ? '#e268a8' : p >= 95 ? '#ff8000' : p >= 75 ? '#a335ee' : p >= 50 ? '#0070ff' : p >= 25 ? '#1eff00' : '#9d9d9d';

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 4500);
}

// Lille "+3.2%" / "−120" ved siden af et tal. higherIsBetter styrer farven.
function delta(mine, top, { higherIsBetter = true, asPct = false, digits = 1, f = null } = {}) {
  if (mine == null || top == null || isNaN(mine) || isNaN(top)) return '';
  const d = mine - top;
  const tiny = asPct ? Math.abs(d) < 0.0005 : f ? Math.abs(d) < Math.max(0.05, Math.abs(top) * 0.01) : Math.abs(d) < Math.max(0.5, Math.abs(top) * 0.005);
  if (tiny) return `<span class="d same">±0</span>`;
  const good = higherIsBetter ? d > 0 : d < 0;
  const txt = asPct ? (d > 0 ? '+' : '−') + Math.abs(d * 100).toFixed(digits) + '%' : (d > 0 ? '+' : '−') + (f || fmt)(Math.abs(d));
  return `<span class="d ${good ? 'good' : 'bad'}">${txt}</span>`;
}
const valueCell = v => v == null || isNaN(v) || Math.abs(v) < 0.5 ? '<span class="muted">–</span>' : `<span class="${v > 0 ? 'gain' : 'ok-txt'}">${v > 0 ? '+' : '−'}${fmt(Math.abs(v))}</span>`;
const abilityIcon = a => a && a.icon ? `<img class="ab-icon" src="${esc(ICON(a.icon))}" alt="" loading="lazy">` : '<span class="ab-icon"></span>';

const upCell = u => u == null ? '<span class="muted">–</span>' : `<span class="${u >= 0.9 ? 'ok-txt' : u >= 0.5 ? 'warn-txt' : 'bad-txt'}">${Math.round(u * 100)}%</span>`;
function viewPlayer(rep, A) {
  const { actor, spec, cls, role, fight, me, tops } = A;
  const myParse = A.parse && A.parse.p != null ? { pct: A.parse.p } : null;
  const unit = role === 'healers' ? 'HPS' : 'DPS';
  const T = f => tops.length ? mean(tops.map(f).filter(x => x != null && !isNaN(x))) : null;
  const top = {
    perSec: T(t => t.perSec), activePct: T(t => t.activePct), critPct: T(t => t.critPct), missPct: T(t => t.missPct),
    overhealPct: T(t => t.overhealPct), takenPerSec: T(t => t.takenPerSec), crushPct: T(t => t.crushPct),
    ilvl: T(t => t.gear.ilvl), deaths: T(t => t.deaths), cpm: T(t => t.casts.reduce((a, c) => a + c.count, 0) / (t.dur / 60)),
  };
  const myCpm = me.casts.reduce((a, c) => a + c.count, 0) / (me.dur / 60);
  const abil = compareAbilities(me, tops);
  const auras = compareAuras(me, tops);

  // Største forskelle samlet
  const gains = [];
  const sumBy = k => abil.reduce((a, r) => a + (r[k] > 0 ? r[k] : 0), 0);
  const critV = abil.reduce((a, r) => a + (r.valCrit || 0), 0);
  const missV = sumBy('valMiss');
  if (me.activePct != null && top.activePct != null && top.activePct > me.activePct + 0.01)
    gains.push({ v: (top.activePct - me.activePct) * (me.perSec / Math.max(me.activePct, 0.1)), t: `Active time ${pct(me.activePct)} vs top ${pct(top.activePct)} – more time casting/attacking` });
  if (Math.abs(critV) >= 1) gains.push({ v: critV, t: critV > 0 ? `Crit luck/stats: you crit less than the top players (${pct(me.critPct)} vs ${pct(top.critPct)})` : `You crit more than the top players – lucky (${pct(me.critPct)} vs ${pct(top.critPct)})` });
  if (missV >= 1) gains.push({ v: missV, t: `Misses/resists: ${pct(me.missPct)} vs top ${pct(top.missPct)} – check hit rating` });
  abil.filter(r => r.valCasts > 0 && r.usedBy >= Math.ceil(r.of / 2)).sort((a, b) => b.valCasts - a.valCasts).slice(0, 4).forEach(r =>
    gains.push({ v: r.valCasts, t: `${r.name}: ${fmt1(r.myCpm)} casts/min vs top ${fmt1(r.topCpm)}`, icon: r.icon }));
  auras.filter(a => a.consume && a.haveCount >= Math.ceil(a.of * 0.6) && a.mine < 0.3).slice(0, 5).forEach(a =>
    gains.push({ v: null, t: `${a.name}: ${a.haveCount}/${a.of} top players had it (avg ${pct(a.top, 0)} uptime), you ${pct(a.mine, 0)}`, icon: a.icon }));
  if (me.gear.missingEnchant.length) gains.push({ v: null, t: `Missing enchant: ${me.gear.missingEnchant.join(', ')}` });
  if (me.deaths) gains.push({ v: null, t: `Died ${me.deaths}× in this fight` });
  gains.sort((a, b) => (b.v || 0) - (a.v || 0));

  const statCard = (label, mine, theirs, opt = {}) => `<div class="stat">
      <div class="label">${label}</div>
      <div class="stat-v">${opt.asPct ? pct(mine) : opt.f ? opt.f(mine) : fmt(mine)} ${delta(mine, theirs, opt)}</div>
      <div class="small muted">top avg ${opt.asPct ? pct(theirs) : opt.f ? opt.f(theirs) : fmt(theirs)}</div></div>`;

  const header = `<div class="row head-row">
      <img class="spec-icon" src="${esc(SPEC_ICON(A.det.icon || `${cls}-${spec}`))}" alt="" onerror="this.style.display='none'">
      <div><h2 style="color:${CLASS_COLOR[cls] || 'inherit'}">${esc(actor.name)}</h2>
        <div class="muted small">${esc(spec)} ${esc(cls)} · ${esc(fight.name)} ${fight.size ? `(${fight.size}-man)` : ''} · ${secs(fight.endTime - fight.startTime)} ·
          <a href="https://${rep.host}/reports/${rep.code}#fight=${fight.id}&source=${actor.id}" target="_blank" rel="noopener">log ↗</a></div></div>
      <div class="spacer"></div>
      ${myParse ? `<div class="big-parse" style="color:${parseColor(myParse.pct)}">${Math.floor(myParse.pct)}<span class="small muted"> parse</span></div>` : ''}
    </div>
    <div class="row toolbar">
      <a class="btn small ghost" href="${link({ p: actor.name })}">← ${esc(actor.name)}</a> <a class="btn small ghost" href="${link({ r: rep.code })}">Whole raid</a>
      <select data-change="pickFight">${rep.kills.map(f => `<option value="${f.id}" ${f.id === fight.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>
    </div>`;

  if (!tops.length) return header + `<div class="card"><p class="empty">${rep.pending ? 'The top players for this boss are still being fetched. Check back in an hour or two.' : `No ranked ${esc(spec)} ${esc(cls)} players on ${esc(fight.name)} yet.`}</p></div>` + abilityOnly(me);

  const stats = `<div class="stats">
      ${statCard(unit, me.perSec, top.perSec)}
      ${me.activePct != null ? statCard('Active time', me.activePct, top.activePct, { asPct: true }) : ''}
      ${statCard('Casts / min', myCpm, top.cpm, { f: fmt1 })}
      ${statCard('Crit %', me.critPct, top.critPct, { asPct: true })}
      ${role !== 'healers' ? statCard('Miss / resist %', me.missPct, top.missPct, { asPct: true, higherIsBetter: false }) : statCard('Overheal', me.overhealPct, top.overhealPct, { asPct: true, higherIsBetter: false })}
      ${me.gear.ilvl ? statCard('Item level', me.gear.ilvl, top.ilvl, { f: fmt1 }) : ''}
      ${role === 'tanks' ? statCard('Damage taken / s', me.takenPerSec, top.takenPerSec, { higherIsBetter: false }) + statCard('Crushing blows', me.crushPct, top.crushPct, { asPct: true, higherIsBetter: false }) : ''}
    </div>`;

  const gainsCard = `<div class="card"><h3>Biggest differences</h3>
      <p class="small muted" style="margin-top:2px">Sorted by rough ${unit} value. Values come from your own numbers: “if you had their crit %/miss %/casts per minute on this ability”. Casting one ability more can take time from another, so don't add them all up.</p>
      ${gains.length ? `<ul class="gains">${gains.slice(0, 12).map(g => `<li>${g.icon ? abilityIcon(g) : '<span class="ab-icon"></span>'}<span>${esc(g.t)}</span>${g.v != null ? `<b class="${g.v > 0 ? 'gain' : 'ok-txt'}">${g.v > 0 ? '+' : '−'}${fmt(Math.abs(g.v))} ${unit}</b>` : '<span></span>'}</li>`).join('')}</ul>`
        : '<p class="muted">Nothing stands out – you play like the top players.</p>'}
    </div>`;

  const abilTable = `<div class="card table-wrap"><h3>Ability by ability</h3>
      <p class="small muted" style="margin-top:2px">You / top average. “Used by” = how many of the ${tops.length} top players used it. Value columns: ${unit} you'd gain by matching them.</p>
      <table class="cmp"><thead><tr>
        <th>Ability</th><th class="num">Used by</th><th class="num">${unit}</th><th class="num">Share</th><th class="num">Casts/min</th>
        <th class="num">Crit %</th><th class="num">Miss %</th><th class="num">Avg hit</th><th class="num">Avg crit</th>
        <th class="num" title="From crit % difference">Crit value</th><th class="num" title="From miss % difference">Miss value</th><th class="num" title="From casts per minute difference">Cast value</th>
      </tr></thead><tbody>${abil.filter(r => r.myPerSec > 0.5 || r.topPerSec > 0.5 || r.myCpm > 0.05 || r.topCpm > 0.05).map(r => `<tr class="${!r.mine ? 'missing' : ''}">
        <td>${abilityIcon(r)} ${esc(r.name)}${!r.mine ? ' <span class="pill warn">not used</span>' : ''}</td>
        <td class="num">${r.usedBy}/${r.of}</td>
        <td class="num">${fmt(r.myPerSec)} <span class="muted">/ ${fmt(r.topPerSec)}</span></td>
        <td class="num">${pct(r.myShare)} <span class="muted">/ ${pct(r.topShare)}</span></td>
        <td class="num">${fmt1(r.myCpm)} <span class="muted">/ ${fmt1(r.topCpm)}</span> ${delta(r.myCpm, r.topCpm, { f: fmt1 })}</td>
        <td class="num">${r.myCrit != null ? pct(r.myCrit) : '–'} <span class="muted">/ ${pct(r.topCrit)}</span> ${delta(r.myCrit, r.topCrit, { asPct: true })}</td>
        <td class="num">${r.myMiss != null ? pct(r.myMiss) : '–'} <span class="muted">/ ${pct(r.topMiss)}</span> ${delta(r.myMiss, r.topMiss, { asPct: true, higherIsBetter: false })}</td>
        <td class="num">${fmt(r.myAvgHit)} <span class="muted">/ ${fmt(r.topAvgHit)}</span></td>
        <td class="num">${fmt(r.myAvgCrit)} <span class="muted">/ ${fmt(r.topAvgCrit)}</span></td>
        <td class="num">${valueCell(r.valCrit)}</td><td class="num">${valueCell(r.valMiss)}</td><td class="num">${valueCell(r.valCasts)}</td>
      </tr>`).join('')}</tbody></table>
      ${missBreakdown(me)}
    </div>`;

  const auraRows = auras.filter(a => a.mine > 0.01 || a.top > 0.05);
  const aurasCard = `<div class="card table-wrap"><h3>Consumes &amp; buffs</h3>
      <p class="small muted" style="margin-top:2px">Uptime during the fight. Consumables are marked; sorted by how much more the top players had it.</p>
      <table class="cmp"><thead><tr><th>Buff</th><th class="num">You</th><th class="num">Top avg</th><th class="num">Top players with it</th><th></th></tr></thead>
      <tbody>${auraRows.slice(0, 60).map(a => `<tr>
        <td>${abilityIcon(a)} ${esc(a.name)} ${a.consume ? '<span class="pill info">consume</span>' : ''}</td>
        <td class="num">${upCell(a.mine)}</td><td class="num">${pct(a.top, 0)}</td><td class="num">${a.haveCount}/${a.of}</td>
        <td>${a.haveCount >= Math.ceil(a.of * 0.6) && a.mine < 0.3 ? '<span class="pill bad">missing</span>' : a.mine > 0.05 && a.haveCount <= a.of * 0.2 ? '<span class="pill">only you</span>' : ''}</td>
      </tr>`).join('')}</tbody></table></div>`;

  const castCompare = compareCasts(me, tops);
  const castsCard = `<div class="card table-wrap"><h3>Cooldowns, potions &amp; other casts</h3>
      <p class="small muted" style="margin-top:2px">Casts that are not on the damage list (cooldowns, potions, runes, trinkets…). Count per fight, you vs top average.</p>
      <table class="cmp"><thead><tr><th>Cast</th><th class="num">You</th><th class="num">Top avg</th><th class="num">Top players using it</th></tr></thead>
      <tbody>${castCompare.map(c => `<tr><td>${abilityIcon(c)} ${esc(c.name)}</td><td class="num">${c.mine}</td><td class="num">${fmt1(c.top)} ${delta(c.mine, c.top, { f: fmt1 })}</td><td class="num">${c.usedBy}/${tops.length}</td></tr>`).join('')}</tbody></table></div>`;

  const timeline = timelineCard(me, tops[0], fight);
  const gearCard = gearCompare(me, tops);

  const topList = `<div class="card table-wrap"><h3>Who you're compared with</h3>
      <table><thead><tr><th>#</th><th>Player</th><th class="num">${unit}</th><th class="num">Time</th><th class="num">Item level</th><th class="num">Active</th><th class="num">Crit</th><th></th></tr></thead>
      <tbody>${tops.map(t => `<tr><td class="muted">${t.rk.rank}</td><td><b>${esc(t.rk.name)}</b> <span class="muted small">${esc(t.rk.server ? t.rk.server.name : '')}${t.rk.guild ? ' · ' + esc(t.rk.guild.name) : ''}</span></td>
        <td class="num">${fmt(t.perSec)}</td><td class="num">${secs(t.dur * 1000)}</td><td class="num">${fmt1(t.gear.ilvl || t.rk.bracketData)}</td><td class="num">${pct(t.activePct)}</td><td class="num">${pct(t.critPct)}</td>
        <td><a href="https://${rep.host}/reports/${t.code}#fight=${t.fight.id}&source=${t.actor.id}" target="_blank" rel="noopener">log ↗</a></td></tr>`).join('')}</tbody></table></div>`;

  return header + stats + gainsCard + abilTable + aurasCard + castsCard + timeline + gearCard + topList;
}

// Når der ingen top-spillere er: vis bare spillerens egne tal
function abilityOnly(me) {
  return `<div class="card table-wrap"><h3>Your abilities</h3><table class="cmp"><thead><tr><th>Ability</th><th class="num">Per second</th><th class="num">Casts/min</th><th class="num">Crit %</th><th class="num">Miss %</th><th class="num">Avg hit</th><th class="num">Avg crit</th></tr></thead>
    <tbody>${me.abil.sort((a, b) => b.total - a.total).map(a => `<tr><td>${abilityIcon(a)} ${esc(a.name)}</td><td class="num">${fmt(a.total / me.dur)}</td><td class="num">${fmt1(a.uses / (me.dur / 60))}</td>
      <td class="num">${pct(a.critPct)}</td><td class="num">${pct(a.missPct)}</td><td class="num">${fmt(a.avgNormal)}</td><td class="num">${fmt(a.avgCrit)}</td></tr>`).join('')}</tbody></table>${missBreakdown(me)}</div>`;
}

// Hvilken slags misses (miss, dodge, parry, resist…) og glancing/partial resist
function missBreakdown(me) {
  const by = {};
  let glance = 0, partial = 0, landed = 0;
  for (const a of me.abil) { for (const [k, v] of Object.entries(a.missBy)) by[k] = (by[k] || 0) + v; glance += a.glancing; partial += a.partialResist; landed += a.landed; }
  const parts = Object.entries(by).filter(([, v]) => v).map(([k, v]) => `${esc(k)}: ${v}`);
  if (glance) parts.push(`Glancing: ${glance} (${pct(glance / Math.max(1, landed))})`);
  if (partial) parts.push(`Partial resists: ${partial}`);
  return parts.length ? `<p class="small muted" style="margin:10px 0 0">Your avoided/reduced hits – ${parts.join(' · ')}</p>` : '';
}

// Casts der ikke giver skade direkte (cooldowns, potions, trinkets)
function compareCasts(me, tops) {
  const dmgIds = new Set([...me.abil, ...tops.flatMap(t => t.abil)].filter(a => a.total > 0).map(a => a.id));
  const ids = new Map();
  for (const c of [...me.casts, ...tops.flatMap(t => t.casts)]) if (!dmgIds.has(c.id) && !ids.has(c.id)) ids.set(c.id, c);
  return [...ids.values()].map(c => {
    const mine = (me.casts.find(x => x.id === c.id) || {}).count || 0;
    const theirs = tops.map(t => (t.casts.find(x => x.id === c.id) || {}).count || 0);
    return { ...c, mine, top: mean(theirs), usedBy: theirs.filter(Boolean).length };
  }).filter(c => c.mine || c.usedBy).sort((a, b) => (b.usedBy - a.usedBy) || (b.top - a.top)).slice(0, 30);
}

// Tidslinje: hvornår blev evner med få casts (cooldowns) brugt, og hvor var der pauser
function timelineCard(me, best, fight) {
  if (!me.events || !me.events.length) return '';
  const lane = (s, f, label) => {
    const len = f.endTime - f.startTime;
    const byAb = new Map();
    for (const e of s.events || []) { const k = e.abilityGameID; (byAb.get(k) || byAb.set(k, []).get(k)).push(e.timestamp); }
    // Evner med højst 12 casts = cooldowns/potions; dem viser vi
    const cds = [...byAb.entries()].filter(([, ts]) => ts.length <= 12).map(([id, ts]) => ({ id, ts, ab: s.abilityById && s.abilityById.get(id) }));
    const gaps = castGaps(s.events || [], f);
    const gapTotal = gaps.reduce((a, g) => a + g.len, 0);
    return `<div class="tl-block"><div class="tl-head"><b>${esc(label)}</b> <span class="small muted">${gaps.length} pauses ≥2.5s · ${secs(gapTotal)} total with no casts</span></div>
      <div class="tl-lane gaps">${gaps.map(g => `<span class="tl-gap" style="left:${(g.from - f.startTime) / len * 100}%;width:${g.len / len * 100}%" title="No casts ${secs(g.from - f.startTime)}–${secs(g.to - f.startTime)} (${(g.len / 1000).toFixed(1)}s)"></span>`).join('')}</div>
      ${cds.map(c => `<div class="tl-row"><span class="tl-name">${c.ab ? abilityIcon(c.ab) + ' ' + esc(c.ab.name) : '#' + c.id}</span><div class="tl-lane">${c.ts.map(t =>
        `<span class="tl-mark" style="left:${(t - f.startTime) / len * 100}%" title="${esc(c.ab ? c.ab.name : '')} at ${secs(t - f.startTime)}"></span>`).join('')}</div></div>`).join('')}
    </div>`;
  };
  return `<div class="card"><h3>Cooldowns &amp; downtime</h3>
    <p class="small muted" style="margin-top:2px">Each mark is a cast. Red bars are gaps of 2.5 seconds or more with no casts at all. The fight is scaled to the full width for both players.</p>
    ${lane(me, fight, 'You')}
    ${best && best.events ? lane(best, best.fight, `#${best.rk.rank} ${best.rk.name}`) : ''}
  </div>`;
}

function gearCompare(me, tops) {
  const g = me.gear;
  if (!g.gear.length) return '';
  const trinketCount = new Map();
  for (const t of tops) for (const id of t.gear.trinkets) trinketCount.set(id, (trinketCount.get(id) || 0) + 1);
  const popular = [...trinketCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  return `<div class="card"><h3>Gear</h3>
    <div class="row" style="gap:18px;align-items:flex-start">
      <div style="flex:2;min-width:300px"><h4>Your gear · avg item level ${fmt1(g.ilvl)}</h4>
        <table class="gear"><tbody>${g.gear.map((it, i) => it && it.id && i !== 3 && i !== 18 ? `<tr><td class="muted small">${SLOT_NAMES[i] || ''}</td>
          <td><a href="${ITEM_URL(it.id)}" target="_blank" rel="noopener" data-wowhead="item=${it.id}${it.permanentEnchant ? '&ench=' + it.permanentEnchant : ''}${it.gems ? '&gems=' + it.gems.map(x => x.id).join(':') : ''}">item ${it.id}</a></td>
          <td class="num small">${it.itemLevel || ''}</td>
          <td>${ENCHANT_SLOTS[i] && !it.permanentEnchant ? '<span class="pill bad">no enchant</span>' : ''}</td></tr>` : '').join('')}</tbody></table></div>
      <div style="flex:1;min-width:220px"><h4>Trinkets the top players use</h4>
        ${popular.length ? popular.map(([id, n]) => `<div class="small" style="margin-bottom:4px"><a href="${ITEM_URL(id)}" target="_blank" rel="noopener" data-wowhead="item=${id}">item ${id}</a> <span class="muted">· ${n}/${tops.length}${g.trinkets.includes(id) ? ' · you have it' : ''}</span></div>`).join('') : '<p class="small muted">No gear data.</p>'}
      </div>
    </div></div>`;
}

