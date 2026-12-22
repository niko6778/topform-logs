// Til browseren: bygger en WoWSims-forespørgsel ud fra det, siden har gemt om en spiller i en kamp.
// Det meste er Parse Mirrors kode (MIT, github.com/nordens-paris/tools); her oversættes blot fra vores format.
import { buildRequest, setupFromRaw, environmentOf, encounterOf, unknownItems, raidAurasOf, type SimPlayerSetup } from '../server/sim/request.ts';
import { buildEnvironment, STAT, WORLD_BUFFS } from '../server/sim/environment.ts';
import { detectConsumes, consumableById } from '../server/data/consumes.ts';
import { RACIALS, petFamily } from '../server/analysis/collect.ts';
import { consumables, itemInfo, enchantInfo, spellName, loadJson } from '../server/data/db.ts';
import { closestTalentPreset } from '../server/sim/request.ts';
import { specs } from '../server/specs/index.ts';
import { tankSimSpecs } from '../server/specs/tank-sim.ts';
import { castLabel } from '../server/specs/types.ts';
import { assumedClassBuffs, withAssumedBuffs } from "../server/analysis/longBuffs.ts";

const PET_SUMMONS = new Set([883, 688, 712, 691, 697, 30146, 31687]);
export const specFor = (cls: string, spec: string, tank: boolean) => (tank ? tankSimSpecs[cls] : specs.find(s => s.className === cls && s.specName === spec));
export const hasItem = (id: number) => !!itemInfo(id);

/** p: { name, cls, spec, tank, enc, boss, dur, gear: {slot: {id, permanentEnchant, temporaryEnchant}}, talents, split, race, horde,
 *  auras/debuffs: [{id,name,uptime,uses}], own: [navne], casts: [{id,name,count,times}], abil: [{id,name,total,uses,landed,misses,subs}], shaman: antal andre shamans, execute } */
