// Til GitHub-jobbet: Parse Mirrors healer- og tankanalyse, talenttræer og boss-liv (MIT, github.com/nordens-paris/tools)
export { fetchHealerFight } from '../server/analysis/healer/data.ts';
export { FightModel } from '../server/analysis/healer/model.ts';
export { healerFightSummary, healerMetrics } from '../server/analysis/healer/metrics.ts';
export { fetchTankFight, fetchTankFightLite } from '../server/analysis/tank/data.ts';
export { tankMetrics, tankSpecIn } from '../server/analysis/tank/metrics.ts';
export { bossHpTimeline } from '../server/analysis/gaps.ts';
export { talentsFromTree, normalizeCombatantInfo, isBossEnemy } from '../server/wcl/forever.ts';
import { contextOf, healerScore, scoreInputs, SCORE_METRICS } from '../shared/healerScore.ts';
import ref from '../shared/healerScoreRef.json' with { type: 'json' };
/** Healerens tal mod andre raids healere i samme spec: plads 0-100 pr. ting, og hvad der er normalt i samme situation. */
export function healerRank(h: any, encounterId: number) {
  const inputs = scoreInputs(h), s = healerScore(inputs, ref as any, encounterId), spec = (ref as any).specs[inputs.spec];
  if (!spec) return undefined;
  const typical: Record<string, number> = {};
  for (const { key } of SCORE_METRICS) { const fit = spec.metrics[key]; if (fit) typical[key] = contextOf(inputs).reduce((a, c, i) => a + c * fit.beta[i], 0) + fit.q[(fit.q.length - 1) / 2]; }
  return { ...(s ? { score: s.percentile, parts: s.parts } : {}), values: inputs.values, typical, n: spec.healers };
}
