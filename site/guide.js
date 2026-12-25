// ---------- Class guides: hvad gør verdens bedste for hver class/spec på hver boss? ----------
// Bygger på de samme tops/-filer som "World top"-sammenligningen. Siden: #g=1&z=<zone>-<size>&e=<boss>&s=<Class>-<Spec>
const sizeName = z => (z.size ? `${z.size}-man` : '');
const zoneKey = z => `${z.id}-${z.size}`;

// Hvornår er guiderne fyldt ud? Skøn ud fra hvad der venter, og hvor meget jobbet nåede i sidste runde (ca. én runde i timen)
function guideEta() {
  const pr = IDX.progress || {}, q = pr.queue || {};
  const perHour = Math.max(15, (pr.world || 0) + (pr.peers || 0));
  const fmtT = t => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(/:\d\d$/, ':00');
  if (q.guides == null) { // guiderne er ikke begyndt endnu: ca. 300 guides efter sammenligningerne
    const h = ((q.world || 0) + (q.peers || 0) + 300) / perHour;
    return { text: `Collecting starts with the next update. Expected to be filled in around <b>${fmtT((pr.at || Date.now()) + h * 3600e3)}</b>.`, pct: 0 };
  }
  const total = q.guidesTotal || 0, left = q.guides;
  if (!left) return null;
  const h = ((q.world || 0) + (q.peers || 0) + left) / perHour;
  return { text: `${total ? `<b>${total - left} of ${total}</b> filled in. ` : `${left} still waiting. `}Expected to be complete around <b>${fmtT((pr.at || Date.now()) + h * 3600e3)}</b> – your raid's bosses come first.`, pct: total ? (total - left) / total : 0 };
}
function guideEtaCard() {
  const e = guideEta(); if (!e) return '';
  return `<div class="card guide-eta"><div class="row" style="gap:10px;align-items:center"><span>⏳</span><div style="flex:1">${how('est', 'Guides are still being collected from Warcraft Logs (about 20 per hour).')}<div>${e.text}</div>${e.pct ? `<div class="bar" style="margin-top:6px"><i style="width:${Math.round(e.pct * 100)}%"></i></div>` : ''}</div></div></div>`;
}

