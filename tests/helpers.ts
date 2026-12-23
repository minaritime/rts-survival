import { TICKS_PER_SECOND } from '../src/data/constants.ts';
import { MAP1_ROWS } from '../src/maps/map1.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { createWorld, nodeAt, stepWorld, type World } from '../src/sim/world.ts';
import { createTrainedUnit, type ResourceNode, type Unit } from '../src/sim/entities.ts';

/**
 * 1맵, 시작 기지 없이 시작 자리(S)에 일꾼 하나만 (규칙 테스트용).
 * 그 일꾼은 commander() 로 꺼낸다 (2026-12-23 지휘관을 없애기 전 테스트들이 "시작 자리의 한 유닛"을 쓰던 자리)
 */
export function newWorld(): World {
  const world = createWorld(parseMap(MAP1_ROWS), 1, null, false);
  world.units.push(createTrainedUnit(world.nextId++, 'worker', world.map.features.start));
  return world;
}

/** seconds 만큼 틱을 돌린다 */
export function run(world: World, seconds: number): void {
  const ticks = Math.round(seconds * TICKS_PER_SECOND);
  for (let i = 0; i < ticks; i++) stepWorld(world);
}

/** 조건이 맞을 때까지 돌리고 걸린 초를 돌려준다. limit 초를 넘으면 실패 */
export function runUntil(world: World, done: () => boolean, limitSeconds: number): number {
  const startTick = world.tick;
  const limitTicks = limitSeconds * TICKS_PER_SECOND;
  while (!done()) {
    if (world.tick - startTick > limitTicks) throw new Error(`${limitSeconds}초 안에 끝나지 않음`);
    stepWorld(world);
  }
  return (world.tick - startTick) / TICKS_PER_SECOND;
}

/** 시작 자리에 둔 첫 일꾼 (newWorld) */
export function commander(world: World): Unit {
  const c = world.units.find((u) => u.owner === 'player' && u.kind === 'worker');
  if (!c) throw new Error('시작 일꾼 없음');
  return c;
}

export function node(world: World, x: number, y: number): ResourceNode {
  const n = nodeAt(world, x, y);
  if (!n) throw new Error(`(${x}, ${y})에 자원 없음`);
  return n;
}
