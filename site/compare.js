// Spiller-siden for ét kill: du mod "dit niveau" eller "verdens top".
// ---------- Hjælpere ----------
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n == null || isNaN(n) ? '–' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : Math.abs(n) >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : Math.round(n).toLocaleString('en-US');
const fmt1 = n => n == null || isNaN(n) ? '–' : n.toFixed(1);
const pct = (n, d = 1) => n == null || isNaN(n) ? '–' : (n * 100).toFixed(d) + '%';
const secs = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ICON = i => i ? `https://assets.rpglogs.com/img/warcraft/abilities/${i}` : '';
const SPEC_ICON = i => i ? `https://assets.rpglogs.com/img/warcraft/icons/${i}.jpg` : '';
const CLASS_COLOR = { Warrior: '#C69B6D', Paladin: '#F48CBA', Hunter: '#AAD372', Rogue: '#FFF468', Priest: '#FFFFFF', Shaman: '#0070DD', Mage: '#3FC7EB', Warlock: '#8788EE', Druid: '#FF7C0A', DeathKnight: '#C41E3A' };
// Parse-farver som på Warcraft Logs
const parseColor = p => p == null ? 'var(--muted)' : p >= 100 ? '#e5cc80' : p >= 99 ? '#e268a8' : p >= 95 ? '#ff8000' : p >= 75 ? '#a335ee' : p >= 50 ? '#0070ff' : p >= 25 ? '#1eff00' : '#9d9d9d';
const QUALITY = ['#9d9d9d', '#ffffff', '#1eff00', '#0070dd', '#a335ee', '#ff8000'];

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3500);
}

// Lille "+3.2%" / "−120" ved siden af et tal. higherIsBetter styrer farven.
function delta(mine, top, { higherIsBetter = true, asPct = false, digits = 1, f = null, rel = false } = {}) {
  if (mine == null || top == null || isNaN(mine) || isNaN(top)) return '';
  const d = mine - top;
  const tiny = asPct ? Math.abs(d) < 0.0005 : f ? Math.abs(d) < Math.max(0.05, Math.abs(top) * 0.01) : Math.abs(d) < Math.max(0.5, Math.abs(top) * 0.005);
  if (tiny) return `<span class="d same">±0</span>`;
  const good = higherIsBetter ? d > 0 : d < 0;
  if (rel && top) return `<span class="d ${good ? 'good' : 'bad'}">${d > 0 ? '+' : '−'}${Math.round(Math.abs(d / top) * 100)}%</span>`; // forskel i procent af deres tal
  const txt = asPct ? (d > 0 ? '+' : '−') + Math.abs(d * 100).toFixed(digits) + '%' : (d > 0 ? '+' : '−') + (f || fmt)(Math.abs(d));
  return `<span class="d ${good ? 'good' : 'bad'}">${txt}</span>`;
}
const valueCell = v => v == null || isNaN(v) || Math.abs(v) < 0.5 ? '<span class="muted">–</span>' : `<span class="${v > 0 ? 'gain' : 'ok-txt'}">${v > 0 ? '+' : '−'}${fmt(Math.abs(v))}</span>`;
// Hvor sikre er tallene? Vises under hver overskrift, så folk ved hvad der er målt og hvad der er gættet.
const SURE = { exact: ["Exact", "Taken straight from Warcraft Logs"], est: ["Estimate", "Calculated from the log – close, but not exact"], guess: ["Guess", "Worked out from patterns in the log – could be wrong"] };
const how = (lvl, text) => `<p class="how"><span class="sure ${lvl}" title="${esc(SURE[lvl][1])}">${SURE[lvl][0]}</span> ${text}</p>`;
const abilityIcon = a => a && a.icon ? `<img class="ab-icon" src="${esc(ICON(a.icon))}" alt="" loading="lazy">` : '<span class="ab-icon"></span>';
const upCell = u => u == null ? '<span class="muted">–</span>' : `<span class="${u >= 0.9 ? 'ok-txt' : u >= 0.5 ? 'warn-txt' : 'bad-txt'}">${Math.round(u * 100)}%</span>`;

// Tal der bruges flere steder
const cpmOf = s => s.casts.reduce((a, c) => a + c.count, 0) / (s.dur / 60);
const consumesUp = s => s.auras.filter(a => isConsume(a.name) && a.uptime >= 0.5).length;
const potsOf = s => (s.pots != null ? s.pots : s.casts.filter(c => /potion/i.test(c.name)).reduce((a, c) => a + c.count, 0));
const meleeMiss = s => { const m = s.abil.find(a => a.id === 1 || /^melee$/i.test(a.name)); return m && m.hits + m.misses >= 10 ? m.missPct : null; };
const spellMiss = s => { const xs = s.abil.filter(a => a.id !== 1 && !/melee|shoot|auto shot/i.test(a.name) && a.uses >= 3); const u = xs.reduce((a, b) => a + Math.max(b.uses, b.hits + b.misses), 0); return u >= 10 ? xs.reduce((a, b) => a + b.misses, 0) / u : null; };