async function viewGuide(h) {
  // Kun Hyjal Summit, Barrow Deeps og Onyxia – og kun den udgave af raidet jeres egne kills ligger i
  const ours = new Set(IDX.reports.flatMap(r => r.kills.map(k => k.enc)));
  const pickZ = new Map();
  for (const z of (IDX.zones || []).filter(z => z.encounters && z.encounters.length && /^(hyjal summit|barrow(ing)? deeps|onyxia('s lair)?)$/i.test(z.name.trim()))) { const k = z.name.trim().toLowerCase(), sc = x => (x.encounters.some(e => ours.has(e.id)) ? 1e9 : 0) - x.id, cur = pickZ.get(k); if (!cur || sc(z) > sc(cur[0])) pickZ.set(k, [z]); else if (cur[0].id === z.id) cur.push(z); }
  const zones = [...pickZ.values()].flat().sort((a, b) => (/hyjal/i.test(b.name) - /hyjal/i.test(a.name)) || a.name.localeCompare(b.name));
  const specs = (IDX.specs || []).filter(s => ['Warrior', 'Paladin', 'Hunter', 'Rogue', 'Priest', 'Shaman', 'Mage', 'Warlock', 'Druid'].includes(s.cls));
  const head = `<a class="btn small ghost" href="#">← Home</a><h1 style="margin:10px 0 2px">Class guides</h1>
    <p class="muted" style="margin:0 0 12px">What the best players in the world do on each boss, class by class: spell priority, what to keep on the boss, trinkets, consumables and cooldowns. Pick your class and a boss.</p>` + guideEtaCard();
  if (!zones.length || !specs.length) return head + `<div class="card"><p class="empty">Pick a class and boss here once the first guides are in.</p></div>`;
  // Valg: raid, boss, class/spec. Standard: jeres seneste raid, spillerens egen class hvis kendt
  const me = PLAYERS.get(localStorage.getItem('topform.me'));
  const latest = IDX.reports.find(r => !r.pug && r.kills.length);
  const zone = zones.find(z => zoneKey(z) === h.get('z')) || (latest && zones.find(z => z.encounters.some(e => e.id === latest.kills[0].enc) && z.size === latest.kills[0].size)) || zones[0];
  const enc = zone.encounters.find(e => e.id === +h.get('e')) || zone.encounters[0];
  const spec = specs.find(s => `${s.cls}-${s.spec}` === h.get('s')) || (me && specs.find(s => s.cls === me.cls && s.spec === me.spec)) || specs.find(s => s.cls === 'Warlock') || specs[0];
  const go = o => link({ g: 1, z: zoneKey(zone), e: enc.id, s: `${spec.cls}-${spec.spec}`, ...o });
  const byClass = [...new Set(specs.map(s => s.cls))];
  const picker = `<div class="card guide-pick">
    <div class="row wrap">${zones.map(z => `<a class="chip ${z === zone ? 'on' : ''}" href="${go({ z: zoneKey(z), e: z.encounters[0].id })}">${esc(z.name)} <span class="muted small">${sizeName(z)}</span></a>`).join('')}</div>
    <div class="row wrap" style="margin-top:8px">${zone.encounters.map(e => `<a class="chip ${e === enc ? 'on' : ''}" href="${go({ e: e.id })}">${esc(e.name)}</a>`).join('')}</div>
    <div class="class-grid">${byClass.map(c => `<div><b style="color:${CLASS_COLOR[c] || 'inherit'}">${esc(c)}</b>${specs.filter(s => s.cls === c).map(s => `<a class="chip small ${s === spec ? 'on' : ''}" href="${go({ s: `${s.cls}-${s.spec}` })}">${esc(s.spec)}</a>`).join('')}</div>`).join('')}</div>
  </div>`;
  const fight = { enc: enc.id, size: zone.size, diff: zone.diff };
  const file = await getJson(`tops/${topKey(fight, spec)}.json`);
  const title = `<h2 class="section" style="margin-top:18px"><span style="color:${CLASS_COLOR[spec.cls] || 'inherit'}">${esc(spec.spec)} ${esc(spec.cls)}</span> on ${esc(enc.name)} <span class="muted small">${esc(zone.name)} ${sizeName(zone)}</span></h2>`;
  const tops = dropDead(((file && file.tops) || []).map(x => unpack(x, { cls: spec.cls })));
  if (!tops.length) {
    const left = IDX.progress && IDX.progress.queue && IDX.progress.queue.guides;
    return head + picker + title + `<div class="card"><p class="empty">${file && file.done ? `No ranked ${esc(spec.spec)} ${esc(spec.cls)} kills on this boss yet.` : `Not collected yet.${left ? ` ${left} guides are waiting – your raid's bosses come first.` : ''} It fills in over the next updates.`}</p></div>`;
  }
  learnChannels(tops);
  const unit = spec.role === 'healers' ? 'HPS' : 'DPS', n = tops.length;
  return head + picker + title + [guideTop(tops, unit), guideTopform(enc, zone, spec, tops, unit), guidePriority(tops, unit), guideBoss(tops), guideCooldowns(tops), guideTrinkets(tops, unit), guideConsumes(tops), guideOpener(tops), guideTalents(tops, spec)].join('');
}

// Hvem guiden bygger på
function guideTop(tops, unit) {
  return `<div class="card table-wrap"><h3>The players this guide is built on</h3>${how('exact', `The ${tops.length} best-ranked on Warcraft Logs for this boss. Everything below is what they have in common – with only ${tops.length} players, read it as “what works”, not a law.`)}
    <table class="cmp"><thead><tr><th class="num">Rank</th><th>Player</th><th class="num">${unit}</th><th class="num">Item level</th><th class="num">Kill time</th><th class="num">Active</th><th></th></tr></thead><tbody>
    ${tops.map(t => `<tr><td class="num">#${t.rk.rank}</td><td><b>${esc(t.rk.name)}</b> <span class="muted small">${esc(t.rk.guild || '')}</span></td><td class="num">${fmt(t.perSec)}</td><td class="num">${fmt1(t.gear && t.gear.ilvl)}</td><td class="num">${secs(t.dur * 1000)}</td><td class="num">${pct(t.activePct, 0)}</td>
      <td><a href="https://${esc(IDX.reports[0] ? IDX.reports[0].host : 'www.warcraftlogs.com')}/reports/${esc(t.code)}#fight=${t.fight.id}" target="_blank" rel="noopener">log ↗</a></td></tr>`).join('')}</tbody></table></div>`;
}

// Topforms egne spillere af samme spec på bossen
function guideTopform(enc, zone, spec, tops, unit) {
  const avg = mean(tops.map(t => t.perSec));
  const ours = [];
  for (const p of PLAYERS.values()) {
    const k = p.kills.find(x => x.f.enc === enc.id && (x.f.size || 0) === (zone.size || 0) && p.cls === spec.cls && x.spec === spec.spec);
    if (k) ours.push({ p, k });
  }
  if (!ours.length) return '';
  ours.sort((a, b) => (b.k.a || 0) - (a.k.a || 0));
  return `<div class="card"><h3>Topform on this boss</h3>${how('exact', `Your latest kill against the average of the ${tops.length} above. Click a name for the full comparison.`)}
    <div class="ours">${ours.map(({ p, k }) => `<a class="our" href="${link({ p: p.name, r: k.rep.code, f: k.f.id, c: 'world' })}"><b>${esc(p.name)}</b><span>${fmt(k.a)} ${unit} <span class="muted">· ${pct(avg ? k.a / avg : null, 0)} of them</span>${k.p != null ? ` · parse ${k.p}` : ''}</span></a>`).join('')}</div></div>`;
}

// Prioritet: hvad deres skade/healing kommer fra, og hvor meget af deres tid det får
function guidePriority(tops, unit) {
  const n = tops.length, rows = new Map();
  for (const t of tops) {
    const own = t.abil.filter(a => !String(a.key || '').startsWith('pet:'));
    const pets = t.abil.filter(a => String(a.key || '').startsWith('pet:'));
    const total = t.abil.reduce((a, b) => a + b.total, 0) || 1, casts = t.casts.reduce((a, c) => a + c.count, 0) || 1;
    const add = (name, icon, share, cp, crit) => { const r = rows.get(name) || rows.set(name, { name, icon, share: [], castPct: [], crit: [], k: 0 }).get(name); r.share.push(share); r.castPct.push(cp); if (crit != null) r.crit.push(crit); r.k++; };
    for (const a of own) { const c = t.casts.find(x => x.name === a.name) || t.casts.find(x => a.name.startsWith(x.name + ' ')); add(a.name, a.icon, a.total / total, c ? c.count / casts : 0, a.landed ? a.crits / a.landed : null); }
    if (pets.length) add('Pet', pets[0].icon, pets.reduce((a, b) => a + b.total, 0) / total, 0, null);
  }
  const list = [...rows.values()].map(r => ({ ...r, share: r.share.reduce((a, b) => a + b, 0) / n, castPct: mean(r.castPct), crit: r.crit.length ? mean(r.crit) : null }))
    .filter(r => r.share >= 0.01).sort((a, b) => b.share - a.share).slice(0, 12);
  const word = unit === 'HPS' ? 'healing' : 'damage';
  return `<div class="card table-wrap"><h3>Spell priority</h3>${how('exact', `Share of ${word} and share of their casts are measured. The order is “what matters most”, not a strict cast order – use the opener and cooldowns below for timing.`)}
    <table class="cmp spells"><thead><tr><th>Spell</th><th class="num">Share of ${word}</th><th></th><th class="num">Share of their casts</th><th class="num">Crit</th><th class="num">Used by</th></tr></thead><tbody>
    ${list.map(r => `<tr><td class="spell">${abilityIcon(r)}<div><b>${esc(r.name)}</b></div></td><td class="num"><b>${pct(r.share, 0)}</b></td><td style="width:28%"><div class="bar"><i style="width:${(r.share / list[0].share * 100).toFixed(0)}%"></i></div></td>
      <td class="num">${r.castPct ? pct(r.castPct, 0) : '<span class="muted small">passive / proc</span>'}</td><td class="num">${r.crit != null ? pct(r.crit, 0) : '–'}</td><td class="num">${r.k} of ${n}</td></tr>`).join('')}</tbody></table></div>`;
}

// Hvad de holder på bossen: curses, armor-debuffs, DoTs
function guideBoss(tops) {
  const withDeb = tops.filter(t => t.debuffs && t.debuffs.length);
  const n = tops.length;
  if (!withDeb.length) {
    // Uden debuff-data: brug casts af kendte boss-debuffs
    const names = new Map();
    for (const t of tops) for (const c of t.casts) if (BOSS_DEBUFF_RE.test(c.name)) { const x = names.get(c.name) || names.set(c.name, { name: c.name, icon: c.icon, k: 0, n: 0 }).get(c.name); x.k++; x.n += c.count; }
    const list = [...names.values()].filter(x => x.k >= Math.ceil(n / 2)).sort((a, b) => b.k - a.k);
    return `<div class="card"><h3>On the boss</h3>${how('est', 'Warcraft Logs gives no uptime per player for debuffs on the boss, so this only lists boss debuffs (curses, armor reduction, marks) they cast.')}
      ${list.length ? `<ul class="hints">${list.map(x => `<li>${abilityIcon(x)} <b>${esc(x.name)}</b> <span class="muted small">${x.k} of ${n} · ${Math.round(x.n / x.k)}× a fight</span></li>`).join('')}</ul>` : '<p class="small muted">None of the usual boss debuffs found in their casts.</p>'}</div>`;
  }
  const rows = new Map();
  for (const t of withDeb) for (const d of t.debuffs) { const r = rows.get(d.name) || rows.set(d.name, { name: d.name, icon: d.icon, up: [], k: 0 }).get(d.name); r.up.push(d.uptime); r.k++; }
  const list = [...rows.values()].map(r => ({ ...r, up: r.up.reduce((a, b) => a + b, 0) / withDeb.length })).filter(r => r.k >= Math.max(2, Math.ceil(withDeb.length / 2))).sort((a, b) => b.up - a.up);
  const keep = list.filter(r => r.up >= 0.5), short = list.filter(r => r.up < 0.5);
  const li = r => `<li>${abilityIcon(r)} <b>${esc(r.name)}</b> <span class="muted small">${pct(r.up, 0)} uptime · ${r.k} of ${withDeb.length}</span>${BOSS_DEBUFF_RE.test(r.name) ? ' <span class="pill">boss debuff</span>' : ''}</li>`;
  return `<div class="card"><h3>On the boss</h3>${how('est', 'Uptime of debuffs they put on enemies, measured across all enemies in the fight – on add-heavy bosses it can look lower than on the boss itself.')}
    ${keep.length ? `<h4>Keep up all fight</h4><ul class="hints">${keep.map(li).join('')}</ul>` : ''}
    ${short.length ? `<h4 style="margin-top:10px">Use now and then</h4><ul class="hints">${short.map(li).join('')}</ul>` : ''}</div>`;
}

// Cooldowns: få casts pr. kamp, og hvornår første gang
function guideCooldowns(tops) {
  const n = tops.length, rows = new Map();
  for (const t of tops) {
    const first = new Map();
    for (const e of t.events || []) if (!first.has(e.abilityGameID)) first.set(e.abilityGameID, e.timestamp);
    for (const c of t.casts) {
      if (c.count > Math.max(6, t.dur / 60 * 1.2) || isConsume(c.name)) continue;
      const r = rows.get(c.name) || rows.set(c.name, { name: c.name, icon: c.icon, k: 0, uses: [], first: [] }).get(c.name);
      r.k++; r.uses.push(c.count); if (first.has(c.id)) r.first.push(first.get(c.id));
    }
  }
  const list = [...rows.values()].filter(r => r.k >= Math.max(2, Math.ceil(n * 0.6))).map(r => ({ ...r, uses: mean(r.uses), first: r.first.length ? r.first.sort((a, b) => a - b)[Math.floor(r.first.length / 2)] : null }))
    .sort((a, b) => (a.first ?? 1e9) - (b.first ?? 1e9));
  if (!list.length) return '';
  return `<div class="card"><h3>Cooldowns &amp; big buttons</h3>${how('exact', 'Spells most of them press only a few times a fight, with the typical first use. Long cooldowns used at the pull usually mean “use on cooldown”.')}
    <ul class="hints">${list.map(r => `<li>${abilityIcon(r)} <b>${esc(r.name)}</b> <span class="muted small">${r.k} of ${n} · ${fmt1(r.uses)}× a fight${r.first != null ? ` · first at ${secs(r.first)}` : ''}</span></li>`).join('')}</ul></div>`;
}

// Trinkets: hvem bærer hvad, og hvad den gjorde i loggen
function guideTrinkets(tops, unit) {
  const n = tops.length, feats = tops.map(featuresOf), tk = new Map();
  tops.forEach((s, i) => trinketsOf(s).forEach(g => { const x = tk.get(g.id) || tk.set(g.id, { ...g, who: [] }).get(g.id); if (!x.who.includes(i)) x.who.push(i); }));
  const rows = [...tk.values()].sort((a, b) => b.who.length - a.who.length || b.il - a.il);
  if (!rows.length) return '';
  const effect = t => {
    const others = tops.map((_, i) => i).filter(i => !t.who.includes(i));
    if (!others.length) return null;
    const words = new Set(t.name.toLowerCase().split(/\W+/).filter(w => w.length > 3));
    const c = [...feats[t.who[0]].keys()].filter(nm => !isConsume(nm) && t.who.every(i => feats[i].has(nm)) && others.every(i => !feats[i].has(nm)))
      .sort((a, b) => a.toLowerCase().split(/\W+/).some(w => words.has(w)) ? -1 : 1)[0];
    if (!c || (t.who.length < 2 && !c.toLowerCase().split(/\W+/).some(w => words.has(w)))) return null;
    const xs = t.who.map(i => feats[i].get(c));
    return { name: c, icon: xs[0].icon, perSec: mean(xs.map(x => x.perSec)), casts: Math.round(mean(xs.map(x => x.casts))), up: mean(xs.map(x => x.up)) };
  };
  return `<div class="card table-wrap"><h3>Trinkets</h3>${how('guess', 'Who wears what is exact. The effect is guessed by matching who wears it – passive stats don\'t show. Picks can change per boss (beasts, undead, bleeds), so check other bosses too.')}
    <table class="cmp spells trinkets"><thead><tr><th>Trinket</th><th>Worn by</th><th>In the log <span class="sure guess">guess</span></th></tr></thead><tbody>
    ${rows.map(r => { const fx = effect(r); return `<tr><td class="spell">${abilityIcon(r)}<div><b style="color:${QUALITY[r.q] || 'inherit'}">${esc(r.name || 'item ' + r.id)}</b><span class="small muted">item level ${r.il || '–'}</span></div></td><td><b>${r.who.length} of ${n}</b></td>
      <td>${fx ? `<div class="fx">${abilityIcon(fx)} ${esc(fx.name)} <span class="muted small">${featText(fx, unit)}</span></div>` : '<span class="muted small">passive stats, or not visible</span>'}</td></tr>`; }).join('')}</tbody></table></div>`;
}

// Consumables og buffs de fleste har
function guideConsumes(tops) {
  const n = tops.length, rows = new Map();
  for (const t of tops) for (const a of t.auras) if (isConsume(a.name) && a.uptime > 0.05) { const r = rows.get(a.name) || rows.set(a.name, { name: a.name, icon: a.icon, up: [], k: 0 }).get(a.name); r.up.push(a.uptime); r.k++; }
  for (const t of tops) for (const c of t.casts) if (POTION_RE.test(c.name)) { const r = rows.get(c.name) || rows.set(c.name, { name: c.name, icon: c.icon, up: [], k: 0, pot: 0 }).get(c.name); if (!t.auras.some(a => a.name === c.name && a.uptime > 0.05)) r.k++; r.pot = (r.pot || 0) + c.count; r.pk = (r.pk || 0) + 1; }
  const list = [...rows.values()].filter(r => r.k >= 2).sort((a, b) => b.k - a.k);
  if (!list.length) return '';
  return `<div class="card"><h3>Consumables</h3>${how('exact', 'Flasks, elixirs, food and potions on them during the kill. World buffs they had are not listed here.')}
    <ul class="hints">${list.map(r => `<li>${abilityIcon(r)} <b>${esc(r.name)}</b> <span class="muted small">${r.k} of ${n}${r.up.length ? ` · ${pct(mean(r.up), 0)} uptime` : ''}${r.pot ? ` · ${fmt1(r.pot / r.pk)}× a fight` : ''}</span></li>`).join('')}</ul></div>`;
}

// Åbning: deres første 8 casts
function guideOpener(tops) {
  const rows = tops.filter(t => t.events && t.events.length >= 8);
  if (!rows.length) return '';
  const nm = (t, id) => (t.abilityById && t.abilityById.get(id)) || { name: '#' + id };
  return `<div class="card table-wrap"><h3>Opener</h3>${how('exact', 'Their first 8 casts and when. Pre-pull casts (before the boss is pulled) are not in the log.')}
    <table class="cmp opener"><tbody>${rows.map(t => `<tr><td class="muted small" style="white-space:nowrap">#${t.rk.rank} ${esc(t.rk.name)}</td>${t.events.slice(0, 8).map(e => { const a = nm(t, e.abilityGameID); return `<td title="${esc(a.name)} at ${secs(e.timestamp)}"><span class="op">${abilityIcon(a)}<span class="small">${esc(a.name)}<br><span class="muted">${secs(e.timestamp)}</span></span></span></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// Talents: point pr. træ og spells der afslører talents
function guideTalents(tops, spec) {
  const trees = TREES[spec.cls];
  const withTal = tops.filter(t => t.tal);
  const n = tops.length, feats = tops.map(featuresOf);
  const common = [...new Set(feats.flatMap(f => [...f.keys()]))].filter(nm => !isConsume(nm))
    .map(nm => ({ nm, k: feats.filter(f => f.has(nm)).length, f: feats.find(f => f.has(nm)).get(nm) }))
    .filter(x => x.k >= Math.ceil(n * 0.6) && x.f.casts > 0 && x.f.casts <= 12 && x.f.perSec < 1);
  return `<div class="card"><h3>Talents</h3>${how(withTal.length ? 'exact' : 'guess', withTal.length ? 'Points per tree are from Warcraft Logs. Single talents are not in the logs – the list shows talent-like spells most of them press.' : 'Talent points are still being collected. The list shows spells most of them press that are usually talents or racials.')}
    ${withTal.length ? `<ul class="hints">${withTal.map(t => `<li><b>${t.tal.join('/')}</b> <span class="muted small">#${t.rk.rank} ${esc(t.rk.name)}${trees ? ` · ${trees.join(' / ')}` : ''}</span></li>`).join('')}</ul>` : ''}
    ${common.length ? `<p class="small" style="margin:8px 0 4px"><b>Utility and talent spells most of them use</b></p><ul class="hints">${common.map(x => `<li>${abilityIcon(x.f)} <b>${esc(x.nm)}</b> <span class="muted small">${x.k} of ${n} · ${featText(x.f, '')}</span></li>`).join('')}</ul>` : ''}</div>`;
}
