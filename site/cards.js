// ---------- Kortene på spiller-siden, der bygger på insight.js ----------
const clock = s => secs(s * 1000);

// Øverst: du døde. Tiden er taget ud af alt nedenunder
function deathCard(me, unit) {
  const l = me.life; if (!l) return '';
  const lost = me.perSec - me.fullPerSec;
  return `<div class="card dead-card"><b>💀 ${l.est ? 'You probably died' : 'You died'}${l.n > 1 ? ` ${l.n} times, first` : ''} at ${clock(l.first)}</b>${l.back != null && l.n === 1 ? ` and were back at ${clock(l.back)}` : ''} – dead for <b>${clock(l.sec)}</b> (${pct(l.pct, 0)} of the fight).
    <p class="small" style="margin:6px 0 0">Your time dead is <b>left out</b> below: rotation, uptimes, cooldowns and consumables are only judged while you were alive. You did ${fmt(me.perSec)} ${unit} alive; Warcraft Logs counts the whole fight and says ${fmt(me.fullPerSec)}, so dying cost about ${fmt(lost)} ${unit} of your parse.</p>
    ${tooShort(me) ? '<p class="small warn-txt" style="margin:6px 0 0"><b>Too little to judge.</b> You were alive for so short a time that the tips below are mostly about your opener. Look at another kill for your rotation.</p>'
    : l.pct > 0.3 ? `<p class="small muted" style="margin:6px 0 0">${unit} is usually higher early in a fight (cooldowns and potions), so your number while alive is a bit flattering.</p>` : ''}</div>`;
}

