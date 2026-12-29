// ---------- Sunder Armor: hvor hurtigt kom de 5 stacks op, faldt den af, og hvem kan gøre det bedre ----------
// Data fra tools/sunder.mjs: data/sunder/<log>-<kamp>.json og data/sunder/ref-<boss>.json (Unmuted og de hurtigste guilds)
const SUN = { aim: 7, need: 5 }; // 7 sek. = midten af 49 kills fra andre guilds (december 2026)
// Angreb der bruger samme global cooldown som Sunder. Heroic Strike, Bloodrage, stances og taunt gør ikke
const SUN_OTHER = /^(bloodthirst|whirlwind|mortal strike|slam|hamstring|overpower|execute|shield slam|revenge|rend|battle shout|demoralizing shout|thunder clap|concussion blow|cleaving strike|sweeping strikes|death wish|piercing howl)$/i;
const sunAt = t => clock(Math.max(0, Math.round(t)));
const sunSec = t => (t == null ? '–' : `${fmt1(t)} s`);

// Hver gang de 5 stacks skulle bygges op: ved pull, når bossen kommer (igen), og når Sunder faldt af
function sunBuilds(b, dur) {
  const out = [], stackAt = t => { let k = 0; for (const [x, , y] of b.ev) { if (x > t) break; if (y >= 0) k = y; } return k; };
  b.on.forEach(([s, e], i) => {
    if (e - s < 20) return; // så kort tid er ikke nok til at dømme nogen
    const end = Math.min(e, dur), starts = [];
    if (stackAt(s) < SUN.need || !i) starts.push([s, !i ? (s ? 'arrives' : 'pull') : 'back']);
    for (const [t, , k] of b.ev) if (!k && t > s + 2 && t < end - 5) starts.push([t, 'dropped']);
    for (const [from, kind] of starts) {
      const prev = out[out.length - 1]; if (prev && prev.i === i && prev.to5 == null) { prev.drops++; continue; } // nåede aldrig 5: samme forsøg
      const ev = b.ev.filter(([t]) => t >= from - 1.5 && t <= end), hit = ev.find(([t, , k]) => k >= SUN.need && t >= from);
      if (!hit && end - from < 20) continue; // bossen var væk eller død, før det kunne nås
      const to5 = hit ? Math.max(0, hit[0] - from) : null, stop = hit ? hit[0] : Math.min(end, from + 30);
      out.push({ i, from, kind, to5, stop, end, drops: 0, ev: ev.filter(([t, w]) => w && t <= stop + 0.05) });
    }
  });
  return out;
}
// Andel af tiden, hvor bossen kunne rammes, med 5 stacks
function sunShare(b, dur) {
  let up = 0, all = 0;
  for (const [s, e0] of b.on) {
    const e = Math.min(e0, dur); let t = s, k = 0; all += e - s;
    for (const [x, , y] of b.ev) { if (y < 0) continue; if (x <= s) { k = y; continue; } if (x > e) break; if (k >= SUN.need) up += x - t; t = x; k = y; }
    if (k >= SUN.need) up += e - t;
  }
  return all ? up / all : null;
}
// Målet er 7 sekunder, eller det andre guilds bruger, når bossen gør det svært for alle
const sunAim = r => Math.max(SUN.aim, r.ref5 || 0);
const sunGrade = (x, r) => { const aim = sunAim(r); return x.to5 == null || x.to5 > aim + 3 ? 'bad' : x.to5 > aim + 0.5 ? 'warn' : 'ok'; };
const SUN_KIND = { pull: 'Pull', arrives: 'Boss arrives', back: 'Boss is back', dropped: 'Fell off' };

// Én boss i ét kill: vores tal ved siden af de andre guilds
function sunFight({ f, d }) {
  const x = d.sun; if (!x || x.v !== 1 || x.partial) return null;
  const refs = ((d.sunRef && d.sunRef.kills) || []).map(k => ({ ...k, by: new Map(k.b.map(b => [b.n, b])) })), wars = Object.entries(d.players).filter(([, p]) => p.cls === 'Warrior');
  if (!wars.length) return null;
  const touched = x.b.filter(b => b.ev.some(e => e[1])), bosses = touched.length ? touched : x.b.slice().sort((a, b) => sunLen(b) - sunLen(a)).slice(0, 1);
  return { f, d, wars, rows: bosses.map(b => {
    const builds = sunBuilds(b, x.dur), them = refs.map(k => { const y = k.by.get(b.n); return y && y.ev.length ? { guild: k.guild, code: k.code, fight: k.fight, dur: k.dur, y, first: sunBuilds(y, k.dur)[0], share: sunShare(y, k.dur) } : null; }).filter(Boolean);
    return { n: b.n, b, builds, share: sunShare(b, x.dur), them, ref5: medianOf(them.map(t => t.first && t.first.to5)), refShare: medianOf(them.map(t => t.share)), refBest: them.filter(t => t.first && t.first.to5 != null).sort((p, q) => p.first.to5 - q.first.to5)[0] };
  }) };
}
const sunFiles = (rep, f) => [getJson(`sunder/${rep.code}-${f.id}.json`).catch(() => null), getJson(`sunder/ref-${f.enc}-${f.size || 0}-${f.diff || 0}.json`).catch(() => null)];
const sunLen = b => b.on.reduce((a, [s, e]) => a + e - s, 0);

