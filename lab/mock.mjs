// Falsk Warcraft Logs: tester køen i tools/fetch.mjs uden at bruge point
let spent = 0; globalThis.__n = { calls: 0, over20: 0, p20: 0, rank: 0, scan: 0 };
const N = globalThis.__n, LIMIT = +process.env.MOCK_LIMIT || 1000;
globalThis.fetch = async (url, o = {}) => {
  const J = x => ({ ok: true, status: 200, json: async () => x, text: async () => JSON.stringify(x) });
  if (/oauth/.test(url)) return J({ access_token: 'x' });
  if (!/api\/v2/.test(url)) return { ok: false, status: 404, json: async () => null };
  const { query, variables: v = {} } = JSON.parse(o.body); N.calls++; spent++;
  const rate = { limitPerHour: LIMIT, pointsSpentThisHour: spent, pointsResetIn: 100 };
  const reports = Object.fromEntries([...query.matchAll(/(\w+): report\(/g)].map(m => [m[1], null]));
  const d = { rateLimitData: rate, reportData: { report: null, ...reports }, characterData: {}, worldData: { encounter: null }, gameData: { classes: [] } };
  if (/characterRankings/.test(query)) { if (v.p > 20) { N.over20++; d.worldData.encounter = { characterRankings: { error: 'max page' } }; } else { if (v.p === 20) N.p20++;
    if (process.env.MOCK_FAIL) d.worldData.encounter = { characterRankings: { error: 'broken' } };
    else d.worldData.encounter = { characterRankings: { rankings: Array.from({ length: 100 }, (_, i) => ({ name: 'P' + i, amount: 1, report: { code: 'x', fightID: 1 }, bracketData: 60, duration: 2e5 })) } }; } }
  if (/dps: rankings/.test(query)) N.rank++;
  if (/fightRankings/.test(query)) d.worldData.encounter = { fightRankings: { rankings: [] } };
  N.scan += (query.match(/: character\(/g) || []).length;
  return J({ data: d });
};
process.on('exit', () => console.log('GOT', process.env.LABEL, JSON.stringify(N)));