// De tre ting der betyder mest – på tværs af rotation, gear og consumables
function fixFirst(me, tops, advice, gear, cons, unit, extra = []) {
  const out = [...extra];
  if (me.life && me.life.pct >= 0.05) out.push({ score: me.life.pct * 130, title: 'Stay alive', text: `You were dead ${pct(me.life.pct, 0)} of the fight. Nothing else here costs you as much per second.`, v: me.perSec - me.fullPerSec, tab: 'overview' });
  if (!tooShort(me)) for (const a of advice) if (a.value > me.perSec * 0.01) out.push({ score: Math.min(25, a.value / me.perSec * 100), title: a.title, text: a.text, v: a.value, tab: 'rotation', icon: a.icon });
    else if (['missing', 'cooldown'].includes(a.kind)) out.push({ score: 3, title: a.title, text: a.text, tab: 'rotation', icon: a.icon });
  const miss = cons.filter(c => c.bad && !/alcohol|bombs/i.test(c.cat)); // de to er finpudsning og står kun i tabellen
  if (miss.length) out.push({ score: 4 + miss.length * 1.5, title: `Bring ${miss.map(c => c.cat.toLowerCase()).join(', ')}`, text: miss.map(c => `${c.n} of ${c.of} had ${c.cat.toLowerCase()} (mostly ${c.common})`).join('; ') + '.', tab: 'gear' });
  const ench = gear.filter(r => r.todo && r.mine && !r.mine.ench);
  if (ench.length) out.push({ score: 2 + ench.length, title: `Enchant ${ench.map(r => r.name.toLowerCase()).join(', ')}`, text: ench.map(r => `${r.name}: ${r.ench.value ? `most use “${r.ench.value}”` : 'no enchant'}`).join('; ') + '.', tab: 'gear' });
  const top = out.sort((a, b) => b.score - a.score).slice(0, 3);
  return `<div class="card"><h3>Fix first</h3>${how('est', `The three things most likely to help on this boss, from everything below. ${unit} numbers assume you match them on that one thing – they overlap, so don't add them up.`)}
    ${top.length ? `<ol class="fix">${top.map((t, i) => `<li><span class="nr">${i + 1}</span><div><b>${esc(t.title)}</b><p>${esc(t.text)}</p></div>${t.v > 0 ? `<b class="gain">+${fmt(t.v)}</b>` : '<span></span>'}${t.tab !== 'overview' ? `<button class="btn small ghost" data-ptab="${t.tab}">Details</button>` : '<span></span>'}</li>`).join('')}</ol>`
      : '<p class="ok-txt">Nothing clear to fix – you play this boss like they do.</p>'}</div>`;
}

// Hvor kommer forskellen fra? Søjler der tilsammen giver hele forskellen
function gapCard(me, tops, unit, who, luck) {
  const g = gapParts(me, tops); if (!g) return '';
  const big = Math.max(...g.parts.map(p => Math.abs(p.v)), 1), list = g.parts.filter(p => Math.abs(p.v) >= Math.max(1, g.mine * 0.004));
  const row = p => { const w = Math.abs(p.v) / big * 50, more = p.v > 0;
    return `<details class="gap-row"><summary><span class="gap-name">${esc(PARTS[p.k][0])}</span><span class="gap-bar"><i class="${more ? 'they' : 'you'}" style="width:${w.toFixed(1)}%"></i></span><b class="num ${more ? 'bad-txt' : 'ok-txt'}">${more ? '−' : '+'}${fmt(Math.abs(p.v))}</b></summary>
      <p class="small muted">${esc(PARTS[p.k][1])}${p.top.length ? ` Most of it: ${p.top.map(x => `<b>${esc(x.name)}</b> ${more ? '−' : '+'}${fmt(Math.abs(x.v))}`).join(', ')}.` : ''}</p></details>`; };
  const l = !luck ? '' : `<p class="small" style="margin:10px 0 0"><b>Was it luck?</b> Your crits and misses were worth <b>${luck.dps >= 0 ? '+' : '−'}${fmt(Math.abs(luck.dps))} ${unit}</b> against your own average over ${luck.kills + 1} kills that night. Chance alone normally moves it by up to ±${fmt(luck.band)}, so this was ${Math.abs(luck.dps) <= luck.band ? 'a normal fight' : luck.dps > 0 ? 'a lucky fight' : 'an unlucky fight'}. The best parses in the world are nearly always lucky ones.</p>`;
  return `<div class="card"><h3>Where the difference comes from</h3>${how('est', 'Measured from the logs, not simulated. Every spell is split into how often, how many hits, how hard and how many crits; the bars add up to the whole difference. “How hard you hit” mixes gear, raid buffs and cooldown timing – the log can\'t separate those.')}
    <p style="margin:2px 0 10px">You <b>${fmt(g.mine)}</b> · ${esc(who)} <b>${fmt(g.theirs)}</b> · ${g.gap > 0 ? `they do <b class="bad-txt">${fmt(g.gap)} more ${unit}</b>` : `you do <b class="ok-txt">${fmt(-g.gap)} more ${unit}</b>`} <span class="muted small">(whole fight, like Warcraft Logs)</span></p>
    <div class="gap-list">${list.map(row).join('')}</div>
    <p class="small muted" style="margin:6px 0 0">Red = where they get more than you, green = where you get more than them. Click a line for the spells behind it.</p>${l}</div>`;
}

// Det der ikke er din skyld
function contextCard(me, tops, who, boss) {
  const li = [], dur = meanOrNull(tops.map(t => t.fullDur || t.dur)), mine = me.fullDur || me.dur;
  if (mine > dur * 1.15) li.push(`<b>Longer kill:</b> ${clock(mine)} against ${clock(dur)}. Short kills give higher numbers, because cooldowns and potions cover more of the fight.`);
  else if (mine < dur * 0.85) li.push(`<b>Shorter kill:</b> ${clock(mine)} against ${clock(dur)}. That helps your number.`);
  const il = meanOrNull(tops.map(t => t.gear && t.gear.ilvl).filter(Boolean));
  if (il && me.gear.ilvl && Math.abs(il - me.gear.ilvl) >= 1.5) li.push(`<b>Item level:</b> yours ${fmt1(me.gear.ilvl)}, theirs ${fmt1(il)}.`);
  const pi = s => (s.auras || []).some(a => /^power infusion/i.test(a.name)), n = tops.filter(pi).length;
  if (n && !pi(me)) li.push(`<b>Power Infusion:</b> ${n} of ${tops.length} got it from a priest, you didn't.`);
  const lack = compareAuras(me, tops).filter(a => RAID_BUFF_RE.test(a.name) && !/power infusion/i.test(a.name) && a.haveCount >= Math.max(2, Math.ceil(tops.length * 0.6)) && a.top >= 0.4 && a.mine < a.top * 0.4).slice(0, 5);
  if (lack.length) li.push(`<b>Raid buffs they had and you mostly didn't:</b> ${lack.map(a => `${esc(a.name)} (${pct(a.top, 0)} vs ${pct(a.mine, 0)})`).join(', ')}. That is the raid's setup or range, not your rotation.`);
  const ma = addsOf(me, boss), ta = tops.map(t => addsOf(t, boss)).filter(Boolean);
  if (ma && ta.length >= 2) { const t = mean(ta.map(x => x.dps)); if (Math.abs(t - ma.dps) > me.perSec * 0.03) li.push(`<b>Damage on adds:</b> you ${fmt(ma.dps)} a second (${pct(ma.share, 0)}), they ${fmt(t)} (${pct(mean(ta.map(x => x.share)), 0)})${ma.names.length ? ` – ${ma.names.map(esc).join(', ')}` : ''}. Warcraft Logs counts it, so hitting adds or not moves your parse.`); }
  return li.length ? `<div class="card"><h3>Not about your play</h3>${how('exact', 'Differences you can\'t fix with your own buttons. Long raid buffs can be missing in the log even when you had them.')}<ul class="notes">${li.map(x => `<li>${x}</li>`).join('')}</ul></div>` : '';
}