// Hvad lavede hver warrior, mens stacks blev bygget op?
function sunWho(fight, x) {
  return fight.wars.map(([name, p]) => {
    const names = new Map((p.s.casts || []).map(c => [c.id, c.name])), dead = (diedIn(fight.d, name) || [])[0];
    const mine = x.ev.filter(e => e[1] === name), t = mine.map(e => e[0]);
    const other = (p.s.ev || []).map(([ms, id]) => [ms / 1000, names.get(id) || '']).filter(([s, n]) => s >= x.from && s < Math.min(x.stop, x.from + 15) && SUN_OTHER.test(n));
    return { name, landed: mine.filter(e => e[2] > 0).length, missed: mine.filter(e => e[2] < 0).length, first: t.length ? Math.max(0, t[0] - x.from) : null, mine, other, dead: dead != null && dead <= x.from };
  }).filter(w => !w.dead);
}
// Samlet pr. warrior: kun opbygninger, der var for langsomme, tæller som noget at rette
function sunPlayers(list) {
  const by = new Map();
  for (const fight of list) for (const r of fight.rows) {
    for (const x of r.builds) {
      const slow = sunGrade(x, r) !== 'ok', who = sunWho(fight, x), at = shortBoss(r.n) + (x.kind === 'pull' ? '' : ` at ${sunAt(x.from)}`);
      for (const w of who) {
        const o = by.get(w.name) || by.set(w.name, { name: w.name, builds: 0, slow: 0, landed: 0, needed: 0, first: [], other: 0, none: 0, late: 0, at: [], casts: 0, missed: 0 }).get(w.name);
        o.builds++; o.landed += w.landed; o.needed += who.reduce((a, y) => a + y.landed, 0); if (w.first != null) o.first.push(w.first);
        if (!slow) continue;
        o.slow++; o.other += w.other.length;
        if (!w.mine.length) o.none++; else if (w.first > 4) o.late++;
        if (w.other.length >= 2 || !w.mine.length) o.at.push([at, w.other.length, r.n]);
      }
    }
    for (const [, w, k] of r.b.ev) { const o = by.get(w); if (o) { o.casts++; if (k < 0) o.missed++; } }
  }
  return [...by.values()].sort((a, b) => b.other + b.none * 2 - a.other - a.none * 2);
}
// Ét kort råd og de bosser, det betyder mest på. Detaljerne ses på tidslinjen for bossen
function sunAdvice(o) {
  if (!o.at.length && !o.late) return null;
  const part = o.slow ? o.none / o.slow : 0;
  const text = part >= 0.4 ? `Help build it. No Sunder from them on ${o.none} of ${o.slow} slow build-ups.` : o.late >= o.slow / 3 ? `Start sooner. The first Sunder came after more than 4 s on ${o.late} of ${o.slow} slow build-ups.` : 'Keep using Sunder until it has 5 stacks, then your other attacks.';
  return { text, at: [...o.at].sort((a, b) => b[1] - a[1]).slice(0, 3) };
}

