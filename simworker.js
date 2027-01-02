// Kører WoWSims Forever (WebAssembly) i en baggrundstråd, så siden ikke fryser. Én besked = én simulering.
importScripts('data/sim/wasm_exec.js');
let ready;
const up = new Promise(r => (ready = r));
self.wasmready = () => ready();
self.onmessage = async ({ data: m }) => {
  if (m.type === 'init') {
    try {
      const go = new Go();
      go.run(await WebAssembly.instantiate(m.module, go.importObject));
      await up;
      postMessage({ type: 'ready' });
    } catch (e) { postMessage({ type: 'failed', error: String(e && e.message || e) }); }
    return;
  }
  try {
    const out = JSON.parse(self.raidSimJson(m.request) || 'null');
    if (!out) throw new Error('the simulator could not read the setup');
    if (out.error && out.error.message) throw new Error(out.error.message.split('\n')[0]);
    const p = out.raidMetrics.parties[0].players[0];
    postMessage({ id: m.id, dps: p.dps.avg, sd: p.dps.stdev, all: p.dps.allValues, tps: p.threat && p.threat.avg, dtps: p.dtps && p.dtps.avg,
      ...(m.actions ? { actions: (p.actions || []).map(a => ({ id: a.id, casts: (a.targets || []).reduce((s, t) => s + (t.casts || 0), 0), dmg: (a.targets || []).reduce((s, t) => s + (t.damage || 0), 0) })) } : {}) });
  } catch (e) { postMessage({ id: m.id, error: String(e && e.message || e) }); }
};