// Pauser: grå = mekanik (de andre stod også stille), rød = kun dig
const WHY = { raid: 'your raid stopped too', group: 'most of them paused here too', you: 'only you' };
function pauseCard(me, p, unit) {
  if (!p) return '';
  const at = v => (v / p.full * 100).toFixed(2) + '%';
  const dead = ((me.life && me.life.spans) || []).map(([a, b]) => `<i class="dead" style="left:${at(a)};width:${at(b - a)}" title="Dead ${secs(a)}–${secs(b)}"></i>`).join('');
  const life = g => (g.hp ? ` (boss at ${Math.round(g.hp.hi / 10)}%)` : '');
  const tip = g => `${(g.len / 1000).toFixed(1)} s at ${secs(g.from)}${life(g)} – ${WHY[g.why]} (${g.still} of ${g.awake} in your raid, ${g.them} of ${p.n} compared)`;
  const mine = p.gaps.filter(g => g.why === 'you').sort((a, b) => b.len - a.len).slice(0, 5);
  return `<div class="card"><h3>Pauses: mechanic or you?</h3>${how('est', `A pause is 2 s or more without casting. It counts as a mechanic when at least half of your own raid also stood still at that moment, or at least half of the players you're compared with paused at the same ${{ time: 'second', hp: 'boss health (within 2%)', part: 'point of the fight' }[p.align]}. We use whichever fits this boss best. Healing and tanking have natural pauses.`)}
    <div class="pauses"><div class="pause-lane">${p.gaps.map(g => `<i class="${g.why}" style="left:${at(g.from)};width:max(3px,${at(g.len)})" title="${esc(tip(g))}"></i>`).join('')}${dead}</div>
      <div class="row small muted"><span>0:00</span><span class="spacer"></span><span>${secs(p.full / 2)}</span><span class="spacer"></span><span>${secs(p.full)}</span></div></div>
    <p class="small" style="margin:6px 0"><span class="key you"></span> only you <span class="key raid"></span> mechanic / shared ${dead ? '<span class="key dead"></span> dead' : ''} <span class="muted">– green is time spent casting</span></p>
    <p style="margin:0"><b>${p.own.toFixed(0)} s</b> of your ${p.all.toFixed(0)} s of pauses were only you; for them it is about <b>${p.theirs.toFixed(0)} s</b> in a fight this long.${p.cost > 1 ? ` The extra ${p.extra.toFixed(0)} s cost roughly <span class="gain">${fmt(p.cost)} ${unit}</span>.` : p.extra < 2 ? ' <span class="ok-txt">Fine.</span>' : ''}</p>
    ${mine.length ? `<p class="small muted" style="margin:6px 0 0">Longest that were only you: ${mine.map(g => `<b>${(g.len / 1000).toFixed(1)} s</b> at ${secs(g.from)}${life(g)}`).join(' · ')}</p>` : ''}</div>`;
}

// Cooldowns: prikker for hver brug, dig mod dem
function cooldownCard(me, tops, night) {
  const rows = cooldownRows(me, tops, night); if (!rows.length) return '';
  const len = Math.max((me.fullDur || me.dur), ...tops.map(t => t.fullDur || t.dur)) * 1000, at = t => Math.min(100, t / len * 100).toFixed(2) + '%';
  const say = r => ({ none: ['bad', 'not used'], fewer: ['warn', `${Math.max(1, Math.round(r.inMyLife - r.mine.length))} fewer`], late: ['warn', `${Math.round((r.mine[0] - r.first) / 1000)} s late`], early: ['warn', `${Math.round((r.first - r.mine[0]) / 1000)} s early`], ok: ['ok', 'good'], na: ['', 'dead before'], nohave: ['', 'not yours?'] })[r.status];
  return `<div class="card table-wrap"><h3>Cooldown timing</h3>${how('exact', 'Every use is exact. Whether it was better to wait depends on the fight: early can be right if your raid pulls differently.')}
    <p class="small muted" style="margin:2px 0 8px">“Not yours?” = you never used it that night, so it is probably a talent, trinket or racial you don't have. Top row of dots is you, below is all of them. ${me.life ? 'Uses they had after you died are not held against you. ' : ''}Most of them hold cooldowns to stack them with a potion or a phase, so much earlier than them can also be a loss.</p>
    <table class="cmp cds"><thead><tr><th>Cooldown</th><th class="num">You</th><th class="num">Them</th><th class="num">First use</th><th class="cd-wide">When</th><th></th></tr></thead><tbody>
    ${rows.map(r => { const [c, t] = say(r); return `<tr><td>${abilityIcon(r)} ${esc(r.name)}</td><td class="num"><b>${r.mine.length}</b></td><td class="num">${fmt1(me.life ? r.inMyLife : mean(r.theirs.map(x => x.length)))}</td><td class="num">${r.mine.length ? secs(r.mine[0]) : '–'} <span class="muted small">/ ${secs(r.first)}</span></td>
      <td><div class="cd-lane">${r.theirs.flat().map(x => `<i class="t" style="left:${at(x)}"></i>`).join('')}${r.mine.map(x => `<i class="m" style="left:${at(x)}" title="You: ${secs(x)}"></i>`).join('')}</div></td><td><span class="pill ${c}">${t}</span></td></tr>`; }).join('')}</tbody></table></div>`;
}

// Consumables pr. slags
function consumeCard(me, tops, rows) {
  if (!rows.length) return '';
  return `<div class="card table-wrap"><h3>Consumables by type</h3>${how('exact', `What was up for most of the ${me.life ? 'time you were alive' : 'fight'}. Potions drunk before the pull only show if their buff was still up.`)}
    <table class="cmp"><thead><tr><th>Type</th><th>You</th><th class="num">Them</th><th>Most used</th><th></th></tr></thead><tbody>
    ${rows.map(r => `<tr><td><b>${esc(r.cat)}</b></td><td>${r.mine.length ? r.mine.map(esc).join(', ') : '<span class="muted">–</span>'}</td><td class="num">${r.n}/${r.of}</td><td class="small">${esc(r.common || '–')}${r.common ? ` <span class="muted">${r.commonN}×</span>` : ''}</td><td>${r.bad ? `<span class="pill ${/alcohol|bombs/i.test(r.cat) ? 'warn' : 'bad'}">missing</span>` : r.mine.length ? '<span class="pill ok">ok</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

// Hit fra gear mod loftet på en raid-boss
function hitGearLine(me, tops, cls, spec, role) {
  if (role === 'healers') return '';
  const mine = gearHit(me); if (mine == null) return '';
  const them = meanOrNull(tops.map(gearHit).filter(x => x != null)), cap = CASTER(cls, spec) ? 17 : 8;
  return `<li><b>Hit on your gear:</b> ${fmt1(mine)}%${them != null ? `, theirs ${fmt1(them)}%` : ''}. A raid boss needs ${cap}% for ${cap === 17 ? 'spells' : 'special attacks'}, talents included (they are not counted here).${mine >= cap + 1 ? ' <span class="warn-txt">More than you can use, unless you dual wield.</span>' : them != null && them - mine >= 1.5 ? ' <span class="bad-txt">Less than them.</span>' : ''}</li>`;
}

// Tank: hvordan bossens slag landede, og hvor meget dine egne forsvars-buffs var oppe
const MITIGATION = /^(shield block|holy shield|shield wall|last stand|barkskin|frenzied regeneration|inner fire|ardent defender|redoubt|demoralizing|savage defense|bulwark)/i;
function tankCard(me, tops) {
  const rows = compareAuras(me, tops).filter(a => MITIGATION.test(a.name) && (a.mine > 0.01 || a.haveCount >= 2)).slice(0, 8);
  const sw = s => (s.swings && s.swings.n >= 10 ? s.swings : null), mine = sw(me), them = tops.map(sw).filter(Boolean);
  const kinds = [['crush', 'Crushing blows', false], ['crit', 'Crits', false], ['hit', 'Normal hits', null], ['block', 'Blocked', true], ['parry', 'Parried', true], ['dodge', 'Dodged', true], ['miss', 'Missed', true]];
  if (!rows.length && !mine) return '';
  return `<div class="card table-wrap"><h3>Tanking</h3>${how('exact', 'Tank parses only measure damage. This is the part that keeps you alive. Avoided hits depend on gear; crushing blows and mitigation uptime are mostly play. Threat and effective health are in the cards above when they are collected.')}
    ${mine ? `<h4>How enemy melee swings landed</h4><p class="small muted" style="margin:2px 0 4px">Share of all ${mine.n} swings at you, adds included – also those you avoided.</p><table class="cmp"><thead><tr><th></th><th class="num">You</th>${them.length ? '<th class="num">Them</th>' : ''}</tr></thead><tbody>${kinds.map(([k, label, up]) => { const a = mine[k] / mine.n, b = them.length ? mean(them.map(t => t[k] / t.n)) : null; return a || b ? `<tr><td>${label}</td><td class="num"><b>${pct(a)}</b> ${b != null && up != null ? delta(a, b, { asPct: true, higherIsBetter: up }) : ''}</td>${them.length ? `<td class="num">${pct(b)}</td>` : ''}</tr>` : ''; }).join('')}</tbody></table>` : '<p class="small muted">How each boss hit landed (crushing, blocked, dodged …) is collected from now on and shows here after the next updates.</p>'}
    ${rows.length ? `<h4 style="margin-top:12px">Mitigation uptime</h4><table class="cmp"><thead><tr><th>Buff</th><th class="num">You</th><th class="num">Them</th></tr></thead><tbody>${rows.map(a => `<tr><td>${abilityIcon(a)} ${esc(a.name)}</td><td class="num"><b>${pct(a.mine, 0)}</b> ${delta(a.mine, a.top, { asPct: true, digits: 0 })}</td><td class="num">${pct(a.top, 0)}</td></tr>`).join('')}</tbody></table>` : ''}</div>`;
}

// ---------- Faner på spiller-siden ----------
let PTAB = 'overview';
function ptabs(groups) {
  const list = groups.filter(g => g[2]);
  if (!list.some(g => g[0] === PTAB)) PTAB = 'overview';
  return `<div class="ptabs" role="tablist" aria-label="Sections">${list.map(([k, l]) => `<button role="tab" aria-selected="${k === PTAB}" class="${k === PTAB ? 'on' : ''}" data-ptab="${k}">${l}</button>`).join('')}</div>`
    + list.map(([k, , html]) => `<section data-psec="${k}" ${k === PTAB ? '' : 'hidden'}>${html}</section>`).join('');
}
function showPtab(k, jump) {
  PTAB = k;
  document.querySelectorAll('.ptabs [data-ptab]').forEach(b => { b.classList.toggle('on', b.dataset.ptab === k); b.setAttribute('aria-selected', b.dataset.ptab === k); });
  document.querySelectorAll('[data-psec]').forEach(s => { s.hidden = s.dataset.psec !== k; });
  const bar = document.querySelector('.ptabs');
  if (jump && bar && bar.getBoundingClientRect().top < 0) bar.scrollIntoView();
}
