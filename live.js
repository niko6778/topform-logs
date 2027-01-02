// ---------- Live på raid-aftener ----------
// Jobbet skriver data/live.json, når en log er i gang, og efter hvert boss kill. Siden kigger efter den hvert minut
// og henter de nye tal selv – men aldrig mens man skriver, og ikke hvis man er midt på en side (så vises en knap i stedet).
const LV = { info: null, wait: false };
const LV_EVERY = 60e3, LV_STALE = 3 * 3600e3; // hører vi intet i 3 timer, er raidet nok slut
const lvLogs = () => (LV.info && Date.now() - LV.info.at < LV_STALE ? LV.info.logs || [] : []);
function lvDraw() {
  const box = $('live'); if (!box) return;
  const at = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const logs = lvLogs().map(l => {
    const rep = IDX.reports.find(r => r.code === l.code), k = rep && rep.kills[rep.kills.length - 1];
    if (!rep || !k) return `<span><span class="live-dot"></span><b>LIVE</b> ${esc(l.title || 'Raid')} – no boss kills yet</span>`;
    return `<a href="${link({ r: rep.code, b: k.id })}"><span class="live-dot"></span><b>LIVE</b> ${esc((rep.team && rep.team.name) || rep.title)} · ${rep.kills.length} ${rep.kills.length === 1 ? 'kill' : 'kills'} · latest: ${esc(shortBoss(k.name))} ${at(rep.start + k.endTime)}</a>`;
  });
  box.innerHTML = logs.join('') + (LV.wait ? '<button class="btn small primary" data-lv="1">New data – update the page</button>' : '');
  box.hidden = !box.innerHTML;
}
const lvBusy = () => { const a = document.activeElement; return (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || (typeof NX !== 'undefined' && NX.edit) || (typeof BP !== 'undefined' && BP.edit) || [...document.querySelectorAll('#view input:not([type=checkbox]):not([type=radio]):not([type=hidden]), #view textarea')].some(x => x.value !== x.defaultValue); };
async function lvUpdate() {
  const i = await fetch('data/index.json?t=' + Date.now()).then(r => (r.ok ? r.json() : null)).catch(() => null);
  if (!i || !i.reports || i.updated <= IDX.updated) return;
  IDX = i; cache.clear(); LV.wait = false; buildPlayers(); buildTeams(); await route(); lvDraw();
}
async function lvCheck() {
  if (document.hidden) return;
  const x = await fetch('data/live.json?t=' + Date.now()).then(r => (r.ok ? r.json() : null)).catch(() => null);
  if (!x) return;
  LV.info = x;
  if (x.at > (IDX.updated || 0)) { if (window.scrollY < 300 && !lvBusy()) await lvUpdate(); else LV.wait = true; }
  lvDraw();
}
document.addEventListener('click', e => { if (e.target.closest('[data-lv]')) lvUpdate(); });
document.addEventListener('visibilitychange', lvCheck);
setInterval(lvCheck, LV_EVERY); setTimeout(lvCheck, 1500);