// ---------- Siden ----------
function viewPlayer(rep, A) {
  const { actor, spec, cls, role, fight, me } = A;
  const groups = A.groups;
  const group = groups[A.group] && groups[A.group].length ? A.group : (groups.peers.length ? 'peers' : 'world');
  const tops = groups[group];
  const other = group === 'peers' ? 'world' : 'peers';
  const k = A.parse || {};
  const unit = role === 'healers' ? 'HPS' : 'DPS';
  learnChannels([me, ...groups.world, ...groups.peers, ...(A.raid || [])]); // channel-længder til pauser
  const label = { peers: 'Your level', world: 'World top' };
  const avg = (list, f) => (list.length ? meanOrNull(list.map(f).filter(x => x != null && !isNaN(x))) : null);

  const header = `<div class="row head-row">
      <img class="spec-icon" src="${esc(SPEC_ICON(A.det.icon || `${cls}-${spec}`))}" alt="" onerror="this.style.display='none'">
      <div><h2 style="color:${CLASS_COLOR[cls] || 'inherit'}">${esc(actor.name)}</h2>
        <div class="muted small">${esc(spec)} ${esc(cls)} · ${esc(fight.name)}${fight.size ? ` (${fight.size}-man)` : ''} · ${secs(fight.endTime - fight.startTime)} ·
          <a href="https://${esc(rep.host)}/reports/${esc(rep.code)}#fight=${fight.id}&source=${actor.id}" target="_blank" rel="noopener">Warcraft Logs ↗</a></div></div>
      <div class="spacer"></div>
      ${k.p != null ? `<div class="big-parse" style="color:${parseColor(k.p)}">${Math.floor(k.p)}<span class="small muted"> parse</span>${k.r ? `<div class="small muted">#${k.r.toLocaleString('en-US')} of ${(k.n || 0).toLocaleString('en-US')} in the world</div>` : ''}</div>` : ''}
    </div>
    <div class="row toolbar">
      <a class="btn small ghost" href="${link({ p: actor.name })}">← ${esc(actor.name)}</a>
      <a class="btn small ghost" href="${link({ r: rep.code })}">Whole raid</a>
      <select data-change="pickFight" aria-label="Boss">${rep.kills.map(f => `<option value="${f.id}" ${f.id === fight.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>
      <div class="spacer"></div>
      <button class="btn small" data-act="share">🔗 Share</button>
    </div>
    <div class="seg" role="tablist" aria-label="Compare with">
      ${['peers', 'world'].map(g => `<button role="tab" aria-selected="${g === group}" class="${g === group ? 'on' : ''}" data-group="${g}" ${groups[g].length ? '' : 'disabled'}>
        <b>${label[g]}</b><span class="small">${g === 'peers' ? 'players ranked a bit above you, with gear and kill time like yours' : `the best ${esc(spec)} ${esc(cls)}s in the world`}${groups[g].length ? ` · ${groups[g].length}` : ' · not fetched yet'}</span></button>`).join('')}
    </div>`;

  if (!tops.length) {
    const pr = (typeof IDX !== 'undefined' && IDX.progress) || {};
    const q = pr.queue ? pr.queue.world + pr.queue.peers : null;
    const next = pr.next && pr.next > Date.now() ? new Date(pr.next).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;
    return header + `<div class="card"><h3>Not compared yet</h3>
      <p>The ${esc(spec)} ${esc(cls)}s to compare with on ${esc(fight.name)} are in the queue.</p>
      <p class="small muted">Warcraft Logs lets the site read about 20 comparisons an hour, so new raids fill in over a few hours, newest raids first.
        ${q ? `Waiting right now: ${q} comparison${q === 1 ? '' : 's'}.` : ''} ${next ? `Next batch around <b>${next}</b>.` : 'The next batch starts within the hour.'}</p>
      <p class="small muted">Meanwhile: your own numbers and gear are below.</p></div>` + abilityOnly(me) + gearCard(me, [], '');
  }

  // Statistik-tabel: du / dit niveau / verdens top
  const P = groups.peers, W = groups.world;
  const statRows = [
    [`${unit}${me.life ? ' while alive' : ''}`, me.perSec, s => s.perSec, {}],
    me.life ? [`${unit}, whole fight`, me.fullPerSec, s => s.fullPerSec, {}] : null,
    ['Item level', me.gear.ilvl, s => s.gear && s.gear.ilvl, { f: fmt1 }],
    ['Fight length', me.fullDur, s => s.fullDur || s.dur, { f: v => secs(v * 1000), higherIsBetter: false }],
    me.activePct != null ? ['Active time', me.activePct, s => s.activePct, { asPct: true }] : null,
    ['Casts per minute', cpmOf(me), cpmOf, { f: fmt1, rel: true }],
    ['Crit %', me.critPct, s => s.critPct, { asPct: true }],
    meleeMiss(me) != null ? ['Melee miss / dodge / parry', meleeMiss(me), meleeMiss, { asPct: true, higherIsBetter: false }] : null,
    spellMiss(me) != null ? ['Spells & abilities that missed', spellMiss(me), spellMiss, { asPct: true, higherIsBetter: false }] : null,
    role === 'healers' ? ['Overheal', me.overhealPct, s => s.overhealPct, { asPct: true, higherIsBetter: false }] : null,
    ['Potions used', potsOf(me), potsOf, { f: fmt1 }],
    ['Consumables up (50%+ of fight)', consumesUp(me), consumesUp, { f: fmt1 }],
    ['Missing enchants', me.gear.missingEnchant.length, s => s.gear && s.gear.missingEnchant.length, { f: fmt1, higherIsBetter: false }],
    role === 'tanks' ? ['Damage taken / s', me.takenPerSec, s => s.takenPerSec, { higherIsBetter: false }] : null,
    role === 'tanks' ? ['Crushing blows (of hits that landed)', me.crushPct, s => s.crushPct, { asPct: true, higherIsBetter: false }] : null,
    ['Deaths', me.deaths, s => s.deaths, { f: fmt1, higherIsBetter: false }],
  ].filter(Boolean);
  const show = (v, o) => (o.asPct ? pct(v) : o.f ? o.f(v) : fmt(v));
  const statTable = `<table class="vs"><thead><tr><th></th><th class="num">You</th><th class="num ${group === 'peers' ? 'hl' : ''}">Your level</th><th class="num ${group === 'world' ? 'hl' : ''}">World top</th></tr></thead><tbody>
    ${statRows.map(([name, mine, f, o]) => { const p = avg(P, f), w = avg(W, f), cmp = group === 'peers' ? p : w;
      return `<tr><td>${esc(name)}</td><td class="num"><b>${show(mine, o)}</b> ${delta(mine, cmp, o)}</td><td class="num ${group === 'peers' ? 'hl' : ''}">${p == null ? '<span class="muted">–</span>' : show(p, o)}</td><td class="num ${group === 'world' ? 'hl' : ''}">${w == null ? '<span class="muted">–</span>' : show(w, o)}</td></tr>`; }).join('')}
    </tbody></table>`;

  const pauses = sharedPauses(me, tops, A.raid || [], role === 'healers');
  const advice = coach(me, tops, { unit, role, raid: A.raid, raidBuffs: RAID_BUFF_RE, pauses, cds: cooldownRows(me, tops, A.night) });
  const gearRows = compareGear(me, tops), cons = consumeRows(me, tops), luck = luckOf(me, A.night || []);
  const gap = (avg(tops, s => s.perSec) || 0) - me.perSec;
  const diffCard = `<div class="card"><h3>Biggest differences</h3>${how('exact', `Numbers come straight from Warcraft Logs. Their column is an average of only ${tops.length} players, so one unusual kill can move it.`)}
      <p class="small muted" style="margin:2px 0 10px">You against ${label[group].toLowerCase()} (${tops.length} players)${gap > 0 ? ` – they do <b>${fmt(gap)} more ${unit}</b>` : ''}. The green/red number shows how far you are from them.</p>
      <div class="diff-grid"><div class="table-wrap">${statTable}</div>
      <div>${me.stats && me.stats.crit ? `<p class="small muted">Your crit rating: ${me.stats.crit}. Hit rating is not in the logs, so hit is judged from how often your attacks missed (rows above and in the gear check).</p>` : ''}</div></div>
    </div>`;

  const coachCard = `<div class="card"><h3>Rotation coach</h3>${how('est', `Worked out by comparing your casts with ${tops.length} players. It can't see fight jobs (kiting, interrupts, dispels, moving) – if a tip doesn't fit what you were asked to do, ignore it.`)}
      <p class="small muted" style="margin:2px 0 8px">What to change, spell by spell, based on what ${label[group].toLowerCase()} did on this boss. Most important first.</p>
      ${advice.length ? `<ol class="coach">${advice.map(a => `<li class="k-${a.kind}">${a.icon ? abilityIcon(a) : `<span class="ab-icon k-dot"></span>`}
        <div><b>${esc(a.title)}</b><p>${esc(a.text)}</p></div>${a.value > 0 ? `<span class="gain">+${fmt(a.value)} ${unit}</span>` : '<span></span>'}</li>`).join('')}</ol>`
        : '<p class="muted">Your rotation matches theirs – nothing clear to change. Look at gear and consumables below.</p>'}
    </div>`;

  const abil = compareAbilities(me, tops).filter(r => r.myPerSec > 0.5 || r.topPerSec > 0.5 || r.myCpm > 0.05 || r.topCpm > 0.05);
  // Kun relevante kolonner: miss vises kun hvis nogen faktisk misser, crit kun hvis der er crits
  const showMiss = abil.some(r => (r.myMiss || 0) > 0.005 || (r.topMiss || 0) > 0.005);
  const main = abil.filter(r => r.mine || r.topShare >= 0.02 || r.topCpm >= 0.5);
  const rare = abil.filter(r => !main.includes(r));
  // Celle: dit tal stort, deres under, forskellen ved siden af
  const two = (mine, theirs, show, d = '') => `<td class="num"><div class="two"><b>${mine == null ? '–' : show(mine)}</b>${d}<span>them ${theirs == null ? '–' : show(theirs)}</span></div></td>`;
  const gain = r => [r.valCrit, r.valMiss, r.valCasts].filter(v => v > 0.5).reduce((a, b) => a + b, 0);
  const gainTitle = r => [['crit', r.valCrit], ['misses', r.valMiss], ['more casts', r.valCasts]].filter(([, v]) => v > 0.5).map(([k, v]) => `+${fmt(v)} from ${k}`).join(', ');
  const row = r => `<tr class="${!r.mine ? 'missing' : ''}">
      <td class="spell">${abilityIcon(r)}<div><b>${esc(r.name)}</b><span class="small muted">${!r.mine ? '<span class="pill warn">you don\'t use it</span> ' : ''}used by ${r.usedBy} of ${r.of}</span></div></td>
      ${two(r.mine ? r.myPerSec : null, r.topPerSec, fmt, r.mine ? delta(r.myPerSec, r.topPerSec) : '')}
      ${two(r.mine ? r.myShare : null, r.topShare, v => pct(v, 0))}
      ${two(r.mine ? r.myCpm * me.dur / 60 : null, r.topCpm * me.dur / 60, fmt, r.mine ? delta(r.myCpm, r.topCpm, { rel: true }) : '')}
      ${two(r.myCrit, r.topCrit, v => pct(v, 0), delta(r.myCrit, r.topCrit, { asPct: true, digits: 0 }))}
      ${showMiss ? two(r.myMiss, r.topMiss, v => pct(v, 0), delta(r.myMiss, r.topMiss, { asPct: true, digits: 0, higherIsBetter: false })) : ''}
      ${two(r.myAvgHit, r.topAvgHit, fmt)}
      ${two(r.myAvgCrit, r.topAvgCrit, fmt)}
      <td class="num">${gain(r) > 0.5 ? `<span class="gain" title="${esc(gainTitle(r))}">+${fmt(gain(r))}</span>` : '<span class="muted">–</span>'}</td>
    </tr>`;
  const head = `<thead><tr><th>Spell</th><th class="num">${unit}</th><th class="num">Share</th><th class="num" title="Their casts are scaled to your fight length">Casts</th><th class="num">Crit</th>${showMiss ? '<th class="num">Missed</th>' : ''}<th class="num">Avg hit</th><th class="num">Avg crit</th><th class="num" title="${unit} you would gain by matching them on crit, misses and casts">You could gain</th></tr></thead>`;
  const abilTable = `<div class="card"><h3>Every spell</h3>${how('exact', `Your and their numbers are exact. “You could gain” is an estimate: it assumes your spell would do as much as theirs if you matched them.`)}
      <p class="small muted" style="margin:2px 0 10px">Your number on top, theirs (average of ${tops.length}) below. Ranks of the same spell are counted together. “You could gain” = ${unit} if you matched them – hover it for where it comes from.</p>
      <div class="table-wrap"><table class="cmp spells">${head}<tbody>${main.map(row).join('')}</tbody></table></div>
      ${rare.length ? `<details class="rare"><summary class="small muted">Spells only a few of them use (${rare.length})</summary><div class="table-wrap"><table class="cmp spells">${head}<tbody>${rare.map(row).join('')}</tbody></table></div></details>` : ''}
      ${missBreakdown(me)}
    </div>`;

  const auras = compareAuras(me, tops).filter(a => a.mine > 0.01 || a.top > 0.05);
  const aurasCard = `<div class="card table-wrap"><h3>Consumables &amp; buffs</h3>${how('exact', 'Uptime is exact. A buff can be missing because it wasn\'t available to you (world buffs, a class in the group), not only because you forgot it.')}
      <p class="small muted" style="margin-top:2px">Uptime during the fight, on you. Sorted by how much more they had it.</p>
      <table class="cmp"><thead><tr><th>Buff</th><th class="num">You</th><th class="num">Them</th><th class="num">Had it</th><th></th></tr></thead>
      <tbody>${auras.slice(0, 60).map(a => `<tr>
        <td>${abilityIcon(a)} ${esc(a.name)} ${a.consume ? '<span class="pill info">consumable</span>' : ''}</td>
        <td class="num">${upCell(a.mine)}</td><td class="num">${pct(a.top, 0)}</td><td class="num">${a.haveCount}/${a.of}</td>
        <td>${a.haveCount >= Math.ceil(a.of * 0.6) && a.mine < 0.3 ? '<span class="pill bad">missing</span>' : a.mine > 0.05 && a.haveCount <= a.of * 0.2 ? '<span class="pill">only you</span>' : ''}</td>
      </tr>`).join('')}</tbody></table></div>`;

  const castCompare = compareCasts(me, tops);
  const castsCard = castCompare.length ? `<div class="card table-wrap"><h3>Cooldowns, potions &amp; other casts</h3>
      <p class="small muted" style="margin-top:2px">Casts that do no damage themselves. Count per fight, you vs their average.</p>
      <table class="cmp"><thead><tr><th>Cast</th><th class="num">You</th><th class="num">Them</th><th class="num">Used by</th></tr></thead>
      <tbody>${castCompare.map(c => `<tr><td>${abilityIcon(c)} ${esc(c.name)}</td><td class="num">${c.mine}</td><td class="num">${fmt1(c.top)} ${delta(c.mine, c.top, { f: fmt1 })}</td><td class="num">${c.usedBy}/${tops.length}</td></tr>`).join('')}</tbody></table></div>` : '';

  const whoCard = `<div class="card table-wrap"><h3>Who you're compared with</h3>${how(group === 'peers' ? 'est' : 'exact', group === 'peers' ? 'Players a bit above your ranking with similar item level and kill time – picked automatically, so they may have had a different job in their raid.' : 'The top-ranked players for your class and spec on this boss, straight from Warcraft Logs.')}
      <table><thead><tr><th class="num">World rank</th><th>Player</th><th class="num">${unit}</th><th class="num">Time</th><th class="num">Item level</th><th class="num">Active</th><th class="num">Crit</th><th></th></tr></thead>
      <tbody>${tops.map(t => `<tr><td class="num muted">#${t.rk.rank}</td><td><b>${esc(t.rk.name)}</b> <span class="muted small">${esc(t.rk.guild || '')}</span></td>
        <td class="num">${fmt(t.fullPerSec)}</td><td class="num">${secs(t.fullDur * 1000)}${t.life ? ` <span title="${t.life.est ? 'Stopped casting – probably died' : 'Died'} at ${clock(t.life.first)}">💀</span>` : ''}</td><td class="num">${fmt1(t.gear && t.gear.ilvl || t.rk.il)}</td><td class="num">${pct(t.activePct)}</td><td class="num">${pct(t.critPct)}</td>
        <td><a href="https://www.warcraftlogs.com/reports/${esc(t.code)}#fight=${t.fight.id}&source=${t.actor.id}" target="_blank" rel="noopener">log ↗</a></td></tr>`).join('')}</tbody></table>
      ${A.dropped && A.dropped[group] ? `<p class="small muted" style="margin:8px 0 0">${A.dropped[group]} more left out because they were dead for a large part of their own kill.</p>` : ''}
      ${groups[other].length ? `<p class="small" style="margin:10px 0 0"><a href="#" data-group="${other}">Compare with ${label[other].toLowerCase()} instead →</a></p>` : ''}</div>`;

  // Simulator: den har vi ikke selv, men Parse Mirror kan køre WoWSims på netop dette kill
  const simCard = role === 'dps' ? `<div class="card"><h3>Simulate it</h3><p class="small" style="margin:4px 0 8px">What a new item, flask or raid buff is worth in ${unit} needs a simulator, and this site doesn't have one. Parse Mirror (made by the guild Nordens Paris) runs WoWSims on this exact kill in your browser.${me.life ? ' <b>You died here, and their simulation fights the whole kill</b>, so pick a kill you survived.' : ''}</p>
    <a class="btn small" href="https://parse-mirror.onrender.com/?r=${encodeURIComponent(rep.code)}&f=${fight.id}&s=${actor.id}&tab=Sim" target="_blank" rel="noopener">Open this kill in Parse Mirror ↗</a></div>` : '';
  const who = label[group].toLowerCase(), m2 = { ...me, cls, spec, role };
  return header + deathCard(me, unit) + ptabs([
    ['overview', 'Overview', fixFirst(me, tops, advice, gearRows, cons, unit) + gapCard(me, tops, unit, who, luck) + contextCard(me, tops, who, fight.name) + (role === 'tanks' ? tankCard(me, tops) : '') + diffCard + curveCard(me, tops, unit, who, A.raid || [])],
    ['rotation', 'Rotation', coachCard + pauseCard(me, pauses, unit) + cooldownCard(me, tops, A.night) + abilTable + timelineCard(me, tops, fight)],
    ['gear', 'Gear & consumables', gearCard(m2, tops, who) + consumeCard(me, tops, cons) + trinketTalentCard(m2, tops, unit, who) + aurasCard + castsCard + simCard],
    ['players', 'Players', whoCard],
  ]);
}

// Når der ingen at sammenligne med er: vis bare spillerens egne tal
function abilityOnly(me) {
  return `<div class="card table-wrap"><h3>Your spells</h3><table class="cmp"><thead><tr><th>Spell</th><th class="num">Per second</th><th class="num">Casts/min</th><th class="num">Crit %</th><th class="num">Miss %</th><th class="num">Avg hit</th><th class="num">Avg crit</th></tr></thead>
    <tbody>${me.abil.slice().sort((a, b) => b.total - a.total).map(a => `<tr><td>${abilityIcon(a)} ${esc(a.name)}</td><td class="num">${fmt(a.total / me.dur)}</td><td class="num">${fmt1(a.uses / (me.dur / 60))}</td>
      <td class="num">${pct(a.critPct)}</td><td class="num">${pct(a.missPct)}</td><td class="num">${fmt(a.avgNormal)}</td><td class="num">${fmt(a.avgCrit)}</td></tr>`).join('')}</tbody></table>${missBreakdown(me)}</div>`;
}

// Hvilken slags misses (miss, dodge, parry, resist…) og glancing/partial resist
function missBreakdown(me) {
  const by = {};
  let glance = 0, partial = 0, landed = 0;
  for (const a of me.abil) { for (const [k, v] of Object.entries(a.missBy || {})) by[k] = (by[k] || 0) + v; glance += a.glancing; partial += a.partialResist; landed += a.landed; }
  const parts = Object.entries(by).filter(([, v]) => v).map(([k, v]) => `${esc(k)}: ${v}`);
  if (glance) parts.push(`Glancing: ${glance} (${pct(glance / Math.max(1, landed))})`);
  if (partial) parts.push(`Partial resists: ${partial}`);
  return parts.length ? `<p class="small muted" style="margin:10px 0 0">Your attacks that did not land fully – ${parts.join(' · ')}</p>` : '';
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
  }).filter(c => c.mine || c.usedBy >= 2).sort((a, b) => (b.usedBy - a.usedBy) || (b.top - a.top)).slice(0, 30);
}

// Gear-tjek: item level, enchants og våben-buffs slot for slot, og hit målt på misses
function gearCard(me, tops, who) {
  if (!me.gear || !me.gear.items || !me.gear.items.length) return '';
  const rows = compareGear(me, tops);
  const todo = rows.filter(r => r.todo);
  const mm = meleeMiss(me), sm = spellMiss(me);
  const tm = tops.length ? meanOrNull(tops.map(meleeMiss).filter(x => x != null)) : null, ts = tops.length ? meanOrNull(tops.map(spellMiss).filter(x => x != null)) : null;
  const hitLine = (label, mine, theirs) => (mine == null ? '' : `<li><b>${label}:</b> ${pct(mine)} of yours did not land${theirs != null ? `, theirs ${pct(theirs)}` : ''}. ${theirs != null && mine - theirs > 0.03 ? '<span class="bad-txt">You need more hit.</span>' : theirs != null ? '<span class="ok-txt">Fine.</span>' : ''}</li>`);
  const item = g => g ? `<span style="color:${QUALITY[g.q] || 'inherit'}">${esc(g.name || 'item ' + g.id)}</span> <span class="muted small">${g.il || ''}</span>` : '<span class="muted">–</span>';
  return `<div class="card table-wrap"><h3>Gear check</h3>${how('exact', 'Items and enchants are exact. Hit: misses also include dodges, parries and resists, so a high number can be your position, not only missing hit rating.')}
    <p class="small muted" style="margin:2px 0 8px">Your item level ${fmt1(me.gear.ilvl)}${tops.length ? `, ${who} ${fmt1(meanOrNull(tops.map(t => t.gear && t.gear.ilvl).filter(Boolean)))}` : ''}. ${todo.length ? `<b class="bad-txt">${todo.length} thing${todo.length > 1 ? 's' : ''} to fix.</b>` : tops.length ? '<span class="ok-txt">Enchants look complete.</span>' : ''}</p>
    ${mm != null || sm != null ? `<h4>Hit</h4><ul class="hit">${hitLine('Melee / auto attacks', mm, tm)}${hitLine('Spells and abilities', sm, ts)}${hitGearLine(me, tops, me.cls, me.spec, me.role)}</ul>` : ''}
    <table class="cmp gear"><thead><tr><th>Slot</th><th>Your item</th><th>Your enchant</th>${tops.length ? '<th>Most used enchant</th><th class="num">Their ilvl</th>' : ''}<th></th></tr></thead>
    <tbody>${rows.filter(r => r.mine || r.n).map(r => `<tr class="${r.todo ? 'missing' : ''}"><td class="muted small">${esc(r.name)}</td><td>${item(r.mine)}</td>
      <td>${r.mine && r.mine.ench ? esc(r.mine.ench) : '<span class="muted">none</span>'}${r.mine && r.mine.temp ? `<div class="small muted">${esc(r.mine.temp)}</div>` : ''}</td>
      ${tops.length ? `<td>${r.ench.value ? `${esc(r.ench.value)} <span class="muted small">${r.ench.count}/${r.n}</span>` : '<span class="muted">none</span>'}${r.temp.value ? `<div class="small muted">${esc(r.temp.value)} ${r.temp.count}/${r.n}</div>` : ''}</td>
      <td class="num">${fmt1(r.topIl)} ${r.mine && r.topIl ? delta(r.mine.il, r.topIl, { f: fmt1 }) : ''}</td>` : ''}
      <td>${r.todo ? `<span class="pill bad">${esc(r.todo)}</span>` : r.hint ? `<span class="pill">${esc(r.hint)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---------- Trinkets & talents ----------
const TREES = { Warrior: ['Arms', 'Fury', 'Protection'], Paladin: ['Holy', 'Protection', 'Retribution'], Hunter: ['Beast Mastery', 'Marksmanship', 'Survival'],
  Rogue: ['Assassination', 'Combat', 'Subtlety'], Priest: ['Discipline', 'Holy', 'Shadow'], Shaman: ['Elemental', 'Enhancement', 'Restoration'],
  Mage: ['Arcane', 'Fire', 'Frost'], Warlock: ['Affliction', 'Demonology', 'Destruction'], Druid: ['Balance', 'Feral', 'Restoration'] };
const AUTO_RE = /^(melee|auto shot|shoot|wand)$/i;
// Alt hvad en spiller "har" i loggen: spells castet, buffs på sig, skade/healing fra noget
function featuresOf(s) {
  const m = new Map();
  const get = (name, icon) => m.get(name) || m.set(name, { name, icon, casts: 0, up: 0, perSec: 0 }).get(name);
  for (const c of s.casts || []) get(c.name, c.icon).casts += c.count;
  for (const a of s.auras || []) { const x = get(a.name, a.icon); x.up = Math.max(x.up, a.uptime); }
  for (const a of s.abil || []) if (!String(a.key || '').startsWith('pet:')) get(a.name, a.icon).perSec += a.total / s.dur;
  for (const k of [...m.keys()]) if (AUTO_RE.test(k)) m.delete(k);
  return m;
}
const featText = (f, unit) => [f.perSec >= 1 ? `${fmt(f.perSec)} ${unit}` : '', f.casts ? `${f.casts}× used` : '', f.up >= 0.01 ? `${pct(f.up, 0)} uptime` : ''].filter(Boolean).join(' · ');
const trinketsOf = s => ((s.gear && s.gear.items) || []).filter(g => g.slot === 12 || g.slot === 13);

function trinketTalentCard(me, tops, unit, who) {
  if (!tops.length) return '';
  const everyone = [me, ...tops];
  const feats = everyone.map(featuresOf);
  // --- Trinkets: hvem bruger hvad, og hvad gør den i loggen ---
  const tk = new Map();
  everyone.forEach((s, pi) => trinketsOf(s).forEach(g => { const x = tk.get(g.id) || tk.set(g.id, { ...g, who: [] }).get(g.id); if (!x.who.includes(pi)) x.who.push(pi); }));
  const claimed = new Set();
  const effects = t => {
    // Navne som alle med trinket'en har og ingen uden den har; ord fra trinket-navnet tæller først
    const holders = t.who, others = everyone.map((_, i) => i).filter(i => !holders.includes(i));
    if (!others.length) return [];
    const words = new Set(t.name.toLowerCase().split(/\W+/).filter(w => w.length > 3));
    const cands = [...feats[holders[0]].keys()].filter(n => !isConsume(n) && holders.every(i => feats[i].has(n)) && others.every(i => !feats[i].has(n)));
    const score = n => (n.toLowerCase().split(/\W+/).some(w => words.has(w)) ? 10 : 0) + (holders.length > 1 ? 2 : 0);
    const best = cands.sort((a, b) => score(b) - score(a)).filter(n => holders.length > 1 || score(n) >= 10).slice(0, 2);
    best.forEach(n => claimed.add(n));
    return best.map(n => { const xs = holders.map(i => feats[i].get(n));
      return { name: n, icon: xs[0].icon, perSec: mean(xs.map(x => x.perSec)), casts: Math.round(mean(xs.map(x => x.casts))), up: mean(xs.map(x => x.up)) }; });
  };
  const rows = [...tk.values()].map(t => ({ ...t, mine: t.who.includes(0), n: t.who.filter(i => i > 0).length, fx: effects(t) }))
    .sort((a, b) => b.n - a.n || (b.mine - a.mine) || b.il - a.il);
  const myT = rows.filter(r => r.mine), popular = rows.filter(r => !r.mine && r.n >= 2);
  const fxVal = r => r.fx.reduce((a, f) => a + f.perSec, 0);
  const tips = [];
  if (myT.length && popular.length) tips.push(`They mostly use <b>${popular.slice(0, 2).map(r => esc(r.name)).join('</b> and <b>')}</b> (${popular.slice(0, 2).map(r => `${r.n} of ${tops.length}`).join(', ')}) – you don't.`);
  const myVal = myT.reduce((a, r) => a + fxVal(r), 0), bestPop = popular.find(r => fxVal(r) > 0);
  if (bestPop && fxVal(bestPop) > myVal + 5) tips.push(`<b>${esc(bestPop.name)}</b> did about <b>${fmt(fxVal(bestPop))} ${unit}</b> by itself on this boss${myVal ? `; your trinkets about ${fmt(myVal)}` : ''}.`);
  if (myT.length && !popular.length) tips.push('<span class="ok-txt">Your trinkets match what they use.</span>');
  const tRow = r => `<tr class="${r.mine ? 'mine' : ''}"><td class="spell">${abilityIcon(r)}<div><b style="color:${QUALITY[r.q] || 'inherit'}">${esc(r.name || 'item ' + r.id)}</b><span class="small muted">item level ${r.il || '–'}</span></div></td>
    <td>${r.mine ? '<span class="pill">you</span> ' : ''}${r.n ? `${r.n} of ${tops.length}` : '<span class="muted">none of them</span>'}</td>
    <td>${r.fx.length ? r.fx.map(f => `<div class="fx">${abilityIcon(f)} ${esc(f.name)} <span class="muted small">${featText(f, unit)}</span></div>`).join('') : '<span class="muted small">passive stats, or not visible in the log</span>'}</td></tr>`;
  // --- Talents: point pr. træ, og spells/buffs der afslører talents ---
  const trees = TREES[me.cls] || null;
  const withTal = tops.filter(t => t.tal);
  const split = t => t.map((v, i) => `<span title="${esc(trees ? trees[i] : '')}">${v}</span>`).join('/');
  const commonSplit = withTal.length ? Object.entries(withTal.reduce((a, t) => ((a[t.tal.join('/')] = (a[t.tal.join('/')] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1])[0] : null;
  const talLine = me.tal || withTal.length ? `<p>Talent points${trees ? ` (${trees.join(' / ')})` : ''}: you <b>${me.tal ? split(me.tal) : '–'}</b>${commonSplit ? `, most of them <b>${commonSplit[0]}</b> (${commonSplit[1]} of ${withTal.length})` : ''}.${me.tal && commonSplit && me.tal.join('/') !== commonSplit[0] ? ' <span class="bad-txt">Different build.</span>' : ''}</p>` : '';
  const need = Math.max(2, Math.ceil(tops.length * 0.6));
  const theyHave = [...new Set(feats.slice(1).flatMap(f => [...f.keys()]))]
    .filter(n => !claimed.has(n) && !isConsume(n) && !feats[0].has(n))
    .map(n => { const xs = feats.slice(1).filter(f => f.has(n)).map(f => f.get(n)); return { name: n, icon: xs[0].icon, k: xs.length, casts: Math.round(mean(xs.map(x => x.casts))), up: mean(xs.map(x => x.up)), perSec: mean(xs.map(x => x.perSec)) }; })
    .filter(x => x.k >= need).sort((a, b) => b.k - a.k || b.perSec - a.perSec).slice(0, 8);
  const onlyMe = [...feats[0].values()].filter(f => !claimed.has(f.name) && !isConsume(f.name) && feats.slice(1).every(o => !o.has(f.name)) && (f.casts >= 2 || f.perSec >= 5 || f.up >= 0.1)).slice(0, 6);
  const hint = x => `<li>${abilityIcon(x)} <b>${esc(x.name)}</b> <span class="muted small">${x.k ? `${x.k} of ${tops.length} · ` : ''}${featText(x, unit)}</span></li>`;
  return `<div class="card"><h3>Trinkets &amp; talents</h3>${how('guess', 'Which trinkets people wear is exact. What a trinket did, and which talents you are missing, is guessed from what shows in the log – a passive effect or an un-cast talent is invisible.')}
    <p class="small muted" style="margin:2px 0 10px">What you and ${who} wear on <b>this boss</b>. Trinket picks often change per boss (beasts, bleeds, undead, AoE …), so check each boss. “In the log” is what the trinket did here, found by matching who wears it.</p>
    ${tips.length ? `<ul class="notes">${tips.map(t => `<li>${t}</li>`).join('')}</ul>` : ''}
    <div class="table-wrap"><table class="cmp spells trinkets"><thead><tr><th>Trinket</th><th>Worn by</th><th>In the log <span class="sure guess" title="Matched by who wears it – could be wrong">guess</span></th></tr></thead><tbody>${rows.map(tRow).join('')}</tbody></table></div>
    <h4 style="margin-top:16px">Talents</h4>
    ${talLine}
    ${theyHave.length ? `<p class="small" style="margin-bottom:4px"><b>They use this, you never do</b> <span class="muted">– usually a talent you skipped (like Inner Focus), a racial or an item:</span></p><ul class="hints">${theyHave.map(hint).join('')}</ul>` : '<p class="small ok-txt">No spells or buffs that most of them use and you don\'t – your talents look similar.</p>'}
    ${onlyMe.length ? `<p class="small" style="margin:10px 0 4px"><b>You use this, none of them do</b> <span class="muted">– a racial, a talent or a spell they skip. Is it worth the global cooldown?</span></p><ul class="hints">${onlyMe.map(hint).join('')}</ul>` : ''}
    ${!me.tal && !withTal.length ? '<p class="small muted">Exact talent points per tree are being collected from the logs and will show here after the next updates.</p>' : ''}
  </div>`;
}

// ---------- Tidslinje: cooldowns, pauser og åbning, i rigtig tid ----------
// TL holder tilstanden, så zoom og valg af spiller kan tegnes om uden at hente data igen.
let TL = null;
function timelineCard(me, tops, fight) {
  if (!me.events || !me.events.length) return '';
  TL = { me, others: tops.filter(t => t.events && t.events.length), fight, zoom: 0, who: 0 };
  return `<div class="card" id="timeline">${timelineInner()}</div>`;
}
function timelineInner() {
  const { me, others, fight, zoom, who } = TL;
  const other = others[who] || null;
  const myLen = fight.endTime - fight.startTime, otherLen = other ? (other.fullDur || other.dur) * 1000 : 0;
  const full = Math.max(myLen, otherLen);
  const len = zoom ? Math.min(zoom * 1000, full) : full;
  const step = len <= 20e3 ? 2e3 : len <= 60e3 ? 5e3 : len <= 180e3 ? 15e3 : 30e3;
  const pos = t => (t / len * 100).toFixed(3) + '%';
  const ticks = [];
  for (let t = 0; t <= len + 1; t += step) ticks.push(t);
  const axis = `<div class="tl-row axis"><span></span><div class="tl-axis">${ticks.map(t => `<span style="left:${pos(t)}">${secs(t)}</span>`).join('')}</div></div>`;
  const grid = `<div class="tl-grid">${ticks.map(t => `<i style="left:${pos(t)}"></i>`).join('')}</div>`;
  const nameOf = (s, id) => (s.abilityById && s.abilityById.get(id)) || (me.abilityById && me.abilityById.get(id)) || { name: '#' + id };
  const lane = (s, ownLen, label) => {
    const evs = s.events.filter(e => e.timestamp <= len);
    const byAb = new Map();
    for (const e of s.events) (byAb.get(e.abilityGameID) || byAb.set(e.abilityGameID, []).get(e.abilityGameID)).push(e.timestamp);
    const cds = [...byAb.entries()].filter(([, ts]) => ts.length <= 12).sort((a, b) => a[1][0] - b[1][0]);
    const gaps = pausesOf(s, 2500);
    const dead = ((s.life && s.life.spans) || []).filter(([a]) => a < len);
    const inView = gaps.filter(g => g.from < len);
    const over = ownLen < len ? `<span class="tl-over" style="left:${pos(ownLen)}" title="Fight over at ${secs(ownLen)}"></span>` : '';
    const castsLane = zoom ? `<div class="tl-row"><span class="tl-name"><b>Every cast</b></span><div class="tl-lane icons">${grid}${evs.map(e => { const ab = nameOf(s, e.abilityGameID);
      return `<span class="tl-ic" style="left:${pos(e.timestamp)}" title="${esc(ab.name)} at ${secs(e.timestamp)}">${ab.icon ? `<img src="${esc(ICON(ab.icon))}" alt="" loading="lazy">` : ''}</span>`; }).join('')}${over}</div></div>` : '';
    return `<div class="tl-block"><div class="tl-head"><b>${esc(label)}</b> <span class="small muted">${evs.length} casts${zoom ? ` in the first ${secs(len)}` : ''} · ${inView.length} pauses of 2.5 s+ · ${secs(inView.reduce((a, g) => a + Math.min(g.to, len) - g.from, 0))} without casting${ownLen < len ? ` · kill at ${secs(ownLen)}` : ''}</span></div>
      <div class="tl-row"><span class="tl-name muted small">Pauses</span><div class="tl-lane gaps">${grid}${inView.map(g => `<span class="tl-gap" style="left:${pos(g.from)};width:${((Math.min(g.to, len) - g.from) / len * 100).toFixed(3)}%" title="No casts ${secs(g.from)}–${secs(g.to)} (${(g.len / 1000).toFixed(1)}s)"></span>`).join('')}${dead.map(([a, b]) => `<span class="tl-dead" style="left:${pos(a)};width:${((Math.min(b, len) - a) / len * 100).toFixed(3)}%" title="Dead ${secs(a)}–${secs(b)}">💀</span>`).join('')}${over}</div></div>
      ${castsLane}
      ${cds.map(([id, ts]) => { const ab = nameOf(s, id); const shown = ts.filter(t => t <= len);
        return `<div class="tl-row"><span class="tl-name">${ab.icon ? abilityIcon(ab) : ''} ${esc(ab.name)} <span class="muted small">×${ts.length} · first ${secs(ts[0])}</span></span><div class="tl-lane">${grid}${shown.map(t =>
          `<span class="tl-mark" style="left:${pos(t)}" title="${esc(ab.name)} at ${secs(t)}"></span>`).join('')}${over}</div></div>`; }).join('')}
    </div>`;
  };
  // Åbning: de første casts side om side
  const N = 12;
  const first = s => s.events.slice(0, N).map(e => ({ t: e.timestamp, ab: nameOf(s, e.abilityGameID), id: e.abilityGameID }));
  const a = first(me), b = other ? first(other) : [];
  const cell = x => (x ? `<span class="op">${x.ab.icon ? abilityIcon(x.ab) : ''}<span>${esc(x.ab.name)}</span><span class="muted small">${secs(x.t)}</span></span>` : '<span class="muted">–</span>');
  const opener = `<h4 style="margin-top:18px">Opener – first ${N} casts</h4>
    ${other && a.length >= 6 && b.length >= 6 ? `<p class="small muted" style="margin-top:0">Your 6th cast came at <b>${secs(a[5].t)}</b>, theirs at <b>${secs(b[5].t)}</b>` + (a.length >= N && b.length >= N ? `; your ${N}th at <b>${secs(a[N - 1].t)}</b>, theirs at <b>${secs(b[N - 1].t)}</b>.` : '.') + ' Rows where you did something different are marked.</p>' : ''}
    <div class="table-wrap"><table class="cmp opener"><thead><tr><th class="num">#</th><th>You</th>${other ? `<th>${esc(other.rk ? `#${other.rk.rank} ${other.rk.name}` : 'Them')}</th>` : ''}</tr></thead><tbody>
    ${Array.from({ length: Math.max(a.length, b.length) }, (_, i) => `<tr class="${other && a[i] && b[i] && a[i].ab.name !== b[i].ab.name ? 'diff' : ''}"><td class="num muted">${i + 1}</td><td>${cell(a[i])}</td>${other ? `<td>${cell(b[i])}</td>` : ''}</tr>`).join('')}
    </tbody></table></div>`;
  const zooms = [[20, 'First 20 s'], [60, 'First 60 s'], [0, 'Whole fight']];
  return `<div class="row"><h3>Cooldowns, downtime &amp; opener</h3><span class="spacer"></span>
      <div class="seg-mini">${zooms.map(([z, l]) => `<button class="${z === zoom ? 'on' : ''}" data-tlzoom="${z}">${l}</button>`).join('')}</div>
    ${how("exact", "Every cast and its time is exact. Red pauses are an estimate: the log doesn't show cast times, so channels and the global cooldown are filled in from known spell lengths.")}
      ${others.length > 1 ? `<select data-change="tlwho" aria-label="Compare with">${others.map((o, i) => `<option value="${i}" ${i === who ? 'selected' : ''}>vs #${o.rk.rank} ${esc(o.rk.name)}</option>`).join('')}</select>` : ''}</div>
    <p class="small muted" style="margin:2px 0 4px">Real time, same scale for both, so you can compare pace directly. Each mark is a cast – hover for the time. Red = 2.5 s or more doing nothing (channels like Mind Flay and the global cooldown count as busy).${zoom ? ' “Every cast” shows your rotation in order.' : ' Zoom in to see every cast.'}</p>
    ${axis}${lane(me, myLen, 'You')}${other ? lane(other, otherLen, `#${other.rk.rank} ${other.rk.name}`) : ''}${opener}`;
}

// ---------- Raid-strats: hele raidet mod de hurtigste guilds på samme boss ----------
const ROLE_NAME = { tank: 'Tanks', healer: 'Healers', melee: 'Melee', ranged: 'Ranged' };
function raidStats(s) {
  const by = r => s.players.filter(p => p.role === r);
  const dps = s.players.reduce((a, p) => a + p.dps, 0), hps = s.players.reduce((a, p) => a + p.hps, 0);
  const il = s.players.map(p => p.il).filter(Boolean);
  const bossT = s.targets[0];
  const total = s.targets.reduce((a, t) => a + t.total, 0) || 1;
  return {
    dur: s.dur, dps, hps, il: il.length ? mean(il) : null,
    n: s.players.length, tank: by('tank').length, healer: by('healer').length, melee: by('melee').length, ranged: by('ranged').length,
    meleeDps: by('melee').reduce((a, p) => a + p.dps, 0) + by('tank').reduce((a, p) => a + p.dps, 0), rangedDps: by('ranged').reduce((a, p) => a + p.dps, 0),
    deaths: s.deaths.length, firstDeath: s.deaths.length ? Math.min(...s.deaths.map(d => d.t)) : null, taken: s.takenPerSec,
    bossShare: bossT ? bossT.total / total : null,
  };
}
// Andel af skaden på en fjende, og hvor meget af den der kom fra melee (inkl. tanks)
const tShare = (s, name) => { const total = s.targets.reduce((a, t) => a + t.total, 0) || 1; const t = s.targets.find(x => x.name === name); return t ? t.total / total : 0; };
const tMelee = (s, name) => { const t = s.targets.find(x => x.name === name); if (!t || !s.split) return null; const known = (t.melee || 0) + (t.ranged || 0) + (t.tank || 0); return known ? ((t.melee || 0) + (t.tank || 0)) / known : null; };

function raidCompareCard(ours, rep, f, file) {
  const kills = ((file && file.kills) || []).filter(k => k.s);
  const head = `<div class="row"><h3>Strategy vs the fastest guilds</h3><span class="spacer"></span>
    <select data-change="pickRaidBoss" aria-label="Boss">${rep.kills.map(k => `<option value="${k.id}" ${k.id === f.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></div>${how("est", "Damage per enemy and setup are exact. Melee vs ranged is split by class and spec, and fewer guilds may be shown on bosses with few logged kills – a different strategy can also just be a different group.")}`;
  if (!ours) return `<div class="card">${head}<p class="muted">This kill is not analysed yet.</p></div>`;
  const me = raidStats(ours);
  if (!kills.length) return `<div class="card">${head}<p class="muted">The fastest kills of ${esc(f.name)} are in the queue. They are fetched after Topform's own fights – check back in an hour or two.</p></div>`;
  const them = kills.map(k => ({ k, st: raidStats(k.s) }));
  const avg = key => mean(them.map(x => x.st[key]).filter(v => v != null));
  const rows = [
    ['Kill time', 'dur', v => secs(v * 1000), false],
    ['Raid DPS', 'dps', fmt, true], ['Raid HPS', 'hps', fmt, null],
    ['Average item level', 'il', fmt1, true],
    ['Tanks', 'tank', fmt1, null], ['Healers', 'healer', fmt1, null], ['Melee', 'melee', fmt1, null], ['Ranged', 'ranged', fmt1, null],
    ['DPS from melee + tanks', 'meleeDps', fmt, true], ['DPS from ranged', 'rangedDps', fmt, true],
    ['Damage on the boss itself', 'bossShare', v => pct(v, 0), null],
    ['Deaths', 'deaths', fmt1, false], ['First death', 'firstDeath', v => (v == null ? 'none' : secs(v * 1000)), true],
    ['Damage taken / s', 'taken', fmt, false],
  ];
  const cell = (v, show) => (v == null ? '<span class="muted">–</span>' : show(v));
  const table = `<div class="table-wrap"><table class="vs"><thead><tr><th></th><th class="num">Topform</th><th class="num hl">Fastest ${them.length} avg</th>
      ${them.map(x => `<th class="num" title="${esc(x.k.server || '')}">#${x.k.rank} ${esc(x.k.guild.length > 14 ? x.k.guild.slice(0, 13) + '…' : x.k.guild)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(([name, key, show, hib]) => { const a = avg(key);
      return `<tr><td>${esc(name)}</td><td class="num"><b>${cell(me[key], show)}</b> ${hib == null || me[key] == null ? '' : delta(me[key], a, { higherIsBetter: hib, f: key === 'dur' || key === 'firstDeath' ? v => secs(v * 1000) : key === 'bossShare' ? null : show, asPct: key === 'bossShare' })}</td>
        <td class="num hl">${cell(a, show)}</td>${them.map(x => `<td class="num">${cell(x.st[key], show)}</td>`).join('')}</tr>`; }).join('')}
    </tbody></table></div>`;

  // Fjender: hvor lægger de skaden, og med hvem?
  const names = [...new Set([...ours.targets.map(t => t.name), ...kills.flatMap(k => k.s.targets.map(t => t.name))])];
  const trows = names.map(name => ({ name, mine: tShare(ours, name), top: mean(kills.map(k => tShare(k.s, name))), have: kills.filter(k => tShare(k.s, name) > 0).length,
    myMelee: tMelee(ours, name), topMelee: meanOrNull(kills.map(k => tMelee(k.s, name)).filter(v => v != null)) }))
    .filter(r => r.mine >= 0.01 || r.top >= 0.01).sort((a, b) => Math.max(b.mine, b.top) - Math.max(a.mine, a.top)).slice(0, 12);
  const bar = v => (v == null ? '<span class="muted">–</span>' : `<span class="split"><i style="width:${Math.round(v * 100)}%"></i></span> ${pct(v, 0)}`);
  const targets = `<h4>Where the damage goes</h4>
    <p class="small muted" style="margin-top:0">Share of all damage done on each enemy, and how much of that came from melee and tanks (the rest is ranged).</p>
    <div class="table-wrap"><table class="cmp"><thead><tr><th>Enemy</th><th class="num">Topform</th><th class="num">Fastest</th><th>Melee share, Topform</th><th>Melee share, fastest</th></tr></thead><tbody>
    ${trows.map(r => `<tr><td>${esc(r.name)}${r.have < Math.ceil(kills.length / 2) && r.mine > 0.01 ? ' <span class="pill">not killed by most</span>' : ''}</td>
      <td class="num">${pct(r.mine, 1)}</td><td class="num">${pct(r.top, 1)} ${delta(r.mine, r.top, { asPct: true, higherIsBetter: r.top > r.mine ? true : false })}</td>
      <td>${bar(r.myMelee)}</td><td>${bar(r.topMelee)}</td></tr>`).join('')}</tbody></table></div>`;

  // Klasser
  const classes = [...new Set([...ours.players, ...kills.flatMap(k => k.s.players)].map(p => `${p.spec} ${p.cls}`))];
  const ccount = (s, c) => s.players.filter(p => `${p.spec} ${p.cls}` === c).length;
  const crows = classes.map(c => ({ c, cls: c.split(' ').pop(), mine: ccount(ours, c), top: mean(kills.map(k => ccount(k.s, c))) })).filter(r => r.mine || r.top >= 0.4)
    .sort((a, b) => b.top - a.top || b.mine - a.mine);
  const comp = `<h4>Raid setup</h4><div class="table-wrap"><table class="cmp"><thead><tr><th>Spec</th><th class="num">Topform</th><th class="num">Fastest avg</th><th></th></tr></thead><tbody>
    ${crows.map(r => `<tr><td><span class="cls-dot" style="--cls:${CLASS_COLOR[r.cls] || '#888'}"></span>${esc(r.c)}</td><td class="num">${r.mine}</td><td class="num">${fmt1(r.top)}</td>
      <td>${r.top - r.mine >= 1 ? `<span class="pill warn">they bring ${fmt1(r.top - r.mine)} more</span>` : r.mine - r.top >= 1.5 ? `<span class="pill">you bring ${fmt1(r.mine - r.top)} more</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;

  // Konklusioner i klar tekst
  const notes = [];
  const a = k => avg(k);
  if (me.dur - a('dur') > 15) notes.push(`They kill it <b>${secs((me.dur - a('dur')) * 1000)}</b> faster (${secs(a('dur') * 1000)} vs ${secs(me.dur * 1000)}), with ${fmt(a('dps') - me.dps)} more raid DPS.`);
  if (a('melee') - me.melee >= 1.5) notes.push(`They bring <b>${fmt1(a('melee') - me.melee)} more melee</b> (${fmt1(a('melee'))} vs ${me.melee}) and ${fmt1(a('ranged'))} ranged vs your ${me.ranged}.`);
  else if (a('ranged') - me.ranged >= 1.5) notes.push(`They bring <b>${fmt1(a('ranged') - me.ranged)} more ranged</b> (${fmt1(a('ranged'))} vs ${me.ranged}).`);
  if (me.healer - a('healer') >= 1) notes.push(`You run ${me.healer} healers, they run ${fmt1(a('healer'))}. Fewer healers means more DPS – their raid takes ${fmt(a('taken'))} damage a second, yours ${fmt(me.taken)}.`);
  for (const r of trows) {
    if (r.topMelee != null && r.myMelee != null && r.topMelee - r.myMelee > 0.2 && r.top > 0.03) notes.push(`<b>${esc(r.name)}</b>: ${pct(r.topMelee, 0)} of their damage on it is melee, yours ${pct(r.myMelee, 0)}. They send melee onto it.`);
    else if (r.topMelee != null && r.myMelee != null && r.myMelee - r.topMelee > 0.2 && r.top > 0.03) notes.push(`<b>${esc(r.name)}</b>: they kill it mostly with ranged (${pct(1 - r.topMelee, 0)}), yours is ${pct(1 - r.myMelee, 0)} ranged.`);
    if (r.mine - r.top > 0.05) notes.push(`You put ${pct(r.mine, 0)} of your damage into <b>${esc(r.name)}</b>, they only ${pct(r.top, 0)}` + (r.have < kills.length ? ` (${kills.length - r.have} of ${kills.length} skip it).` : '.'));
    else if (r.top - r.mine > 0.05) notes.push(`They put ${pct(r.top, 0)} of their damage into <b>${esc(r.name)}</b>, you ${pct(r.mine, 0)}.`);
  }
  if (me.deaths - a('deaths') >= 1.5) notes.push(`You had <b>${me.deaths} deaths</b>, they ${fmt1(a('deaths'))}.` + (me.firstDeath != null ? ` First death after ${secs(me.firstDeath * 1000)}.` : ''));
  for (const c of crows.filter(r => r.top - r.mine >= 1.5).slice(0, 2)) notes.push(`Most of them bring ${fmt1(c.top)} ${esc(c.c)}s, you ${c.mine}.`);

  return `<div class="card">${head}
    <p class="small muted" style="margin:2px 0 10px">Your ${esc(f.name)} kill against the ${kills.length} fastest ${esc(f.name)} kills in the world (one per guild, same raid size).</p>
    ${notes.length ? `<ul class="notes">${notes.slice(0, 8).map(n => `<li>${n}</li>`).join('')}</ul>` : '<p class="ok-txt">Your setup and damage spread look like theirs.</p>'}
    ${table}${targets}${comp}
    <p class="small muted">Their logs: ${kills.map(k => `<a href="https://www.warcraftlogs.com/reports/${esc(k.code)}#fight=${k.fightID}" target="_blank" rel="noopener">${esc(k.guild)} ↗</a>`).join(' · ')}</p></div>`;
}

// ---------- Kurve gennem kampen: hvornår falder du af i forhold til dem? ----------
// Groft regnet: hvert cast tæller med det, spellen gør i gennemsnit pr. cast (DoTs og HoTs tælles når de castes).
// Auto attacks og procs (uden casts) fordeles jævnt. Kampene deles i lige store bidder, så forskellige kamplængder kan sammenlignes.
const BUCKETS = 12;
// part: kun den første del af kampen (når du døde undervejs, sammenlignes med samme del af deres kamp)
function fightCurve(s, part = 1) {
  if (!s.ev || !s.ev.length) return null;
  const durMs = s.dur * part * 1000, bucketSec = s.dur * part / BUCKETS;
  const perCast = new Map(), castIds = new Set(s.ev.map(([, id]) => id));
  for (const a of s.abil) if (a.uses && !String(a.key).startsWith('pet:')) perCast.set(a.id, (perCast.get(a.id) || 0) + a.total / a.uses);
  const counted = s.abil.filter(a => perCast.has(a.id) && castIds.has(a.id) && !String(a.key).startsWith('pet:')).reduce((x, a) => x + a.total, 0);
  const base = Math.max(0, s.total - counted) * part / BUCKETS; // auto attacks, procs, pets
  const amount = Array(BUCKETS).fill(base), casts = Array.from({ length: BUCKETS }, () => new Map());
  for (const [t, id] of s.ev) {
    if (t > durMs) continue;
    const b = Math.min(BUCKETS - 1, Math.max(0, Math.floor(t / durMs * BUCKETS)));
    amount[b] += perCast.get(id) || 0;
    casts[b].set(id, (casts[b].get(id) || 0) + 1);
  }
  return { rate: amount.map(a => a / bucketSec), casts, bucketSec, perCast };
}
function curveCard(me, tops, unit, who, raid = []) {
  const mine = fightCurve(me);
  // Døde du og kom ikke op igen, er resten af deres kamp ikke med
  const part = me.life && me.life.back == null ? me.dur / me.fullDur : 1;
  const theirs = tops.map(t => fightCurve(t, part)).filter(Boolean);
  if (!mine || !theirs.length) return '';
  const avgRate = mine.rate.map((_, i) => mean(theirs.map(c => c.rate[i])));
  const ratio = mine.rate.map((v, i) => (avgRate[i] ? v / avgRate[i] : 1));
  const smooth = ratio.map((_, i) => mean(ratio.slice(Math.max(0, i - 1), i + 2)));
  const third = Math.floor(BUCKETS / 3);
  const early = mean(ratio.slice(0, third)), late = mean(ratio.slice(-third));
  const at = i => secs(i / BUCKETS * me.dur * 1000);
  // Svageste stræk (3 bidder)
  let worst = 0;
  for (let i = 0; i <= BUCKETS - 3; i++) if (mean(ratio.slice(i, i + 3)) < mean(ratio.slice(worst, worst + 3))) worst = i;
  const W = [worst, worst + 1, worst + 2];
  const fall = smooth.findIndex((v, i) => i >= 2 && v < early - 0.15 && mean(smooth.slice(i)) < early - 0.1);

  // Hvorfor: casts pr. minut i det svage stræk, dig mod dem og mod dig selv i starten
  const cpm = (c, idx, id) => idx.reduce((a, i) => a + (c.casts[i].get(id) || 0), 0) / (idx.length * c.bucketSec / 60);
  const firstIdx = [...Array(third).keys()].filter(i => !W.includes(i));
  const ids = new Set([...W.flatMap(i => [...mine.casts[i].keys()]), ...theirs.flatMap(c => W.flatMap(i => [...c.casts[i].keys()]))]);
  const nameOf = id => (me.abilityById && me.abilityById.get(id)) || (tops.find(t => t.abilityById && t.abilityById.get(id)) || { abilityById: new Map() }).abilityById.get(id) || { name: '#' + id };
  const reasons = [...ids].map(id => {
    const my = cpm(mine, W, id), them = mean(theirs.map(c => cpm(c, W, id))), myStart = firstIdx.length ? cpm(mine, firstIdx, id) : null;
    const per = mine.perCast.get(id) || mean(theirs.map(c => c.perCast.get(id) || 0));
    return { id, ab: nameOf(id), my, them, myStart, value: (them - my) * per / 60 };
  }).filter(r => r.value > 0.5 && r.them - r.my > 0.3).sort((a, b) => b.value - a.value).slice(0, 4);
  const myCastsW = W.reduce((a, i) => a + [...mine.casts[i].values()].reduce((x, y) => x + y, 0), 0) / (3 * mine.bucketSec / 60);
  const myCastsStart = firstIdx.length ? firstIdx.reduce((a, i) => a + [...mine.casts[i].values()].reduce((x, y) => x + y, 0), 0) / (firstIdx.length * mine.bucketSec / 60) : null;
  const themCastsW = mean(theirs.map(c => W.reduce((a, i) => a + [...c.casts[i].values()].reduce((x, y) => x + y, 0), 0) / (3 * c.bucketSec / 60)));

  // Resumé i klar tekst
  const pctTxt = v => Math.round(v * 100) + '%';
  const lines = [];
  if (early - late > 0.12) lines.push(`You start strong – <b>${pctTxt(early)}</b> of their ${unit} in the first third – but end at <b>${pctTxt(late)}</b> in the last third.` + (fall > 0 ? ` The drop starts around <b>${at(fall)}</b>.` : ''));
  else if (late - early > 0.12) lines.push(`You start slow – <b>${pctTxt(early)}</b> of their ${unit} in the first third – and catch up to <b>${pctTxt(late)}</b> at the end. Look at your opener and pre-pots.`);
  else lines.push(`You stay at about <b>${pctTxt(mean(ratio))}</b> of their ${unit} the whole fight – no clear drop.`);
  lines.push(`Your weakest part is <b>${at(worst)}–${at(worst + 3)}</b>, at ${pctTxt(mean(ratio.slice(worst, worst + 3)))} of their ${unit}.`);

  // Mechanic eller rotation? Hvor travlt havde resten af jeres raid det i samme sekunder?
  const durMs = me.dur * 1000, bMs = durMs / BUCKETS;
  const busyOf = s => {
    if (!s || !s.ev || s.ev.length < 10) return null;
    const names = new Map((s.casts || []).map(c => [c.id, c.name]));
    const idle = new Array(BUCKETS).fill(0);
    for (const g of idleGaps(s === me ? s.ev : cutEv(s.ev, me.life), null, id => names.get(id), durMs, 2000))
      for (let i = 0; i < BUCKETS; i++) idle[i] += Math.max(0, Math.min(g.to, (i + 1) * bMs) - Math.max(g.from, i * bMs));
    // Stykker hvor en raider selv lå død, siger intet om mekanikker: de tæller ikke med
    const gone = new Array(BUCKETS).fill(0);
    if (s !== me) for (const [a, b] of (s.life && s.life.spans) || []) for (let i = 0; i < BUCKETS; i++) { const x = aliveAt(a, me.life) ?? 0, y = aliveAt(b, me.life) ?? durMs; gone[i] += Math.max(0, Math.min(y, (i + 1) * bMs) - Math.max(x, i * bMs)); }
    return idle.map((v, i) => (gone[i] > bMs * 0.3 ? null : 1 - v / bMs));
  };
  const seen = xs => { const ok = xs.filter(v => v != null); return ok.length ? mean(ok) : 1; };
  const raidBusyAll = raid.map(busyOf).filter(Boolean);
  // Hver spiller mod sig selv: 100% = så travlt som de plejer i den kamp
  const raidRel = raidBusyAll.length >= 4 ? Array.from({ length: BUCKETS }, (_, i) => seen(raidBusyAll.map(b => (b[i] == null ? null : b[i] / (seen(b) || 1))))) : null;
  const myBusy = busyOf(me);
  let mechanic = '';
  if (raidRel) {
    const rW = mean(W.map(i => raidRel[i]));
    const idleW = myBusy ? W.reduce((a, i) => a + (1 - myBusy[i]) * bMs, 0) / 1000 : 0;
    const dips = raidRel.map((v, i) => (v < 0.85 && i > 0 ? i : -1)).filter(i => i >= 0); // ikke selve pullet
    if (rW < 0.88) lines.push(`<b>Probably a mechanic:</b> the rest of your raid also cast <b>${relPct(rW, 1)} less</b> than normal in ${at(worst)}–${at(worst + 3)} – moving, adds, a phase or the boss out of reach. It isn't only you, but the top players lose less here: pre-place DoTs/HoTs before it and use instant spells while moving.`);
    else lines.push(`<b>Probably your rotation:</b> the rest of your raid kept casting as normal in ${at(worst)}–${at(worst + 3)} (${pctTxt(rW)} of their usual), so nothing in the fight forced a stop for most people.` + (idleW >= 3 ? ` You stood without casting for about <b>${Math.round(idleW)} s</b> there – mana, moving on your own, or waiting?${unit === 'HPS' ? ' (Healers sometimes wait for damage – compare with the other healers in the raid.)' : ''}` : ' Look at what you cast there (below).'));
    if (dips.length && dips.some(i => !W.includes(i))) mechanic = `Your raid casts less at ${dips.map(i => `${at(i)}–${at(i + 1)}`).join(', ')} – likely mechanics.`;
  }
  if (themCastsW - myCastsW > 3) lines.push(`There you cast <b>${relPct(myCastsW, themCastsW)} fewer spells</b> than them` + (myCastsStart && myCastsStart - myCastsW > 3 ? `, and ${relPct(myCastsW, myCastsStart)} fewer than you yourself did early in the fight.` : '.'));
  if (mechanic) lines.push(mechanic);
  for (const r of reasons) lines.push(`<b>${esc(r.ab.name)}</b>: ` + (r.my < 0.05 ? "you didn't cast it there at all" : `you cast it ${relPct(r.my, r.them)} less than them there`) + (r.myStart != null && r.myStart - r.my > 0.5 ? ` (and ${relPct(r.my, r.myStart)} less than you did at the start)` : '') + ` – about <span class="gain">+${fmt(r.value)} ${unit}</span> in that part.`);

  // Striber under grafen: hvor meget af tiden der blev castet, dig og resten af raidet
  const raidAbs = raidBusyAll.length >= 4 ? Array.from({ length: BUCKETS }, (_, i) => seen(raidBusyAll.map(b => b[i]))) : null;
  const strip = (label, vals, cls) => `<div class="act-row"><span class="small muted">${label}</span>${vals.map((v, i) => `<i class="${cls(i, v)}" style="--a:${Math.max(0.12, v).toFixed(2)}" title="${at(i)}–${at(i + 1)}: busy ${pctTxt(v)} of the time"></i>`).join('')}</div>`;
  const strips = raidAbs || myBusy ? `<div class="act">${raidAbs ? strip('Rest of raid', raidAbs, i => (i > 0 && raidRel[i] < 0.85 ? 'dip' : '')) : ''}${myBusy ? strip('You', myBusy, (i, v) => (v < 0.75 ? 'dip' : '')) : ''}
    <p class="small muted" style="margin:4px 0 0">Brighter = more time casting (channels and global cooldowns count). Red in “Rest of raid” = most people stopped too, so likely a mechanic; red only in “You” = mostly on you.</p></div>` : '';
  // Graf
  const Wd = 640, H = 190, L = 44, R = 10, T = 12, B = 24;
  const maxV = Math.max(...mine.rate, ...avgRate) * 1.1 || 1;
  const x = i => L + (i + 0.5) / BUCKETS * (Wd - L - R), y = v => T + (1 - v / maxV) * (H - T - B);
  const path = arr => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const bw = (Wd - L - R) / BUCKETS;
  const svg = `<svg viewBox="0 0 ${Wd} ${H}" class="curve" role="img" aria-label="${unit} through the fight, you and ${esc(who)}">
    ${ratio.map((r, i) => (r < Math.min(0.85, mean(ratio) - 0.1) ? `<rect x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" class="low"><title>${at(i)}–${at(i + 1)}: ${pctTxt(r)} of their ${unit}</title></rect>` : '')).join('')}
    ${[0, 0.5, 1].map(f => `<line x1="${L}" x2="${Wd - R}" y1="${y(maxV * f)}" y2="${y(maxV * f)}" class="grid"/><text x="${L - 6}" y="${y(maxV * f) + 4}" text-anchor="end">${fmt(maxV * f)}</text>`).join('')}
    ${[0, 3, 6, 9, 12].map(i => `<text x="${L + i * bw}" y="${H - 6}" text-anchor="middle">${at(i)}</text>`).join('')}
    <path d="${path(avgRate)}" class="them"/><path d="${path(mine.rate)}" class="you"/>
    ${mine.rate.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3" class="you-dot"><title>${at(i)}–${at(i + 1)}: you ${fmt(v)}, them ${fmt(avgRate[i])} ${unit}</title></circle>`).join('')}
  </svg>`;
  return `<div class="card"><h3>Through the fight</h3>${how('est', 'Estimated from when you cast: each cast counts with the spell\'s average value, so DoTs/HoTs count when cast, not when they tick, and short spikes are smoothed out. Use it for the shape, not exact numbers. “Mechanic or rotation” compares with how busy the rest of your raid was at the same time.')}
    <p class="small muted" style="margin:2px 0 8px">Rough ${unit} through the fight: <span class="you-key">you</span> and <span class="them-key">${esc(who)}</span> (their fights stretched to your length). Red = where you fall further behind than usual. Estimated from casts, so short spikes are smoothed out.</p>
    ${svg}${strips}<ul class="notes">${lines.map(l => `<li>${l}</li>`).join('')}</ul></div>`;
}
