// ---------- "Do better next time" på raid-siden ----------
// Tallene (dispels, interrupts, hvem blev ramt, deaths) kommer automatisk fra data/mech/ (tools/mech.mjs) for alle raids.
// Planen pr. boss herunder er skrevet i hånden efter jeres egne kills 17. og 21. december 2026, holdt op mod Unmuteds (23. december).
// prio: rækkefølge i oversigten (1 = vigtigst, 0 = behold som nu). short: én linje til oversigten. do: hvad der ændres.
// jobs: [navne, opgave] – kun dem der var med i raidet vises. calls: [tid, kald]. watch: mekanikker folk selv kan gøre noget ved.
const PLAN_FROM = 'your kills on 17 and 21 December';
const BOSS_PLAN = {
  3342: { prio: 1, short: 'Hold phase 2 back until healers have mana and cooldowns are ready',
    why: 'Phase 2 starts when Ala\'ro is healed to full, so you choose when. You started it at 2:07 with the healers almost out of mana, and it lasted 3:31 with 9 Moonfires. Unmuted waited until 3:04, and it lasted 1:33 with 3 Moonfires. Their boss also had about 36% less health after a nerf, so part of the time gap is not yours.',
    do: ['Kill both Huntresses, then keep Ala\'ro just below full.', 'Clear the adds and wait for healer mana and cooldowns.', 'Heal Ala\'ro to full right after a Druid of the Claw dies. The next one comes about a minute later.', 'Use everything on the boss. All swap to each Druid of the Claw, one tank gathers the rest, 2–3 ranged take the Druids of the Talon.'],
    tanks: '2 (you used 3)', jobs: [[['Kado Kado'], 'play dps here'], [['Goofi Horse'], 'sit in the healer group, so Mana Tide reaches them']],
    calls: [['A Druid of the Claw dies', 'Heal Ala\'ro to full, everything on the boss']],
    watch: { Moonfire: 'Can\'t be avoided. Fewer casts if phase 2 is shorter.', Bloom: '', Glaive: '' } },
  3348: { prio: 2, short: 'Break the main tank\'s root first, every time',
    why: 'Five players are rooted in each wave, and a root that lasts 28 seconds kills. The main tank\'s root was never broken by the raid.',
    do: ['2–3 fixed ranged always break the main tank\'s root first, then the healers\'.', 'Everyone else hits the nearest root.', 'If you are rooted, use a potion or a defensive.', 'One or two ranged stand 20 yards behind the group for Emerald Lightning, with nobody near them.'],
    tanks: '2, swap after each Breath of Decay', jobs: [[['Maklin Pewpew', 'Low Rida', 'Danværs Forever'], 'break the main tank\'s root first']],
    calls: [['0:30, 1:24, 2:15, 3:07, 3:59', 'Roots! Main tank first']],
    watch: { 'Crushing Brambles': 'Break the root faster. 28 seconds in it is a death.', 'Emerald Lightning': 'Hits the player farthest away and jumps to anyone within 12 yards.', 'Breath of Decay': 'Only the tank stands in front.' } },
  3340: { prio: 3, short: 'Second tank taunts right after Charged Shot, melee hold for 2–3 seconds',
    why: 'All four deaths were threat, not spread or low health. Charged Shot (1:39 and 2:13) clears the tank\'s threat, and she then shot the melee.',
    do: ['The second tank taunts as soon as Charged Shot lands.', 'Melee stop for 2–3 seconds after it.', 'Wait for the tank to have Stormwraith before you hit it (0:55).', 'Ranged and healers stay 10 yards apart.'],
    tanks: '2', jobs: [[['Lazy Two', 'Fath Boy'], 'hold damage for 2–3 seconds after Charged Shot']],
    calls: [['When Charged Shot lands (about 1:39 and 2:13)', 'Taunt! Melee stop']],
    watch: { Shoot: 'On a melee it means she lost her tank.', 'Rain of Arrows': 'Move out.', 'Storm Leap': 'About 5 hit each time in both guilds.' } },
  3349: { prio: 4, short: 'More people on dispels: shamans take poison, priests take fear',
    why: 'Only two or three people did nearly all the dispels, so many ran their full time.',
    do: ['Shamans and druids remove Malignancy (poison), all of them, not only the healers.', 'Priests remove Dreadful Screech (fear), so the paladin is free for poison.'],
    tanks: '2 (you used 3)', jobs: [[['Goofi Horse', 'Lazy Two', 'Disco Dasko'], 'help with Malignancy (poison)'], [['Mink Mink', 'Davdav Pala'], 'keep removing Malignancy'], [['Turbo Tack', 'Vaeloria Vaeloria'], 'remove Dreadful Screech (fear)'], [['Kado Kado'], 'play dps here']],
    calls: [], watch: { Malignancy: 'Poison. Remove it fast.', 'Chain Lightning': '', 'Savage Slam': '', Detonate: '' } },
  3339: { prio: 5, short: 'Run out with Arcane Bloom, and keep damage up from 1:20',
    why: 'The biggest loss was 1:20–1:30, with 54 casts against their 102. Then Arcane Bloom hit 12 of you at 1:32.',
    do: ['If you get Arcane Bloom, run 10 yards away and get dispelled there.', 'Step out of Basaltus\' line on Boulder Toss.', 'Kill order: Vaelorian → Basaltus → Astraea, then the same round again. 15–17 on the active boss.'],
    tanks: '2', jobs: [], calls: [['About 1:20', 'Arcane Bloom: run out. Boulder: move']],
    watch: { 'Arcane Bloom': 'Run 10 yards away with it.', 'Boulder Toss': 'Step out of the line.', Glaive: '' } },
  3341: { prio: 6, short: 'Stay and keep hitting through Lunar Cascade at 1:05',
    why: 'Lunar Cascade hits the raid three times for about 1,450. Unmuted took it and kept going. You hid from it and lost most of 10 seconds: 22 casts against their 62.',
    do: ['Everyone at full health before 1:05.', 'Stay, keep hitting, and heal through it.', 'Stand still while Starfall is cast, then all move the same way.'],
    tanks: '2', jobs: [], calls: [['1:00', 'Everyone to full health'], ['1:05', 'Stay and hit']],
    watch: { Starfall: 'Stand still during the cast, then move.', 'Lunar Venting': '', 'Umbral Venting': '', 'Collapsing Star': '' } },
  3346: { prio: 7, short: 'Marked players spread 6 yards apart along the back wall',
    why: 'Three died in the same moment at 2:37. Each Fractured Soul takes 30% of your health, and those three stood in four at once. That kills from full health. It also took 5.8 seconds to remove Tortured Mind, against 2.8. Haunt came four times for you and twice for them, because their kill was a minute shorter.',
    do: ['Marked players run to the back wall and stand 6 yards apart. Never more than two on one spot. The last wave marks 10 players.', 'Everyone else stays away from the back wall.', 'Mages and druids remove Tortured Mind (curse) at once.', 'Interrupt every Shriek in a fixed order.', 'Melee step back 8 yards when Soul Tether starts.'],
    tanks: '1, with a second one ready to taunt', jobs: [[['Rathenau Forever', 'Low Rida', 'Mink Mink', 'Maklin Pewpew'], 'remove Tortured Mind (curse)']],
    calls: [['0:48, 1:44, 2:32 (Soul Tether)', 'Marked to the back wall, 6 yards apart']],
    watch: { 'Fractured Soul': 'One hit is 30% of your health. Stand 6 yards from the other marked players.', 'Shadow Vent': 'Leave the puddle.', 'Shrouding Bolt': '', 'Aura of Fear': 'Step 8 yards back.' } },
  3343: { prio: 8, short: 'Move out of Multi-Shot after the first hit, even in the middle of a cast',
    why: 'Multi-Shot is a cone that lasts: about 2 seconds of warning, then one hit a second, four times. Unmuted took 12 first hits and then left. You took 22, and then 33 more because people stayed in it. In about half of those the player had hardly moved, and most were casting. Protox was frozen in a trap at 1:45, so those hits don\'t count against them.',
    do: ['When he starts Multi-Shot, step out to the side. Walking backwards keeps you in the cone.', 'Drop your cast if you are hit once. Finishing it costs another 1,000 health a second.', 'Healers and casters stand spread sideways, so one cone doesn\'t cover all of you.', 'Move off the spot for Freezing Arrow.', 'Melee stay more than 5 yards from the tank in the fire part.'],
    tanks: '2', jobs: [[['Prime Senior', 'Maklin Pewpew', 'Low Rida', 'Dødensdill Ii', 'Davdav Pala', 'Turbo Tack', 'Danværs Forever'], 'took three or four hits from one cone. Step sideways at the first']], calls: [['0:11, 0:31, 1:44, 2:05', 'Multi-Shot: out to the side']],
    watch: { 'Multi-Shot': 'One hit a second for four seconds. Step out to the side at the first.', 'Freezing Arrow': 'Move off the spot.', 'Freezing Trap': 'Stay 3 yards from traps.', 'Burning Blade': 'Only the tank within 5 yards.' } },
  3345: { prio: 9, short: 'Try one tank, and take Reeking Miasma to the water',
    why: 'Unmuted used one tank. Their boss had half the health after a nerf, so the time gap is not a fair comparison.',
    do: ['Reeking Miasma can\'t be dispelled. Leave the group and touch the water.', 'Stay out of the water until the bubbles stop after Boiling Scream.', 'Walk out of the pools from Rotting Spit.'],
    tanks: '1 (you used 2)', jobs: [], calls: [],
    watch: { 'Reeking Miasma': 'Go to the water. It also hurts players near you.', 'Rotting Spit': 'Walk out of the pool.', 'Boiling Scream': 'Can\'t be avoided. Group heals.' } },
  3344: { prio: 10, short: 'Dispel Mycosis faster, and try one tank',
    why: 'Mycosis stayed on for 7.9 seconds before it was removed, against 4.9 for Unmuted. Davdav did 19 of the 31 dispels.',
    do: ['With Mycosis: walk out to the left first, then get dispelled.', 'Priests, paladins and shamans can remove it (disease). Druids can\'t.', 'Stay 5 yards from every mushroom.'],
    tanks: '1 (you used 2). Keep someone ready to taunt after Rotting Breath', jobs: [], calls: [],
    watch: { Mycosis: 'Disease. Walk out left, then dispel.', 'Spore Explosion': 'Stay 5 yards from mushrooms.', 'Rotting Breath': 'Only the tank stands in front.' } },
  3337: { prio: 11, short: 'Two tanks are enough',
    why: 'You used three tanks, Unmuted two.', do: ['The second tank gathers the Treants at the boss, and the raid kills them there.', 'Heaven\'s Wrath: marked players run to the edge, 10 yards from everyone.', 'Dispel all five Entangling Roots at once (magic).'],
    tanks: '2 (you used 3)', jobs: [[['Kado Kado'], 'play dps here']], calls: [],
    watch: { 'Heaven\'s Wrath': 'Run to the edge, 10 yards from everyone.', 'Wild Slash': 'Only the tank stands in front.' } },
  3338: { prio: 0, short: 'Works well. Kill the Horror faster to spare the healers', alt: 'Everyone kills the Horror at once',
    why: 'No deaths, and 5 seconds faster than Unmuted. The healers worked much harder though: Writhing Agony did 317k damage to you and 88k to them.',
    do: ['Everyone swaps to the Mist-Forgotten Horror at once. Writhing Agony lasts as long as it lives.'],
    tanks: '2', jobs: [], calls: [], watch: { 'Writhing Agony': 'Lasts while the Horror lives. Kill it faster.', 'Gruesome Wail': 'Group heals.' } },
  3347: { prio: 0, short: 'Works well. Keep your strategy', alt: 'Leave Hurricane at once and interrupt every Tranquility',
    why: 'No deaths, and 10 seconds faster than Unmuted. Hurricane did a third of the damage it did to them.',
    do: ['Three tanks, and everyone leaves Hurricane at once.', 'Remove Mass Insect Swarm (poison) and Moonfire (magic).', 'Interrupt every Tranquility.'],
    tanks: '3, as now', jobs: [], calls: [], watch: { Hurricane: 'Walk out at once.', Moonfire: 'Magic. Dispel it.', Sunfire: '' } },
};

