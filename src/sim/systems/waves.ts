import { CREATURES, STAGE1_WAVES, WAVES, type MonsterKind, type WavePlan } from '../../data/monsters.ts';
import { createCreature } from '../entities.ts';
import { nextRandom, pickOne } from '../random.ts';
import { entranceDirections, type Direction, type World } from '../world.ts';

/**
 * 생존형 괴물 공격 일정 (기획.md 8-1).
 * n 번째 공격 가치 = firstValue x growth^(n-1). 뒤로 갈수록 여러 방향에서 한꺼번에, 더 강해진 괴물이 온다 (12/21 사용자 요청, 2스테이지).
 * 다음 공격 방향은 미리 정해 두고 30초 전부터 화면이 알린다 (waveWarning).
 */

export function waveValue(n: number, plan: WavePlan = STAGE1_WAVES): number {
  return plan.firstValue * plan.growth ** (n - 1);
}

/** 생존형 공격을 켠다: 그 스테이지 일정으로 첫 공격 시각·버틸 시간을 맞춤 */
export function startWaves(world: World, plan: WavePlan): void {
  const w = world.waves;
  w.enabled = true;
  w.plan = plan;
  w.number = 1;
  w.lastAt = 0;
  w.nextAt = plan.firstSeconds;
  w.surviveSeconds = plan.surviveSeconds;
}

/** 그 번째 공격에서 이 괴물이 차지하는 가치 비율 */
function shareAt(n: number, from: number, [start, step, max]: WavePlan['chargerShare']): number {
  return Math.min(max, start + step * (n - from));
}

/** n 번째 공격에 올 괴물 수 */
export function waveComposition(n: number, plan: WavePlan = STAGE1_WAVES): Readonly<Record<MonsterKind, number>> {
  const value = waveValue(n, plan);
  const countOf = (kind: 'charger' | 'spitter' | 'flyer' | 'exploder', from: number | null, curve: WavePlan['chargerShare']): number =>
    from === null || n < from ? 0 : Math.max(1, Math.round((value * shareAt(n, from, curve)) / CREATURES[kind].value));
  const charger = countOf('charger', plan.chargerFromWave, plan.chargerShare);
  const spitter = countOf('spitter', plan.spitterFromWave, plan.spitterShare);
  const flyer = countOf('flyer', plan.flyerFromWave, plan.flyerShare);
  const exploder = countOf('exploder', plan.exploderFromWave ?? null, plan.exploderShare ?? [0, 0, 0]);
  const boss = bossCount(n, plan);
  const others =
    charger * CREATURES.charger.value +
    spitter * CREATURES.spitter.value +
    flyer * CREATURES.flyer.value +
    exploder * CREATURES.exploder.value +
    boss * CREATURES.boss.value;
  const swarm = Math.max(1, Math.round(value - others));
  return { swarm, charger, spitter, flyer, exploder, boss };
}

/** 우두머리: bossFromWave 번째에 1기, 그 뒤 bossEvery 번째마다 1기 */
function bossCount(n: number, plan: WavePlan): number {
  const from = plan.bossFromWave;
  if (from === undefined || n < from) return 0;
  return (n - from) % (plan.bossEvery ?? 1) === 0 ? 1 : 0;
}

/** n 번째 공격 괴물의 체력·공격 배율 */
export function waveStrength(n: number, plan: WavePlan): number {
  return 1 + plan.strengthPerWave * (n - 1);
}

/** n 번째 공격이 몇 방향에서 오는지 */
export function waveWays(n: number, plan: WavePlan): number {
  if (plan.threeWaysFromWave !== null && n >= plan.threeWaysFromWave) return 3;
  return plan.twoWaysFromWave !== null && n >= plan.twoWaysFromWave ? 2 : 1;
}

/** 서로 다른 방향 count 개를 고른다 (맵에 입구가 모자라면 있는 만큼) */
export function pickDirections(world: World, count: number): Direction[] {
  let left = entranceDirections(world);
  const picked: Direction[] = [];
  while (picked.length < count && left.length > 0) {
    const d = pickOne(world, left);
    picked.push(d);
    left = left.filter((x) => x !== d);
  }
  return picked;
}

