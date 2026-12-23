import { AUTO } from '../../data/autoControl.ts';
import type { TrainableKind } from '../../data/units.ts';
import { commandCancelTrain, commandTrain, missingUnitRequirement } from '../commands.ts';
import { goIdle, type Building, type Unit } from '../entities.ts';
import { rectDistance } from '../path.ts';
import type { World } from '../world.ts';
import { stepAutoSoldiers } from './autoSoldiers.ts';
import { stepAutoWorkers } from './autoWorkers.ts';
import { canTrain } from './production.ts';

/**
 * 지휘관만 조작하는 판 (2026-12-23, data/autoControl.ts).
 * - 건물마다 "유지 수"를 정하면 모자란 만큼 알아서 뽑는다 (한 번에 하나씩, 값이 모자라면 기다림)
 * - 일꾼은 캐고 짓고 고치고 (autoWorkers.ts), 병사는 깃발을 지키거나 지휘관을 따라간다 (autoSoldiers.ts)
 * - 플레이어가 직접 명령하는 것은 지휘관 하나뿐 (isControllable)
 */

/** 이 유닛에 직접 명령할 수 있는지: 자동 판이면 지휘관만 */
export function isControllable(world: World, unit: Unit): boolean {
  return unit.owner === 'player' && (!world.autoControl || unit.id === world.commanderId);
}

/** 일꾼·지휘관 말고 싸우거나 돕는 유닛 (병사·차량) */
export function isFighter(world: World, unit: Unit): boolean {
  return unit.owner === 'player' && unit.hp > 0 && unit.kind !== 'worker' && unit.id !== world.commanderId;
}

/** 이 건물에서 나와 살아 있는 유닛 + 줄에 선 것 (벙커에 탄 것도 셈) */
export function keptCount(world: World, b: Building, kind: TrainableKind): number {
  const mine = (u: Unit): boolean => u.homeId === b.id && u.kind === kind && u.hp > 0;
  const inside = world.buildings.reduce((sum, x) => sum + x.garrison.filter(mine).length, 0);
  return world.units.filter(mine).length + inside + b.trainQueue.filter((k) => k === kind).length;
}

/** 유지 수 바꾸기 (+1 / -1). 줄인 만큼 아직 안 나온 예약은 취소해 값을 돌려받는다 */
export function commandKeep(world: World, buildingId: number, kind: TrainableKind, delta: number): boolean {
  const b = world.buildings.find((x) => x.id === buildingId);
  if (world.outcome !== 'playing' || !b || b.owner !== 'player' || !b.complete || !canTrain(b, kind)) return false;
  if (delta > 0 && missingUnitRequirement(world, kind) !== null) return false;
  // 사령부 일꾼 수는 미네랄 수로 정해진다 (workerTarget)
  if (b.kind === 'commandCenter' && kind === 'worker') return false;
  const before = b.keep[kind] ?? 0;
  const after = Math.max(0, Math.min(AUTO.keepMax, before + delta));
  if (after === before) return false;
  b.keep = { ...b.keep, [kind]: after };
  for (let i = b.trainQueue.length - 1; i >= 0 && keptCount(world, b, kind) > after; i--) {
    if (b.trainQueue[i] === kind) commandCancelTrain(world, b.id, i);
  }
  return true;
}

/** "따라와": 지휘관 둘레의 병사가 따라나선다. 하나라도 따라나서면 true */
export function commandFollow(world: World): boolean {
  const commander = world.units.find((u) => u.id === world.commanderId);
  if (world.outcome !== 'playing' || !commander || commander.hp <= 0) return false;
  const near = world.units.filter(
    (u) => isFighter(world, u) && !u.following && Math.hypot(u.x - commander.x, u.y - commander.y) <= AUTO.followRadius,
  );
  for (const u of near) u.following = true;
  return near.length > 0;
}

/** "돌아가": 따라가던 병사가 모두 자기 깃발로 돌아간다 */
export function commandRecall(world: World): boolean {
  if (world.outcome !== 'playing') return false;
  const followers = world.units.filter((u) => u.following);
  for (const u of followers) {
    u.following = false;
    goIdle(u);
  }
  return followers.length > 0;
}

/** 따라가는 병사가 있는지 (명령 버튼이 따라와/돌아가 중 무엇을 보일지) */
export function hasFollowers(world: World): boolean {
  return world.units.some((u) => u.following && u.hp > 0);
}

/** 사령부가 유지할 일꾼 수 = 곁의 미네랄 덩어리 수 + 덤 (가스 3 + 짓기·고치기 2) */
export function workerTarget(world: World, base: Building): number {
  const near = world.nodes.filter((n) => n.kind === 'mineral' && n.amount > 0 && rectDistance(base, n.x, n.y) <= AUTO.mineralRadius);
  return near.length + AUTO.workerExtra;
}

/** 모자란 유닛을 건물마다 하나씩 예약한다. 사령부의 일꾼 수는 늘 workerTarget 으로 맞춘다 */
function autoTrain(world: World): void {
  for (const b of world.buildings) {
    if (b.owner !== 'player' || !b.complete) continue;
    if (b.kind === 'commandCenter') {
      const target = workerTarget(world, b);
      if (b.keep.worker !== target) b.keep = { ...b.keep, worker: target };
    }
    if (b.trainQueue.length > 0) continue;
    for (const [kind, n] of Object.entries(b.keep) as [TrainableKind, number][]) {
      if (n > 0 && keptCount(world, b, kind) < n && commandTrain(world, b.id, kind)) break;
    }
  }
}

/** 자동 판의 한 틱 (0.5초마다 생각한다) */
export function stepAutoControl(world: World): void {
  if (!world.autoControl || world.tick % AUTO.thinkTicks !== 0) return;
  autoTrain(world);
  stepAutoWorkers(world);
  stepAutoSoldiers(world);
}