// Tidslinje: en række pr. warrior. Tal = stacks efter kastet, ✕ = missede, prik = et andet angreb
function sunTrack(lanes, from, span, aim) {
  const x = t => `${Math.min(100, Math.max(0, (t - from) / span * 100)).toFixed(2)}%`, ticks = []; for (let t = 0; t <= span; t += span > 20 ? 5 : 2) ticks.push(t);
  return `<div class="sun-track"><div class="sun-lane sun-axis"><span></span><div>${ticks.map(t => `<i style="left:${x(from + t)}">${t}s</i>`).join('')}</div></div>
    ${lanes.map(l => `<div class="sun-lane"><span title="${esc(l.name)}">${esc(l.name)}</span><div><u style="left:${x(from + aim)}"></u>
      ${l.other.map(([t, n]) => `<s style="left:${x(t)}" title="${esc(n)} at ${fmt1(t - from)} s"></s>`).join('')}
      ${l.mine.map(([t, , k]) => `<b class="${k < 0 ? 'miss' : k >= SUN.need ? 'full' : ''}" style="left:${x(t)}" title="${k < 0 ? 'Sunder missed' : `Sunder: ${k} stack${k > 1 ? 's' : ''}`} at ${fmt1(t - from)} s">${k < 0 ? '✕' : k}</b>`).join('')}</div></div>`).join('')}</div>`;
}
function sunBuildHtml(fight, r, x) {
  const who = sunWho(fight, x), g = sunGrade(x, r), ref = r.refBest, first = x === r.builds[0];
  const span = Math.max(12, Math.min(30, Math.ceil(x.stop - x.from) + 1), first && ref ? Math.min(20, Math.ceil(ref.first.to5) + 1) : 0);
  const title = x.kind === 'pull' ? 'Pull' : `${SUN_KIND[x.kind]} at ${sunAt(x.from)}`;
  const last = x.kind === 'dropped' ? r.b.ev.filter(([t, w, k]) => w && k > 0 && t < x.from).pop() : null;
  const by = ref && first ? [...new Set(ref.first.ev.map(e => e[1]))].map(n => ({ name: n, mine: ref.first.ev.filter(e => e[1] === n), other: [] })) : [];
  return `<h5>${title}: <span class="${g}-txt">${x.to5 == null ? 'never got to 5 stacks' : `5 stacks after ${sunSec(x.to5)}`}</span></h5>
    ${last ? `<p class="small muted">The last Sunder before that was ${esc(last[1])} at ${sunAt(last[0])}. It lasts 30 seconds, and nobody renewed it.</p>` : ''}
    ${sunTrack(who, x.from, span, sunAim(r))}
    ${by.length ? `<h5 class="muted">${esc(ref.guild)}, the fastest of those we compare with: ${sunSec(ref.first.to5)} <a href="https://forever.warcraftlogs.com/reports/${esc(ref.code)}?fight=${ref.fight}" target="_blank" rel="noopener">log ↗</a></h5>${sunTrack(by, ref.first.from, span, sunAim(r))}` : ''}`;
}

