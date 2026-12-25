import fs from 'node:fs';
const s = fs.readFileSync('tools/fetch.mjs', 'utf8'), a = s.indexOf('const RAID_DAYS'), b = s.indexOf('const isLive');
const f = new Function('process', 'points', s.slice(a, b) + 'return { raidTime, saveForRaid, raidLeft };')({ env: {} }, null);
const T = (d, reset, e) => { const t = Date.parse(d), r = [f.raidTime(t), f.saveForRaid(t, reset), f.raidLeft(t)], ok = r[0] === e[0] && r[1] === e[1]; console.log('GOT ' + (ok ? 'ok  ' : 'FAIL'), d, 'reset', reset, JSON.stringify(r)); };
T('2026-12-28T18:23:00+01:00', 3540, [false, false]); T('2026-12-28T18:40:00+01:00', 2520, [false, false]); T('2026-12-28T19:23:00+01:00', 3540, [false, true]);
T('2026-12-28T19:30:00+01:00', 3000, [true, true]); T('2026-12-28T22:44:00+01:00', 2000, [true, true]); T('2026-12-28T22:45:00+01:00', 2000, [false, false]);
T('2026-12-31T20:00:00+01:00', 2000, [true, true]); T('2026-12-29T20:00:00+01:00', 2000, [false, false]); T('2026-12-28T02:00:00+01:00', 2000, [false, false]);
T('2027-07-05T19:30:00+02:00', 2000, [true, true]); T('2027-07-05T22:50:00+02:00', 2000, [false, false]);