/** 괴물을 방향마다 고루 나눠 그 입구 칸들에 세운다 (겹치지 않게 조금씩 흩뜨림) */
export function spawnWave(world: World, n: number, directions: readonly Direction[]): void {
  const sides = directions.map((d) => world.map.features.entrances[d]).filter((gates) => gates.length > 0);
  if (sides.length === 0) return;
  const { plan } = world.waves;
  const comp = waveComposition(n, plan);
  const kinds: MonsterKind[] = [
    ...Array<MonsterKind>(comp.boss).fill('boss'),
    ...Array<MonsterKind>(comp.charger).fill('charger'),
    ...Array<MonsterKind>(comp.exploder).fill('exploder'),
    ...Array<MonsterKind>(comp.spitter).fill('spitter'),
    ...Array<MonsterKind>(comp.flyer).fill('flyer'),
    ...Array<MonsterKind>(comp.swarm).fill('swarm'),
  ];
  const power = waveStrength(n, plan);
  kinds.forEach((kind, i) => {
    const gates = sides[i % sides.length]!;
    const gate = gates[Math.floor(i / sides.length) % gates.length]!;
    const c = createCreature(world.nextId++, kind, gate, power);
    c.x += (nextRandom(world) - 0.5) * 0.6;
    c.y += (nextRandom(world) - 0.5) * 0.6;
    c.prevX = c.x;
    c.prevY = c.y;
    world.creatures.push(c);
  });
}

/** 다음 공격까지 간격: 끝나기 2분 전부터는 절반 (최후의 파도) */
export function intervalAfter(at: number, surviveSeconds: number | null, plan: WavePlan = STAGE1_WAVES): number {
  const final = surviveSeconds !== null && at >= surviveSeconds - WAVES.finalSeconds;
  return final ? plan.intervalSeconds / 2 : plan.intervalSeconds;
}

/** 끝나기 전에 아직 올 공격이 있는지 */
export function hasMoreWaves(world: World): boolean {
  const w = world.waves;
  return w.enabled && w.retreatAt === null && (w.surviveSeconds === null || w.nextAt < w.surviveSeconds);
}

export function stepWaves(world: World, now: number): void {
  const w = world.waves;
  if (!w.enabled) return;
  if (w.retreatAt !== null) {
    stepRetreat(world, now);
    return;
  }
  if (w.surviveSeconds !== null && now >= w.surviveSeconds) {
    // 버텼다: 맵의 괴물이 모두 물러간다. 새 괴물은 더 안 나옴
    w.retreatAt = now;
    for (const c of world.creatures) {
      c.retreating = true;
      c.path = [];
      c.targetId = null;
    }
    return;
  }
  if (now < w.nextAt || !hasMoreWaves(world)) return;
  spawnWave(world, w.number, w.directions);
  w.lastAt = w.nextAt;
  w.number += 1;
  w.nextAt += intervalAfter(w.nextAt, w.surviveSeconds, w.plan);
  w.directions = pickDirections(world, waveWays(w.number, w.plan));
}

/** 물러가는 동안: 다 빠지거나 정한 시간이 지나면 승리 */
function stepRetreat(world: World, now: number): void {
  const left = world.creatures.some((c) => c.hp > 0);
  if (!left || now >= world.waves.retreatAt! + WAVES.retreatSeconds) world.outcome = 'victory';
}

/** 공격이 30초 안에 오면 방향들과 남은 초. 아니면 null */
export function waveWarning(world: World, now: number): { directions: readonly Direction[]; secondsLeft: number } | null {
  const w = world.waves;
  if (!hasMoreWaves(world)) return null;
  const left = w.nextAt - now;
  return left > 0 && left <= WAVES.warnSeconds ? { directions: w.directions, secondsLeft: left } : null;
}

/** 지난 공격(첫 공격이면 판 시작)부터 다음 공격까지 얼마나 왔는지 0~1 (최후의 파도에서 간격이 줄어도 맞게) */
export function waveProgress(lastAt: number, nextAt: number, now: number): number {
  const span = nextAt - lastAt;
  return span <= 0 ? 1 : Math.max(0, Math.min(1, (now - lastAt) / span));
}