// Planens tal og "you used 3" gælder hold A. Et andet hold får kun rådene, ikke hvad hold A gjorde
const PLAN_REPORTS = ['mLpWqwNKH8tCkn13', 'nkqN1WtrFMKRZL4a'];
const inFight = (rep, f) => Object.keys(rep.chars).filter(n => rep.chars[n].k[f.id]); // et 40-mands log kan have begge hold med
function planOf(rep, f) {
  const p = f.size === 20 ? BOSS_PLAN[f.enc] : null; if (!p) return null;
  const names = inFight(rep, f), src = IDX.reports.find(r => r.code === PLAN_REPORTS[1]);
  const ours = !!src && names.filter(n => src.chars[n]).length >= names.length / 2;
  return ours ? { ...p, ours } : { ...p, ours, short: p.alt || p.short, tanks: p.tanks.replace(/ \(you used \d\)|, as now/g, ''), why: '' };
}

// Hvem kan fjerne hvad. Typen læses af de spells, der blev brugt til at fjerne den
const DISPEL_CAN = { poison: ['Druid', 'Paladin', 'Shaman'], magic: ['Priest', 'Paladin'], disease: ['Priest', 'Paladin', 'Shaman'], curse: ['Mage', 'Druid'] };
const DISPEL_KNOWN = { Malignancy: 'poison', 'Dreadful Screech': 'magic', Mycosis: 'disease', 'Tortured Mind': 'curse', 'Entangling Roots': 'magic', Moonfire: 'magic', 'Mass Insect Swarm': 'poison' };
function dispelType(name, spells) {
  if (DISPEL_KNOWN[name]) return DISPEL_KNOWN[name];
  for (const s of spells) {
    if (/poison/i.test(s)) return 'poison'; if (/curse/i.test(s)) return 'curse'; if (/disease/i.test(s)) return 'disease'; if (/dispel magic|devour magic/i.test(s)) return 'magic';
  }
  return null;
}
const firstName = n => { const w = String(n).split(' '); return esc(w.length === 2 && w[0] === w[1] ? w[0] : n); }; // "Kado Kado" → "Kado"
const byCount = o => Object.entries(o || {}).sort((a, b) => b[1] - a[1]);
const whoList = (o, max = 8) => { const l = byCount(o); return l.slice(0, max).map(([n, c]) => `<span title="${esc(n)}">${firstName(n)} <b>${c}</b></span>`).join(', ') + (l.length > max ? ` <span class="muted">+${l.length - max}</span>` : ''); };

