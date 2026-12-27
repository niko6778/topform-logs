// Falsk raid-aften: loggen vokser fra STEP til STEP
const STEP = +process.env.STEP, now = Date.now(), T0 = +process.env.T0; let spent = +(process.env.SPENT || 0), calls = 0;
const ENC = [[3337, 'Bandalar, Summit Guardian'], [3338, 'Old Gloomlurker'], [3345, 'Gharalis the Abyssal']];
const kills = [0, 0, 1, 1, 2, 2, 3, 3][STEP] ?? 3, end = STEP === 7 ? now - 50 * 60e3 : now - 30e3;
const rep = (code, off) => ({ code, title: code, startTime: T0 + off, endTime: end, zone: { id: 1, name: 'Hyjal Summit', expansion: { id: 9 } }, owner: { id: 1 }, guild: { id: 835610 },
  fights: ENC.slice(0, kills).map(([e, name], i) => ({ id: 5 + i, encounterID: e, name, kill: true, startTime: 6e5 * (i + 1) - off, endTime: 6e5 * (i + 1) + 12e4 - off, size: 20, difficulty: 3, friendlyPlayers: [1, 2, 3] })) });
const P = [[1, 'Protox Lea', 'Warrior', 'Protection', 'tanks'], [2, 'Mink Mink', 'Druid', 'Restoration', 'healers'], [3, 'Low Rida', 'Mage', 'Arcane', 'dps']];
const det = { data: { playerDetails: Object.fromEntries(['tanks', 'healers', 'dps'].map(r => [r, P.filter(p => p[4] === r).map(p => ({ id: p[0], name: p[1], type: p[2], specs: [{ spec: p[3] }], combatantInfo: {} }))])) } };
const table = { data: { totalTime: 12e4, entries: P.map(p => ({ id: p[0], name: p[1], type: p[2], total: 1e5, abilities: [], activeTime: 1e5, gear: [], guid: 1, hitCount: 1, uses: 1 })), auras: [] } };
globalThis.fetch = async (url, o = {}) => {
  const J = x => ({ ok: true, status: 200, json: async () => x });
  if (/hook/.test(url)) { console.log("   POST " + JSON.parse(o.body).content.replace(/\n/g, " | ")); return J({}); }
  if (/logs-url/.test(url)) return J({ links: (process.env.LINKS || "").split(",").filter(Boolean).map(c => ({ url: "https://forever.warcraftlogs.com/reports/" + c })) });
  if (/oauth/.test(url)) return J({ access_token: 'x' });
  if (!/api\/v2/.test(url)) return { ok: false, status: 404, json: async () => null };
  const { query: Q, variables: v = {} } = JSON.parse(o.body); calls++; spent += 3;
  if (process.env.DRY && calls > 2) return { status: 429 };
  const D = rep("DUNGEON1234567", 0); D.fights = [[99, 5, true], [98, 5, false]].map(([e, s, k], i) => ({ id: 1 + i, encounterID: e, name: "Stratholme", kill: k, startTime: 6e5 * (i + 1), endTime: 7e5 * (i + 1), size: s, difficulty: 1, friendlyPlayers: [1, 2, 3] }));
  const PUG = rep("PUGPUG12345678", 4e3); PUG.fights = [{ id: 1, encounterID: 3344, name: "Pug boss", kill: true, startTime: 9e5, endTime: 95e4, size: 10, difficulty: 3, friendlyPlayers: [1, 7, 8, 9] }];
  const live = STEP === 0 ? [] : process.env.ONLYD ? [D] : [rep('LIVEone1234567', 0), rep('LIVEtwo1234567', 9000), D, PUG].filter(r => !(process.env.HIDE || "").includes(r.code)), R = {};
  const report = code => { const r = live.find(x => x.code === code); if (!r) return null; const y = { ...r, masterData: { abilities: [], actors: [...P, [7, "Xx Pug"], [8, "Yy Pug"], [9, "Zz Pug"]].map(p => ({ id: p[0], name: p[1], type: 'Player', subType: p[2] })) }, dps: null, hps: null, pd: det };
    const m = Q.match(/fights\(fightIDs:\[(\d+)\]/); if (m) y.fights = y.fights.filter(f => f.id === +m[1]);
    return new Proxy(y, { ownKeys: t => [...new Set([...Object.keys(t), ...[...Q.matchAll(/(\w+): (table|events)\(/g)].map(x => x[1]), 'events'])], getOwnPropertyDescriptor: (t, k) => ({ enumerable: true, configurable: true, value: k in t && t[k] !== null ? t[k] : undefined }),
      get: (t, k) => (k in t ? t[k] : k === 'events' || new RegExp(`${String(k)}: events`).test(Q) ? { data: [] } : new RegExp(`${String(k)}: table`).test(Q) ? table : undefined) }); };
  for (const m of Q.matchAll(/(\w+): report\(code:"(\w+)"/g)) R[m[1]] = report(m[2]);
  if (v.c || /[{ ]report\(code:"(\w+)"/.test(Q)) R.report = report(v.c || Q.match(/[{ ]report\(code:"(\w+)"/)[1]);
  if (/g: reports/.test(Q)) R.g = { data: live };
  return J({ data: { rateLimitData: { limitPerHour: 1000, pointsSpentThisHour: spent, pointsResetIn: 900 }, reportData: R, characterData: {}, worldData: { encounter: null }, gameData: { classes: [] } } });
};
process.on('exit', () => console.log('   calls ' + calls));