export function rawOf(p: any): any {
  const spec = specFor(p.cls, p.spec, p.tank);
  if (!spec) return null;
  const gear: any[] = [];
  for (let i = 0; i < 19; i++) gear.push(p.gear[i] ?? { id: 0 });
  const swings = (l: any[]) => l.reduce((s, a) => s + (a.landed || 0) + (a.misses || 0), 0);
  const wt = { windfury: swings(p.abil.filter((a: any) => a.name === 'Windfury Totem')), flametongue: swings(p.abil.filter((a: any) => a.id === 16368)), swings: swings(p.abil.filter((a: any) => a.id === 1)) };
  // Loggen viser sjældent de lange class-buffs (Mark, Fortitude, Kings …): de regnes for oppe, når nogen i raidet kan give dem
  const buffs = withAssumedBuffs(p.auras.map((a: any) => ({ id: a.id, name: spellName(a.id, a.name), icon: a.icon, uptimePct: a.uptime * 100, uses: a.uses || 0 })), assumedClassBuffs(p.icons ?? [], `${p.cls}-${p.spec}`, !spec.caster));
  if (p.shamans) { // totems giver heller ingen aura i loggen
    const add = (id: number, name: string) => { if (!buffs.some((b: any) => b.name === name)) buffs.push({ id, name, uptimePct: 100, uses: 0, assumed: true }); };
    if (!spec.caster) { add(25362, 'Strength of Earth'); if (!(wt.windfury && p.shamans === 1)) add(25360, 'Grace of Air'); }
    if (!/Warrior|Rogue/.test(p.cls)) add(10494, 'Mana Spring');
  }
  const casts = p.casts.map((c: any) => ({ id: c.id, name: spellName(c.id, c.name), icon: c.icon, casts: c.count, perMinute: c.count / (p.dur / 60), times: c.times }));
  const outcomes = p.abil.filter((a: any) => !a.subs).map((a: any) => ({ name: a.id === 1 ? 'Melee' : spellName(a.id, a.name), total: a.total, landed: a.landed || 0, crits: a.crits || 0, avoided: a.misses || 0, normalAvg: a.avgNormal || 0, critAvg: a.avgCrit || 0 }));
  const total = p.abil.reduce((s: number, a: any) => s + a.total, 0);
  const pets = p.abil.filter((a: any) => a.subs || PET_SUMMONS.has(a.id)).map((a: any) => {
    const summon = spellName(a.id, a.name), kind = PET_SUMMONS.has(a.id) ? 'pet' : /totem/i.test(summon) && !/elemental/i.test(summon) ? 'totem' : 'guardian';
    return { name: a.name, kind, summon, damage: a.total, sharePct: total ? a.total / total * 100 : 0, abilities: a.subs || [], ...(p.cls === 'Hunter' && kind === 'pet' ? { family: petFamily(a.subs || []) } : {}) };
  });
  const consumes = detectConsumes({ buffs, casts, mhTempEnchant: gear[15]?.temporaryEnchant, ohTempEnchant: gear[16]?.temporaryEnchant, damage: p.abil.map((a: any) => a.name) });
  const racial = Object.entries(RACIALS).find(([n]) => casts.some((c: any) => c.name === n))?.[1] ?? (p.abil.some((a: any) => a.name === 'Touch of the Grave') ? 'RaceUndead' : undefined);
  const race = racial ?? p.race ?? (p.horde ? spec.sim.defaultRace.horde : spec.sim.defaultRace.alliance);
  const names = new Set<string>([...spec.cooldowns, ...(spec.sim.timedCooldowns ?? []).map(c => c.name)]);
  const cooldowns = [...names].map(n => ({ name: castLabel(spec, n), times: casts.filter((c: any) => c.name === n).flatMap((c: any) => c.times || []).sort((a: number, b: number) => a - b) })).filter(c => c.times.length);
  return {
    spec, raceGuessed: !racial,
    raw: {
      combatant: { gear, strength: p.stats?.str, agility: p.stats?.agi }, consumes, raceProto: race, executeProportion: p.execute, hasPet: pets.some((x: any) => x.kind === 'pet'), petIcons: [],
      ownAuras: p.own || [], outcomes, encounterId: p.enc, encounterName: p.boss, weaponTotems: wt, allGaps: [], bossHp: [], resourceAtPull: 0,
      fight: { name: p.name, className: p.cls, specName: p.spec, durationSec: p.dur, talents: p.talents || closestTalentPreset(spec, p.split || [0, 0, 0]), casts, buffs, bossDebuffs: p.debuffs.map((d: any) => ({ id: d.id, name: spellName(d.id, d.name), uptimePct: d.uptime * 100, uses: d.uses || 1 })), cooldowns, pets, consumes: consumes.list, gear: [] },
    },
  };
}

/** En forespørgsel for spilleren som i loggen, evt. med ændringer: { gear: {slot: item}, env: e => void, consumes: list => list, bonus: {stat: værdi}, dropBuffs } */
export function request(r: any, o: any = {}) {
  const { spec, raw } = r;
  const player: SimPlayerSetup = setupFromRaw(raw, spec);
  if (o.gear) { player.gear = [...player.gear]; for (const [i, g] of Object.entries(o.gear)) player.gear[+i] = g as any; }
  if (o.consumes) player.consumes = o.consumes([...player.consumes]);
  if (o.talents) player.talents = o.talents;
  const env: any = structuredClone(environmentOf(raw, spec));
  if (o.env) o.env(env);
  for (const [k, v] of Object.entries(o.bonus ?? {})) env.bonusStats[+k] = (env.bonusStats[+k] ?? 0) + (v as number);
  return buildRequest({ spec, player, env, durationSec: o.dur ?? raw.fight.durationSec, encounter: encounterOf(raw) as any, iterations: o.iterations ?? 500, allValues: true, ...(o.tank ? { tank: o.tank, tankHealing: o.tankHealing } : {}) } as any);
}
export const envOf = (r: any) => environmentOf(r.raw, r.spec);
export const consumesOf = (r: any) => r.raw.consumes.list;
export const missingItems = (r: any) => unknownItems(r.raw.combatant.gear);
/** Consumables fra en andens auras/casts, i samme format */
export const consumesFrom = (p: any) => rawOf(p)?.raw.consumes.list ?? [];
export { itemInfo, enchantInfo, consumables, consumableById, spellName, STAT, WORLD_BUFFS, loadJson, buildEnvironment, raidAurasOf };