// Dispels: jeres andel mod reference-killet, og hvem der kunne have hjulpet
function dispelRows(m, ref, players) {
  const names = new Set([...m.disp, ...((ref && ref.disp) || [])].map(x => x.name));
  return [...names].map(name => {
    const a = m.disp.find(x => x.name === name), b = ref && (ref.disp || []).find(x => x.name === name);
    const type = dispelType(name, [...((a && a.w) || []), ...((b && b.w) || [])]);
    const idle = a && type ? players.filter(p => p.role !== 'tanks' && DISPEL_CAN[type].includes(p.cls) && !a.by[p.name]) : [];
    return { name, a, b, type, idle, pct: a ? a.n / a.up : null, ref: b ? b.n / b.up : null };
  }).filter(r => r.a).sort((x, y) => (y.a.up - y.a.n) - (x.a.up - x.a.n));
}
// Samlet andel: kun debuffs, der blev fjernet mindst to gange (en enkelt kan være tilfældig)
const dispelTotal = m => { const l = m.disp.filter(x => x.n > 1), up = l.reduce((a, x) => a + x.up, 0); return up ? l.reduce((a, x) => a + x.n, 0) / up : null; };

function planOverview(rep, mechs, cur, others) {
  const rank = p => (p ? p.prio || 90 : 95);
  const rows = [...rep.kills.map(f => ({ f, rep, m: mechs.get(f.id), plan: planOf(rep, f) })), ...others].sort((a, b) => rank(a.plan) - rank(b.plan));
  return `<div class="table-wrap"><table class="plan-over"><thead><tr><th>Boss</th><th>Change next time</th><th class="num">Dispelled</th><th class="num">Deaths</th></tr></thead><tbody>
    ${rows.map(({ f, m, plan, rep: from }) => { const d = m && dispelTotal(m);
      return `<tr class="${from === rep && f.id === cur ? 'on' : ''}" ${from === rep ? `data-mboss="${f.id}"` : ''}><td><a href="${link({ r: from.code, b: f.id })}">${esc(shortBoss(f.name))}</a>${from === rep ? '' : `<div class="muted small">${when(from.start)} ↗</div>`}</td>
        <td>${plan ? (plan.prio || !plan.ours ? '' : '<span class="pill ok">keep</span> ') + esc(plan.short) : '<span class="muted">Numbers only, no written plan yet</span>'}</td>
        <td class="num">${d == null ? '<span class="muted">–</span>' : `<b class="${d < 0.6 ? 'bad-txt' : ''}">${pct(d, 0)}</b>`}</td>
        <td class="num">${m ? (m.dead.length ? `<b class="bad-txt">${m.dead.length}</b>` : '0') : '<span class="muted">–</span>'}</td></tr>`; }).join('')}</tbody></table></div>`;
}

