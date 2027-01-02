// ---------- Healer-, tank- og talentfanerne ----------
// Tallene laves i GitHub-jobbet (tools/deep.mjs) med Parse Mirrors regnestykker (MIT, github.com/nordens-paris/tools) og ligger i deep/.
let TALENTS = null;
const tile = (label, v, sub = '', cls = '') => `<div class="stat"><div class="label">${label}</div><div class="stat-v ${cls}">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
const noDeep = what => `<div class="card"><h3>${what}</h3><p class="muted">Not collected for this kill yet. The newest raids come first; it is usually ready within a few hours of the raid. If the log is private on Warcraft Logs, it can't be read.</p></div>`;
const grade = p => (p >= 60 ? 'ok' : p >= 35 ? 'warn' : 'bad');
const s1 = v => `${fmt1(v)} s`;

// ===== Healer =====
const RANK_ROWS = [
  ['hps', 'Healing done for your situation', v => fmt(v) + ' HPS', 'Compared after taking out raid damage, number of healers and kill time.'],
  ['hpm', 'Healing per mana', v => fmt1(v), 'Effective healing for each point of mana. Higher = more efficient ranks and less waste.'],
  ['ownOverheal', 'Overheal by your own choice', v => pct(v, 0), 'Heals that were already too big when you started them. Lower is better.'],
  ['reaction', 'Reaction to a big drop', s1, 'Typical time before your heal lands on someone who fell below 50%. Lower is better.'],
  ['idle', 'Not casting while someone was hurt', v => pct(v, 0), 'Share of the time someone you heal was below 70% where you cast nothing. Lower is better.'],
];
const OVERHEAL = [
  ['ownChoice', 'Too big or too early', 'The heal was bigger than the damage when you started it. Use a lower rank, or wait for the damage.', 'var(--bad)'],
  ['othersFilled', 'Someone else got there first', 'The damage was there when you started, but another heal landed before yours. That is about who heals whom.', 'var(--warn)'],
  ['hotTicks', 'HoT ticks', 'HoTs ticking on full targets. Normal, but fewer HoTs on people who take no damage saves mana.', 'var(--accent)'],
  ['chainHealBounces', 'Chain Heal jumps', 'Extra jumps landing on people who were nearly full. Hard to avoid.', '#7a8cff'],
  ['procHeals', 'Automatic heals', 'Prayer of Mending, Earth Shield and similar. Not your choice.', 'var(--muted)'],
];
function healerTab({ me, actor, deep, fight, spec, cls }) {
  const h = deep && deep.heal && deep.heal[actor.name];
  if (!h) return noDeep('Healing');
  const r = h.rank, over = h.overhealPct || 0;
  // 1. Mod andre healere i samme spec
  const rows = r && r.parts ? RANK_ROWS.filter(([k]) => r.values && r.values[k] != null && r.parts[k] != null) : [];
  const scoreCard = `<div class="card"><h3>How you healed</h3>${how('est', r ? `Compared with ${r.n} ${esc(spec)} ${esc(cls)}s from other guilds on these raids (Parse Mirror's reference list), adjusted for how much damage your raid took, how many healers you had and the kill time. 50 = in the middle.` : 'From your own healing on this kill.')}
    <div class="stats">${r && r.score != null ? tile('Healer score', `${Math.round(r.score)}<span class="small muted"> of 100</span>`, `better than ${Math.round(r.score)}% of them`, grade(r.score) + '-txt') : ''}${tile('Healing', fmt(h.hps) + ' HPS', `${pct(h.shareOfRaid, 0)} of the raid's healing`)}${tile('Your job', { tank: 'Tank healing', raid: 'Raid healing', mixed: 'Tank & raid' }[h.role], `${pct(h.tankShare, 0)} of it on tanks`)}${tile('Time casting', pct(h.activity, 0), `${h.saves} close save${h.saves === 1 ? '' : 's'}`)}</div>
    ${rows.length ? `<div class="rank-list">${rows.map(([k, l, f, why]) => { const p = Math.round(r.parts[k]); return `<div class="rank-row" title="${esc(why)}"><div><b>${l}</b><span class="small muted">${why}</span></div><div class="num"><b>${f(r.values[k])}</b>${r.typical[k] > 0 ? `<span class="small muted">normal ${f(r.typical[k])}</span>` : ''}</div><div class="rank-bar"><i class="${grade(p)}" style="width:${Math.max(3, p)}%"></i></div><b class="num ${grade(p)}-txt">${p}</b></div>`; }).join('')}</div>
      <p class="small muted" style="margin:8px 0 0">The number to the right is your place from 0 to 100: higher is always better. One kill says little – look at several.</p>` : r ? '<p class="small muted">Not enough healers of your spec in the reference list to rank you.</p>' : ''}</div>`;
  return scoreCard + `<div class="two-col">${manaCard(h)}${overhealCard(h, over)}</div><div class="two-col">${responseCard(h)}${healSpellCard(h)}</div>` + healDeathCard(deep, actor.name) + otherHealers(deep, actor.name);
}
function manaCard(h) {
  const m = h.mana; if (!m || !m.curve || m.curve.length < 3) return '<div class="card"><h3>Mana</h3><p class="muted">Your mana was not visible in this log.</p></div>';
  const W = 600, H = 150, end = h.durationSec, x = t => (t / end * W).toFixed(1), y = p => (H - p / 100 * H).toFixed(1);
  const cds = (h.cooldowns || []).filter(c => c.atSec >= 0 && c.atSec <= end), gained = (h.manaGained || []).slice().sort((a, b) => b.amount - a.amount).slice(0, 4);
  const say = m.secBelow10 > 5 ? `<span class="bad-txt">You were under 10% mana for ${Math.round(m.secBelow10)} s.</span> Drink a mana potion earlier, or use lower ranks when the damage is light.`
    : m.end > 0.45 ? `<span class="warn-txt">You ended with ${pct(m.end, 0)} mana left.</span> There was room for bigger or more heals, if someone needed them.` : '<span class="ok-txt">Good use of your mana:</span> you ended low without running dry.';
  return `<div class="card"><h3>Mana</h3>${how('exact', 'Read from the log every time you cast.')}
    <svg class="mana" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Mana over the fight: lowest ${pct(m.lowest, 0)}, ${pct(m.end, 0)} at the end"><path class="grid" d="M0 ${H / 2}H${W}"/><path class="fill" d="M0 ${H}L${m.curve.map(([t, p]) => x(t) + ' ' + y(p)).join('L')}L${x(m.curve[m.curve.length - 1][0])} ${H}Z"/><path class="line" d="M${m.curve.map(([t, p]) => x(t) + ' ' + y(p)).join('L')}"/>${cds.map(c => `<path class="cd" d="M${x(c.atSec)} 0V${H}"><title>${esc(c.name)} at ${clock(c.atSec)}</title></path>`).join('')}</svg>
    <div class="row small muted"><span>0:00</span><span class="spacer"></span><span>${clock(end / 2)}</span><span class="spacer"></span><span>${clock(end)}</span></div>
    <div class="stats tight">${tile('Lowest', pct(m.lowest, 0))}${tile('At the end', pct(m.end, 0))}${tile('Healing per mana', fmt1(m.healPerMana))}${h.manaWasted > 200 ? tile('Wasted', fmt(h.manaWasted), 'gained while full') : ''}</div>
    <p style="margin:0">${say}</p>
    ${cds.length ? `<p class="small muted" style="margin:6px 0 0">Lines: ${cds.slice(0, 8).map(c => `${esc(c.name)} ${clock(c.atSec)}${c.from ? ` (from ${esc(c.from)})` : ''}`).join(' · ')}</p>` : ''}
    ${gained.length ? `<p class="small muted" style="margin:4px 0 0">Mana back from: ${gained.map(g => `${esc(g.name)} ${fmt(g.amount)}`).join(' · ')}</p>` : ''}</div>`;
}
function overhealCard(h, over) {
  const parts = OVERHEAL.map(([k, l, t, c]) => ({ k, l, t, c, v: (h.overheal || {})[k] || 0 })).filter(p => p.v > 0.005).sort((a, b) => b.v - a.v);
  return `<div class="card"><h3>Overheal, and why</h3>${how('est', 'Each heal is followed from the moment you started it: was the damage there, and who filled it?')}
    <p style="margin:4px 0 8px"><b class="big">${pct(over, 0)}</b> of your direct healing was overheal.${h.castsClean != null ? ` <span class="muted">${h.castsClean} of ${h.castsClean + h.castsWithOverheal} casts wasted nothing.</span>` : ''}</p>
    <div class="stack">${parts.map(p => `<i style="width:${(p.v * 100).toFixed(1)}%;background:${p.c}" title="${esc(p.l)}: ${pct(p.v, 0)}"></i>`).join('')}</div>
    <div class="why-list">${parts.map(p => `<div><span class="dot" style="background:${p.c}"></span><div><b>${p.l}</b> <b class="num">${pct(p.v, 0)}</b><span class="small muted">${p.t}</span></div></div>`).join('')}</div></div>`;
}
function responseCard(h) {
  const r = h.reaction || {}, i = h.idleWhileNeeded || {}, c = h.cancels || {}, t = h.tankPreheal;
  const li = [];
  if (r.drops) li.push(`<b>${r.answered} of ${r.drops}</b> big drops (below 50%) on people you heal got a heal from you${r.medianSec != null ? `, typically after <b>${s1(r.medianSec)}</b>` : ''}.${r.firstResponder != null ? ` You were first on ${pct(r.firstResponder, 0)} of them.` : ''}`);
  else li.push('Nobody you heal dropped below 50%, so there was nothing to react to.');
  if (i.ofSec >= 5) li.push(`Someone you heal was below 70% for ${Math.round(i.ofSec)} s. In <b>${Math.round(i.sec)} s</b> of it (${pct(i.sec / i.ofSec, 0)}) you cast nothing.`);
  if (c.started) li.push(`You cancelled <b>${c.count}</b> of ${c.started} casts (${Math.round(c.secLost)} s)${c.likelyTopped ? `, ${c.likelyTopped} because the target was full – that saves mana` : ''}.`);
  if (t && t.preheals + t.reactive > 4) li.push(`On tanks, <b>${pct(t.preheals / (t.preheals + t.reactive), 0)}</b> of your heals were started before the damage came.`);
  if (h.dispels) li.push(`<b>${h.dispels}</b> dispels.`);
  const up = (h.upkeep || []).slice(0, 5);
  return `<div class="card"><h3>Reacting to damage</h3>${how('est', 'Instant drops and deaths nobody could heal count too, so nobody answers all of them.')}<ul class="notes">${li.map(x => `<li>${x}</li>`).join('')}</ul>
    ${up.length ? `<h4 style="margin-top:10px">Kept up on one target</h4>${up.map(u => `<div class="line-row"><span>${abilityIcon(u)} ${esc(u.name)} <span class="muted small">on ${esc(/^\d+$/.test(u.target) ? "a pet" : u.target)}</span></span><b class="num">${pct(u.uptime, 0)}</b></div>`).join('')}` : ''}</div>`;
}
function healSpellCard(h) {
  const rows = (h.spells || []).filter(s => s.effective > 0).sort((a, b) => b.effective - a.effective).slice(0, 9), sum = rows.reduce((a, s) => a + s.effective, 0) || 1;
  return `<div class="card table-wrap"><h3>Your heals</h3>${how('exact', 'Effective healing only. “Per mana” shows which spells are cheap to use.')}
    <table class="cmp"><thead><tr><th>Spell</th><th class="num">Share</th><th class="num">Casts</th><th class="num">Overheal</th><th class="num">Per mana</th></tr></thead><tbody>${rows.map(s => { const o = s.overheal / Math.max(1, s.effective + s.overheal); return `<tr><td>${abilityIcon(s)} ${esc(s.name)}${s.ranks && s.ranks.length > 1 ? ` <span class="muted small">${s.ranks.length} ranks</span>` : ''}</td><td class="num"><b>${pct(s.effective / sum, 0)}</b></td><td class="num">${s.casts || '–'}</td><td class="num">${pct(o, 0)}</td><td class="num">${s.mana ? fmt1(s.effective / s.mana) : '–'}</td></tr>`; }).join('')}</tbody></table></div>`;
}
const DEATH_KIND = { burst: ['', 'one big hit', 'From high health to dead in one hit – no healer could save it.'], fast: ['warn', 'very fast', 'Less than 2 s below half health.'], window: ['bad', 'could be saved', 'There was time for a heal.'] };
function healDeathCard(deep, name) {
  const list = (deep.dead || []).slice(0, 12); if (!list.length) return '';
  return `<div class="card table-wrap"><h3>Deaths, seen from the healers</h3>${how('est', 'A death counts as “could be saved” when the player was below half health for 2 s or more. Range, line of sight and orders are not in the log.')}
    <table class="cmp"><thead><tr><th>Time</th><th>Player</th><th>Killed by</th><th></th><th>What you cast just before</th></tr></thead><tbody>${list.map(d => { const [c, l, t] = DEATH_KIND[d.kind] || ['', d.kind, '']; const mine = (d.healers || []).find(x => x.name === name); return `<tr><td>${clock(d.atSec)}</td><td><b>${esc(d.player)}</b></td><td>${esc(d.killedBy || '–')}</td><td><span class="pill ${c}" title="${esc(t)}">${l}${d.secBelow50 ? ` · ${s1(d.secBelow50)}` : ''}</span></td><td class="small">${mine && mine.casts.length ? mine.casts.slice(0, 4).map(esc).join(', ') : '<span class="muted">nothing</span>'}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function otherHealers(deep, name) {
  const list = Object.entries(deep.heal || {}).sort((a, b) => b[1].hps - a[1].hps); if (list.length < 2) return '';
  return `<div class="card table-wrap"><h3>The healers on this kill</h3><p class="small muted" style="margin:2px 0 6px">Different jobs give different numbers: a tank healer reacts faster and a raid healer overheals more.</p><table class="cmp"><thead><tr><th>Healer</th><th>Job</th><th class="num">HPS</th><th class="num">Overheal</th><th class="num">Per mana</th><th class="num">Reaction</th><th class="num">Casting</th><th class="num">Mana at end</th><th class="num">Score</th></tr></thead><tbody>
    ${list.map(([n, h]) => `<tr class="${n === name ? 'mine' : ''}"><td><b>${esc(n)}</b> <span class="muted small">${esc(h.specLabel || '')}</span></td><td>${{ tank: 'tanks', raid: 'raid', mixed: 'both' }[h.role]}</td><td class="num">${fmt(h.hps)}</td><td class="num">${pct(h.overhealPct, 0)}</td><td class="num">${h.mana ? fmt1(h.mana.healPerMana) : '–'}</td><td class="num">${h.reaction && h.reaction.medianSec != null ? s1(h.reaction.medianSec) : '–'}</td><td class="num">${pct(h.activity, 0)}</td><td class="num">${h.mana ? pct(h.mana.end, 0) : '–'}</td><td class="num">${h.rank && h.rank.score != null ? `<b class="${grade(h.rank.score)}-txt">${Math.round(h.rank.score)}</b>` : '–'}</td></tr>`).join('')}</tbody></table></div>`;
}

// ===== Tank =====
const noRank = n => String(n).replace(/ \(Rank \d+\)$/, '');
function tankTab({ me, tops, actor, deep, who }) {
  const t = deep && deep.tank && deep.tank[actor.name];
  if (!t) return noDeep('Threat & effective health') + tankCard(me, tops);
  const them = tops.map(x => x.tank).filter(Boolean), others = Object.entries(deep.tank).filter(([n]) => n !== actor.name);
  const cmp = f => (them.length >= 2 ? medianOf(them.map(f).filter(v => v != null)) : null), vs = (v, f, show, up = true) => { const c = cmp(f); return c == null ? '' : `they ${show(c)} ${v != null ? delta(v, c, { rel: true, higherIsBetter: up }) : ''}`; };
  const s = t.survivability, g = t.gear, th = t.threat, op = t.opener, k = v => (v >= 1000 ? fmt1(v / 1000) + 'k' : fmt(v));
  const role = { main: `Main tank on ${esc(t.tanked)}`, off: `Off-tank on ${esc(t.tanked)}`, adds: `Tanked ${esc(t.tanked)}` }[t.role];
  const survive = `<div class="card"><h3>How much you can take</h3>${how('est', 'Effective health = how much raw physical damage it takes to kill you: health divided by what your armor lets through. Avoidance and shields are not in it.')}
    <div class="stats">${tile('Effective health', k(s.effectiveHealth), vs(s.effectiveHealth, x => x.survivability.effectiveHealth, k))}${tile('Max health', k(s.maxHp), vs(s.maxHp, x => x.survivability.maxHp, k))}${tile('Armor stops', pct(s.armorReduction, 0), vs(s.armorReduction, x => x.survivability.armorReduction, v => pct(v, 0)))}${g ? tile('Defense', fmt(g.defense), g.critImmune ? '<span class="ok-txt">boss can\'t crit you</span>' : `<span class="bad-txt">boss can still crit you</span> (needs 5.6%, you have ${pct(g.critReduction / 100)})`) : ''}</div>
    <p style="margin:0">${role}: you took <b>${pct(t.swingShare, 0)}</b> of its swings and <b>${fmt(t.dtps)}</b> damage a second.${t.nearDeaths ? ` <span class="warn-txt">You were close to dying ${t.nearDeaths} time${t.nearDeaths > 1 ? 's' : ''}.</span>` : ''}${s.maxHpFrom === 'stamina' ? ' <span class="muted small">Max health is worked out from stamina.</span>' : ''}</p></div>`;
  const abil = (th.byAbility || []).slice(0, 9), big = Math.max(...abil.map(a => a.share), 0.01), names = [...new Set(abil.map(a => a.name))];
  const theirs = n => (them.length >= 2 ? mean(them.map(x => ((x.threat.byAbility || []).find(a => a.name === n) || {}).share || 0)) : null);
  const threat = `<div class="card"><h3>Threat</h3>${how('est', 'Worked out from every hit and cast with the known threat values. Warcraft Logs does not record threat itself.')}
    <div class="stats">${tile('Threat a second', fmt(th.tps), vs(th.tps, x => x.threat.tps, fmt))}${tile('On what you tanked', fmt(th.onTanked), vs(th.onTanked, x => x.threat.onTanked, fmt))}${tile('First 5 s', fmt(th.opener[0]), vs(th.opener[0], x => x.threat.opener[0], fmt))}${tile('First 10 s', fmt(th.opener[1]), vs(th.opener[1], x => x.threat.opener[1], fmt))}</div>
    ${t.holding && t.role !== 'adds' ? `<p style="margin:0 0 10px">${t.holding.nonTankShare > 0.02 ? `<span class="bad-txt">${esc(t.tanked)} hit non-tanks ${t.holding.swingsOnNonTanks} times</span> (${pct(t.holding.nonTankShare, 0)} of its swings).` : `<span class="ok-txt">${esc(t.tanked)} stayed on the tanks.</span>`}</p>` : ''}
    <h4>Where it comes from</h4><div class="line-list">${abil.map(a => { const o = theirs(a.name); return `<div class="bar-row"><span>${abilityIcon(a)} ${esc(noRank(a.name))}</span><span class="sim-bar"><i class="up" style="width:${(a.share / big * 100).toFixed(0)}%"></i></span><b class="num">${pct(a.share, 0)}</b><span class="small muted num">${o == null ? '' : `they ${pct(o, 0)}`}</span></div>`; }).join('')}</div></div>`;
  const luck = op ? Math.round((op.luckThreat || 0) / op.windowSec) : 0, idle = op ? op.possibleGcds - op.gcds : 0;
  // Kun det, tanken selv trykkede på – ikke procs og auto-slag
  const pressed = new Set(((me.casts || []).filter(c => c.count > 0)).map(c => noRank(c.name)));
  const opener = op && op.actions && op.actions.length ? `<div class="card"><h3>Your opener</h3>${how('est', `The first ${op.windowSec} seconds decide how early the damage dealers can start.`)}
    <ol class="opener">${op.actions.filter(a => a.t <= op.windowSec + 1 && pressed.has(noRank(a.name))).slice(0, 16).map(a => `<li class="${/miss|dodge|parry|resist/.test(a.outcome) ? 'bad' : ''}" title="${esc(a.name)} at ${fmt1(a.t)} s: ${esc(a.outcome)}, ${fmt(a.threat)} threat">${abilityIcon(a)}<b>${fmt1(a.t)}</b><span class="small">${esc(noRank(a.name))}</span><span class="small muted">${/miss|dodge|parry|resist/.test(a.outcome) ? a.outcome : a.threat >= 1 ? '+' + fmt(a.threat) : ''}</span></li>`).join('')}</ol>
    <ul class="notes">${op.firstActionSec != null ? `<li>First ability after <b>${s1(op.firstActionSec)}</b>.</li>` : ''}<li>You used <b>${op.gcds} of ${op.possibleGcds}</b> global cooldowns.${idle >= 2 ? ' <span class="warn-txt">Room for more.</span>' : ''}</li><li>${op.avoided} of ${op.attacks} attacks missed or were avoided${op.expectedAvoided != null ? `; ${fmt1(op.expectedAvoided)} would be normal for you` : ''}.${Math.abs(luck) >= 10 ? ` Luck ${luck > 0 ? 'cost' : 'gave'} you about ${fmt(Math.abs(luck))} threat a second.` : ''}</li></ul></div>` : '';
  const mit = (t.mitigation || []).filter(m => m.uptime > 0.005).slice(0, 7), cds = (t.cooldowns || []).slice(0, 14);
  const mitCard = mit.length || cds.length ? `<div class="card"><h3>Mitigation &amp; cooldowns</h3>${how('exact', '“Swings covered” = how many of the hits you took came while it was up. That matters more than uptime.')}
    ${mit.length ? `<table class="cmp"><thead><tr><th>Buff</th><th class="num">Uptime</th><th class="num">Swings covered</th><th class="num">Crushing blows outside</th></tr></thead><tbody>${mit.map(m => `<tr><td>${abilityIcon(m)} ${esc(noRank(m.name))}</td><td class="num"><b>${pct(m.uptime, 0)}</b></td><td class="num">${pct(m.swingsCovered, 0)}</td><td class="num">${m.crushesUncovered ?? '–'}</td></tr>`).join('')}</tbody></table>` : ''}
    ${cds.length ? `<h4 style="margin-top:12px">When you used them</h4><p class="cd-chips">${cds.map(c => `<span class="pill">${abilityIcon(c)} ${esc(c.name)} ${clock(c.atSec)}${c.hpPct != null ? ` <span class="muted">at ${pct(c.hpPct > 1 ? c.hpPct / 100 : c.hpPct, 0)} health</span>` : ''}</span>`).join('')}</p>` : ''}</div>` : '';
  const otherT = others.length ? `<div class="card table-wrap"><h3>The tanks on this kill</h3><table class="cmp"><thead><tr><th>Tank</th><th>Tanked</th><th class="num">Swings</th><th class="num">Effective health</th><th class="num">Threat/s</th><th class="num">First 10 s</th><th class="num">Avoided</th></tr></thead><tbody>${[[actor.name, t], ...others].map(([n, x]) => `<tr class="${n === actor.name ? 'mine' : ''}"><td><b>${esc(n)}</b></td><td>${esc(x.tanked)}</td><td class="num">${pct(x.swingShare, 0)}</td><td class="num">${k(x.survivability.effectiveHealth)}</td><td class="num">${fmt(x.threat.tps)}</td><td class="num">${fmt(x.threat.opener[1])}</td><td class="num">${pct(x.swings.avoided, 0)}</td></tr>`).join('')}</tbody></table></div>` : '';
  const note = them.length < 2 ? `<p class="small muted">Threat and health for ${esc(who)} are still being collected, so only your own numbers are shown in these two cards.</p>` : them.filter(x => x.role === t.role).length < them.length / 2 ? `<p class="warn-txt small">${t.role === 'adds' ? 'You tanked adds here, most of them tanked a boss' : 'Most of them had another tank job than you'}. That changes threat a lot, so read the comparison with care.</p>` : '';
  return survive + threat + note + `<div class="two-col">${opener}${mitCard}</div>` + otherT + tankCard(me, tops);
}

// ===== Talent for talent =====
const treePoints = (tree, i) => (tree.split('-')[i] || '').split('').map(Number);
function talentCard({ me, tops, cls, who }) {
  const T = TALENTS && TALENTS[cls.toLowerCase()], mine = me.pull && me.pull.tree, them = tops.filter(t => t.pull && t.pull.tree);
  if (!T) return '';
  if (!mine && !them.length) return noDeep('Talents');
  const n = them.length, all = T.flatMap((tr, ti) => tr.talents.map(([name, max, id], i) => ({ tree: tr.name, ti, i, name, max, id, you: mine ? treePoints(mine, ti)[i] || 0 : null, they: them.map(t => treePoints(t.pull.tree, ti)[i] || 0) })));
  const has = x => x.they.filter(Boolean).length, avgP = x => (n ? mean(x.they) : 0);
  const sumOf = (tree, ti) => treePoints(tree, ti).reduce((a, b) => a + b, 0);
  const diff = mine && n ? all.filter(x => Math.abs(x.you - avgP(x)) >= 0.5).map(x => ({ ...x, d: avgP(x) - x.you, same: x.they.filter(v => v === x.you).length })) : [];
  const missing = diff.filter(x => x.d > 0 && has(x) >= n / 2).sort((a, b) => b.d / b.max - a.d / a.max || b.d - a.d), extra = diff.filter(x => x.d < 0 && x.same < n / 2).sort((a, b) => a.d - b.d);
  const link = x => `<a class="plain" href="https://www.wowhead.com/forever/spell=${x.id}" target="_blank" rel="noopener">${esc(x.name)}</a>`;
  const common = x => { const c = {}; x.they.forEach(v => (c[v] = (c[v] || 0) + 1)); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]; };
  const row = x => { const [v, c] = common(x); return `<div class="line-row"><span><b>${link(x)}</b> <span class="muted small">${esc(x.tree)}</span></span><span class="num">you <b>${x.you}/${x.max}</b> · they <b>${v}/${x.max}</b> <span class="muted small">(${pct(c / n, 0)})</span></span></div>`; };
  const cell = x => { const h = n ? has(x) / n : null, cls2 = x.you == null ? '' : x.you && (h == null || h >= 0.5) ? 'both' : x.you ? 'mine-only' : h >= 0.5 ? 'theirs' : ''; return `<div class="tal ${cls2} ${!x.you && !has(x) ? 'none' : ''}" title="${esc(x.name)}: you ${x.you == null ? '?' : x.you + '/' + x.max}${n ? `, ${has(x)} of ${n} have it (average ${fmt1(avgP(x))})` : ''}"><span>${link(x)}</span><b>${x.you == null ? '–' : x.you + '/' + x.max}</b>${n ? `<span class="small muted">${pct(h, 0)}</span>` : ''}</div>`; };
  return `<div class="card"><h3>Talent for talent</h3>${how('exact', `The whole tree, read from the log at the pull. ${n ? `The percentage is how many of ${esc(who)} (${n}) have the talent. ` : ''}A different build is not wrong by itself – the Simulator tab can try their build on your gear.`)}
    ${!mine ? '<p class="warn-txt">Your own talents are not collected for this kill yet.</p>' : !n ? '<p class="muted">Their talents are still being collected.</p>' : `<div class="stats">${T.map((tr, ti) => tile(esc(tr.name), sumOf(mine, ti), `they ${fmt1(mean(them.map(t => sumOf(t.pull.tree, ti))))}`)).join('')}${tile('Same as you', `${pct(mean(all.map(x => x.they.filter(v => v === x.you).length / n)), 0)}`, 'of all talents')}</div>
      <div class="two-col flat"><div><h4>They have, you don't</h4>${missing.length ? missing.map(row).join('') : '<p class="ok-txt">Nothing – you have all the common ones.</p>'}</div><div><h4>You have, most don't</h4>${extra.length ? extra.map(row).join('') : '<p class="muted">Nothing unusual.</p>'}</div></div>`}
    <details ${mine && n ? '' : 'open'}><summary><b>Show the whole tree</b></summary><p class="small muted">${n ? 'Green = you and most of them. Yellow = only you. Red = most of them, not you. Percent = how many of them have it.' : 'Green = your talents.'}</p><div class="trees">${T.map((tr, ti) => `<div><h4>${esc(tr.name)}</h4>${all.filter(x => x.ti === ti).map(cell).join('')}</div>`).join('')}</div></details></div>`;
}

// Det vigtigste fra de nye faner, til "Fix first" på Overview
function roleFixes({ me, tops, role, actor, deep, cls }) {
  const out = [], h = deep && deep.heal && deep.heal[actor.name], t = deep && deep.tank && deep.tank[actor.name];
  if (role === 'healers' && h) {
    const r = h.rank, m = h.mana;
    if (m && m.secBelow10 > 5) out.push({ score: 14, title: 'You ran out of mana', text: `Under 10% mana for ${Math.round(m.secBelow10)} s. Drink a mana potion earlier or use lower ranks when little is happening.`, tab: 'healing' });
    const tip = { reaction: 'Your heals land later than normal after a big drop.', idle: 'You stood without casting more than normal while someone you heal was hurt.', ownOverheal: 'You start more heals that are too big from the beginning. Lower ranks save mana.', hpm: 'You get less healing out of your mana than normal.' };
    for (const [k, l, f] of RANK_ROWS) if (r && r.parts && tip[k] && r.parts[k] != null && r.parts[k] < 30) out.push({ score: (30 - r.parts[k]) / 3 + 4, title: l, text: `${tip[k]} You: ${f(r.values[k])}, normal: ${f(r.typical[k])}.`, tab: 'healing' });
  }
  if (role === 'tanks' && t) {
    if (t.gear && !t.gear.critImmune && t.role !== 'adds') out.push({ score: 16, title: 'The boss can crit you', text: `Your defense takes away ${pct(t.gear.critReduction / 100)} crit chance; a raid boss needs 5.6%. Look for defense on gear or enchants.`, tab: 'tanking' });
    if (t.holding && t.role === 'main' && t.holding.nonTankShare > 0.03) out.push({ score: 10, title: 'Keep the boss on you', text: `${t.tanked} hit non-tanks ${t.holding.swingsOnNonTanks} times. Look at your opener.`, tab: 'tanking' });
  }
  return out;
}