function rlSunder(fights) {
  const list = fights.map(sunFight).filter(Boolean);
  if (!list.length) return '';
  const rows = list.flatMap(fight => fight.rows.map(r => ({ fight, r })));
  const firsts = rows.filter(x => x.r.builds[0]), mid = medianOf(firsts.map(x => x.r.builds[0].to5)), slow = firsts.filter(x => sunGrade(x.r.builds[0], x.r) !== 'ok').length, drops = rows.reduce((a, x) => a + x.r.builds.filter(y => y.kind === 'dropped').length, 0);
  const them = medianOf(rows.map(x => x.r.ref5)), people = sunPlayers(list), word = { ok: 'Good', warn: 'A bit slow', bad: 'Too slow' };
  const verdict = ({ r }) => { const x = r.builds[0], g = x && sunGrade(x, r), later = r.builds.slice(1).filter(y => sunGrade(y, r) !== 'ok' && y.kind !== 'dropped').length, never = r.builds.slice(1).some(y => y.to5 == null), fell = r.builds.filter(y => y.kind === 'dropped').length;
    return !x ? '<span class="muted">too short to judge</span>' : [`<span class="${g}-txt">${word[g]}</span>`, ...(never ? ['<span class="bad-txt">never back to 5</span>'] : later ? ['<span class="warn-txt">slow later</span>'] : []), ...(fell ? [`<span class="bad-txt">fell off${fell > 1 ? ` ${fell}×` : ''}</span>`] : [])].join(' · '); };
  const cls = n => { const x = list.map(l => l.d.players[n]).find(Boolean); return CLASS_COLOR[x && x.cls] || 'inherit'; };
  return `<div class="card sun" id="sunder"><h3>Sunder Armor: the build-up</h3>${how('exact', `Every Sunder on the boss, from the log. Aim for 5 stacks within ${SUN.aim} seconds, the middle of 49 kills by other guilds. Where a boss is slower for everyone, their time is the aim. The clock starts when the boss can be hit.`)}
    <p class="sun-sum">${slow ? `<b class="${slow > firsts.length / 3 ? 'bad' : 'warn'}-txt">Slower than the aim on ${slow} of ${firsts.length} bosses.</b>` : '<b class="ok-txt">Fast enough on every boss.</b>'} You normally have 5 stacks after <b>${sunSec(mid)}</b>${them != null ? `, the other guilds after <b>${sunSec(them)}</b>` : ''}. ${drops ? `It fell off <b class="bad-txt">${drops} time${drops > 1 ? 's' : ''}</b> while the boss was still there.` : 'It never fell off by mistake.'}</p>
    <h4>Who can do better</h4>
    <div class="table-wrap"><table class="cmp sun-who"><thead><tr><th>Warrior</th><th class="num" title="Share of the stacks they put up while it was being built">Built</th><th class="num" title="Middle value of when their first Sunder came">First Sunder</th><th class="num" title="Sunders that missed, or were dodged or parried">Missed</th><th class="num" title="Attacks used instead of Sunder while a slow build-up was under 5 stacks">Other attacks first</th><th>What to change</th></tr></thead><tbody>
      ${people.map(o => { const a = sunAdvice(o); return `<tr><td><a href="${link({ p: o.name })}" style="color:${cls(o.name)}">${esc(o.name)}</a></td><td class="num">${o.needed ? pct(o.landed / o.needed, 0) : '–'}</td><td class="num">${sunSec(medianOf(o.first))}</td><td class="num">${o.casts ? pct(o.missed / o.casts, 0) : '–'}</td><td class="num ${o.other >= 5 ? 'bad-txt' : ''}">${o.other}</td><td class="sun-adv">${a ? `<div>${esc(a.text)}</div>${a.at.length ? `<div class="muted small">Look at ${a.at.map(([at, n]) => `${esc(at)} (${n} other attack${n === 1 ? '' : 's'})`).join(', ')}</div>` : ''}` : '<span class="ok-txt">Nothing stands out</span>'}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="small muted">Only build-ups slower than the aim count here. The log doesn't show rage or who was asked to Sunder, and it counts attacks on adds too. A tank may need threat first. Misses are bad luck.</p>
    <h4>Boss by boss</h4><p class="small muted" style="margin:0 0 6px">Click a boss to see who cast what, second by second.</p>
    <div class="sun-head sun-row"><span>Boss</span><span>To 5 stacks</span><span>Other guilds</span><span>Time with 5</span><span>Other guilds</span><span>Verdict</span></div>
    ${rows.map(x => { const { r, fight } = x, b0 = r.builds[0], g = b0 ? sunGrade(b0, r) : 'ok', bad = r.share != null && r.share < 0.9 && (r.refShare == null || r.share < r.refShare - 0.1);
      return `<details><summary class="sun-row"><span><b>${esc(shortBoss(r.n))}</b>${fight.rows.length > 1 && shortBoss(r.n) !== shortBoss(fight.f.name) ? ` <span class="muted small">${esc(shortBoss(fight.f.name))}</span>` : ''}</span><span class="${g}-txt"><b>${b0 ? (b0.to5 == null ? 'never' : sunSec(b0.to5)) : '–'}</b></span><span class="muted">${sunSec(r.ref5)}</span><span class="${bad ? 'bad-txt' : ''}"><b>${pct(r.share, 0)}</b></span><span class="muted">${r.refShare == null ? '–' : pct(r.refShare, 0)}</span><span>${verdict(x)}</span></summary>
        <div class="sun-body">${r.builds.map(y => sunBuildHtml(fight, r, y)).join('') || '<p class="muted">The boss could not be hit long enough at a time.</p>'}</div></details>`; }).join('')}
    <p class="small muted sun-key"><b class="sun-n">3</b> stacks after that Sunder <b class="sun-n full">5</b> all 5 <b class="sun-n miss">✕</b> missed <s></s> another attack <u></u> aim</p></div>`;
}

// Forslag til "Do better next time" på den enkelte boss
function sunTips(x) {
  const fight = sunFight(x); if (!fight) return [];
  return fight.rows.flatMap(r => r.builds.filter(b => sunGrade(b, r) !== 'ok').slice(0, 2).map(b => {
    const who = sunWho(fight, b).filter(w => w.other.length >= 2 || !w.mine.length).map(w => w.name), names = who.length ? ` ${who.join(', ')}: Sunder first, other attacks after.` : '';
    if (b.kind === 'dropped') return `Renew Sunder on ${shortBoss(r.n)} every 20 seconds: it fell off at ${sunAt(b.from)}.`;
    return `Faster Sunder on ${shortBoss(r.n)}${b.kind === 'pull' ? '' : ` when the boss ${b.kind === 'back' ? 'comes back' : 'arrives'} at ${sunAt(b.from)}`}: ${b.to5 == null ? 'never got to 5 stacks' : `5 stacks took ${sunSec(b.to5)}`}, aim for ${Math.round(sunAim(r))} s.${names}`;
  }));
}
// Tiden med 5 stacks til Boss debuffs-tabellen. Målet er det, andre guilds når, når bossen går væk undervejs
function sunDuty(x) {
  const fight = sunFight(x); if (!fight) return null;
  const len = fight.rows.map(r => sunLen(r.b)), all = len.reduce((a, b) => a + b, 0); if (!all) return null;
  const avg = k => fight.rows.reduce((a, r, i) => a + (r[k] == null ? r.share : r[k]) * len[i], 0) / all;
  return { up: avg('share'), aim: Math.min(0.9, avg('refShare')), who: [...new Set(fight.rows.flatMap(r => r.b.ev.map(e => e[1])).filter(Boolean))] };
}