function planBoss(rep, f, m, ref) {
  const plan = planOf(rep, f);
  const players = Object.entries(rep.chars).filter(([, c]) => c.k[f.id]).map(([name, c]) => ({ name, cls: c.cls, role: /guardian|feral|protection/i.test(c.k[f.id].spec || "") ? "tanks" : c.k[f.id].role }));
  const here = n => players.some(p => p.name === n), refName = ref && ref.guild ? esc(ref.guild) : 'Fast guild';
  const jobs = plan ? plan.jobs.map(([ns, t]) => [ns.filter(here), t]).filter(([ns]) => ns.length) : [];
  let h = `<div class="plan-head"><h4>${esc(f.name)}</h4>${plan && plan.tanks ? `<span class="pill info">Tanks: ${esc(plan.tanks)}</span>` : ''}</div>`;
  if (plan) h += `<div class="plan-cols"><div><h5>${plan.prio || !plan.ours ? 'Do this' : 'Keep doing this'}</h5><ol>${plan.do.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>
      ${jobs.length || plan.calls.length ? `<div>${jobs.length ? `<h5>Who</h5><ul>${jobs.map(([ns, t]) => `<li><b>${ns.map(firstName).join(', ')}</b>: ${esc(t)}</li>`).join('')}</ul>` : ''}
        ${plan.calls.length ? `<h5>Call it</h5><ul>${plan.calls.map(([t, c]) => `<li><b>${esc(t)}</b>: “${esc(c)}”</li>`).join('')}</ul>` : ''}</div>` : ''}</div>
    ${plan.why ? `<p class="small muted plan-why"><b>Why:</b> ${esc(plan.why)} <i>(From ${PLAN_FROM}.)</i></p>` : ''}`;
  if (!m) return h + '<p class="muted">Dispels, interrupts and hits for this kill are not fetched yet. They usually come within an hour or two.</p>';

  const dr = dispelRows(m, ref, players);
  h += `<h5>Dispels</h5>` + (dr.length ? `<div class="table-wrap"><table class="cmp plan-t"><thead><tr><th>Debuff</th><th class="num">Removed</th><th class="num">${refName}</th><th class="num">Time to remove</th><th class="num">${refName}</th><th>Who removed it</th><th>Can remove it, removed none</th></tr></thead><tbody>
    ${dr.map(r => `<tr><td>${abilityIcon(r.a)} ${esc(r.name)}${r.type ? ` <span class="muted small">${r.type}</span>` : ''}</td>
      <td class="num"><b class="${r.a.up - r.a.n >= 3 && (r.ref == null ? !ref && r.pct < 0.6 : r.pct < r.ref - 0.1) ? 'bad-txt' : ''}">${pct(r.pct, 0)}</b> <span class="muted small">${r.a.n} of ${r.a.up}</span></td>
      <td class="num">${r.ref == null ? `<span class="muted">${ref ? 'none' : '–'}</span>` : pct(r.ref, 0)}</td>
      <td class="num">${r.a.wait == null ? '<span class="muted">–</span>' : `<b class="${r.b && r.b.wait != null && r.a.wait - r.b.wait >= 2 ? 'bad-txt' : ''}">${fmt1(r.a.wait)} s</b>`}</td><td class="num">${r.b && r.b.wait != null ? fmt1(r.b.wait) + ' s' : '<span class="muted">–</span>'}</td><td>${whoList(r.a.by)}</td>
      <td>${r.a.up === r.a.n ? '<span class="muted">none missed</span>' : r.idle.length ? r.idle.map(p => `<span title="${esc(p.name)}">${firstName(p.name)}</span>`).join(', ') : '<span class="muted">–</span>'}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="small muted">Nobody dispelled anything on this kill.</p>');
  const refOnly = ref ? (ref.disp || []).filter(x => x.n >= 2 && !m.disp.some(y => y.name === x.name)) : [];
  if (refOnly.length) h += `<p class="small">${refName} also removed ${refOnly.map(x => `<b>${esc(x.name)}</b> (${x.n})`).join(', ')}. You removed none.</p>`;

  if (m.int.length) h += `<h5>Interrupts</h5><p class="small" style="margin-top:0">${m.int.map(x => `<b>${esc(x.name)}</b>: ${x.n} stopped, ${x.done} went off (${whoList(x.by)})`).join('<br>')}</p>`;

  // Mekanikker: dem der står i planen; på bosser uden plan dem, hvor I tog mest i forhold til reference-killet
  const per = (x, d) => (x ? x.n / d * 60 : 0), rh = n => ref && (ref.hits || []).find(x => x.name === n);
  let hits = m.hits.filter(x => x.name !== 'Melee');
  hits = plan ? hits.filter(x => x.name in plan.watch) : hits.slice(0, 6);
  if (hits.length) h += `<h5>Who got hit</h5><div class="table-wrap"><table class="cmp plan-t"><thead><tr><th>Mechanic</th><th class="num">Hits / min</th><th class="num">${refName}</th><th class="num">Damage</th><th>Hit most often</th></tr></thead><tbody>
    ${hits.map(x => { const a = per(x, m.dur), b = ref ? per(rh(x.name), ref.dur) : null, tip = plan && plan.watch[x.name];
      return `<tr><td>${abilityIcon(x)} ${esc(x.name)}${tip ? `<div class="muted small tip">${esc(tip)}</div>` : ''}</td><td class="num"><b class="${b != null && a > b * 1.3 && a - b >= 1 ? 'bad-txt' : ''}">${fmt1(a)}</b></td>
        <td class="num">${b == null ? '<span class="muted">–</span>' : fmt1(b)}</td><td class="num">${fmt(x.dmg)}</td><td>${whoList(Object.fromEntries(Object.entries(x.who).map(([n, v]) => [n, v[0]])), 5)}</td></tr>`; }).join('')}</tbody></table></div>`;

  h += `<h5>Deaths</h5>` + (m.dead.length ? `<ul class="plan-dead">${m.dead.map(d => `<li><b>${clock(d.t)}</b> ${esc(d.n)}${d.by ? ` – ${esc(d.by)}` : ''}${d.last.length > 1 ? ` <span class="muted small">(before it: ${d.last.slice(-4).map(([, n, a]) => `${esc(n)} ${fmt(a)}`).join(', ')})</span>` : ''}</li>`).join('')}</ul>` : '<p class="small ok-txt" style="margin:0">Nobody died.</p>');
  return h;
}

// Hyjal tages tit over to aftener: de andre bosser fra holdets seneste raids, så hele planen kan ses samlet
function otherBosses(rep) {
  if (!rep.kills.some(f => f.size === 20 && BOSS_PLAN[f.enc])) return [];
  const mine = rep.chars, out = [], same = (r, f) => { const p = inFight(r, f); return p.length > 0 && p.filter(n => mine[n]).length >= p.length * 0.6; };
  const near = IDX.reports.filter(r => r.code !== rep.code && !r.pug && Math.abs(r.start - rep.start) < 8 * 864e5)
    .sort((a, b) => Math.abs(a.start - rep.start) - Math.abs(b.start - rep.start));
  for (const enc of Object.keys(BOSS_PLAN)) {
    if (rep.kills.some(f => f.enc === +enc)) continue;
    for (const r of near) { const f = r.kills.find(f => f.enc === +enc && f.size === 20 && same(r, f)); if (f) { out.push({ f, rep: r, plan: planOf(r, f) }); break; } }
  }
  return out;
}
// Hvad gik galt, og hvad kan gøres bedre: planens ændring plus det, tallene i loggen viser (højre side på Raid Leader-siden)
function planTips(rep, f, m, ref) {
  const plan = planOf(rep, f), out = plan && plan.prio ? [plan.short + '.'] : [], vs = ref && ref.guild ? ref.guild : 'the fast guild';
  const players = Object.entries(rep.chars).filter(([, c]) => c.k[f.id]).map(([name, c]) => ({ name, cls: c.cls, role: /guardian|feral|protection/i.test(c.k[f.id].spec || '') ? 'tanks' : c.k[f.id].role }));
  const nm = n => { const w = n.split(' '); return w.length === 2 && w[0] === w[1] ? w[0] : n; };
  if (plan) for (const [ns, t] of plan.jobs) { const l = ns.filter(n => players.some(p => p.name === n)); if (l.length) out.push(`${l.map(nm).join(', ')}: ${t}.`); }
  if (!m) return out;
  for (const r of dispelRows(m, ref, players)) {
    if (r.b && r.a.wait != null && r.b.wait != null && r.a.wait - r.b.wait >= 2) out.push(`Remove ${r.name} faster: it stayed on for ${fmt1(r.a.wait)} seconds, ${vs} ${fmt1(r.b.wait)}.`);
    if (r.a.up - r.a.n < 3 || (r.ref == null ? ref || r.pct >= 0.6 : r.pct >= r.ref - 0.1)) continue;
    out.push(`Dispel more ${r.name}: ${pct(r.pct, 0)} removed last time${r.ref != null ? `, ${vs} ${pct(r.ref, 0)}` : ''}.${r.idle.length ? ` ${r.idle.slice(0, 4).map(p => nm(p.name)).join(', ')} can help.` : ''}`);
  }
  for (const x of m.hits.filter(x => plan ? x.name in plan.watch && !/^Can't be avoided/.test(plan.watch[x.name]) : x.name !== 'Melee')) {
    const b = ref && (ref.hits || []).find(y => y.name === x.name), a = x.n / m.dur * 60, c = b ? b.n / ref.dur * 60 : 0;
    if (ref && x.n >= 5 && a > c * 1.5 && a - c >= 1.5) out.push(`Fewer hits from ${x.name}: ${fmt1(a)} a minute, ${vs} ${fmt1(c)}. Most: ${Object.entries(x.who).sort((p, q) => q[1][0] - p[1][0]).slice(0, 3).map(([n]) => nm(n)).join(', ')}.`);
  }
  for (const x of m.int) if (x.done) out.push(`Interrupt every ${x.name}: ${x.done} of ${x.done + x.n} went off.`);
  const by = {}; for (const d of m.dead) if (d.by) by[d.by] = (by[d.by] || 0) + 1;
  for (const [n, k] of byCount(by)) if (k > 1) out.push(`${k} deaths to ${n}: ${m.dead.filter(d => d.by === n).slice(0, 4).map(d => `${nm(d.n)} ${clock(d.t)}`).join(', ')}${k > 4 ? ` and ${k - 4} more` : ''}.`);
  return out;
}

async function planCard(rep, cur) {
  const files = await Promise.all(rep.kills.map(f => getJson(`mech/${rep.code}-${f.id}.json`).catch(() => null)));
  const mechs = new Map(); rep.kills.forEach((f, i) => { if (files[i] && files[i].v === 1) mechs.set(f.id, files[i]); });
  const others = otherBosses(rep);
  await Promise.all(others.map(async o => { const m = await getJson(`mech/${o.rep.code}-${o.f.id}.json`).catch(() => null); if (m && m.v === 1) o.m = m; }));
  const ref = await getJson(`mech/ref-${cur.enc}-${cur.size || 0}-${cur.diff || 0}.json`).catch(() => null), ok = ref && ref.v === 1 ? ref : null;
  return `<div class="card plan" id="plan"><h3>Do better next time</h3>${how('est', `Dispels, interrupts, hits and deaths are read from the log. The advice is written by hand and may not fit every raid.`)}
    <p class="small muted" style="margin:2px 0 8px">Most important first. Pick a boss to see what to change, who does it and who got hit.</p>
    ${planOverview(rep, mechs, cur.id, others)}<div class="plan-boss">${planBoss(rep, cur, mechs.get(cur.id), ok)}</div>
    ${ok ? `<p class="small muted" style="margin-bottom:0">Compared with <a href="https://forever.warcraftlogs.com/reports/${esc(ok.code)}?fight=${ok.fight}" target="_blank" rel="noopener">${esc(ok.guild)}'s kill ↗</a>. “Removed” is how many of the debuffs were dispelled. The rest ran out or ended another way, and some may have been left on purpose.</p>` : ''}</div>`;
}
