import { AUTO } from '../../data/autoControl.ts';
import { BUILDINGS } from '../../data/buildings.ts';
import { commandGather, commandGatherGas, commandRepair, orderBuild } from '../commands.ts';
import { isMonster, type Building, type Unit } from '../entities.ts';
import { rectDistance } from '../path.ts';
import type { World } from '../world.ts';

/**
 * 자동 일꾼 (지휘관만 조작하는 판, autoControl.ts).
 * 할 일 차례: 짓는 자리 돕기 → 정제소 채우기 → 다친 건물 고치기 (둘레에 괴물이 없을 때) → 남는 일꾼은 미네랄.
 * 쉬는 일꾼을 먼저 쓰고, 모자라면 미네랄 캐던 일꾼을 데려온다 (들고 있던 것은 그대로)
 */

function centerOf(b: Building): { x: number; y: number } {
  return { x: b.x + (b.width - 1) / 2, y: b.y + (b.height - 1) / 2 };
}

function distTo(u: Unit, b: Building): number {
  const c = centerOf(b);
  return Math.hypot(u.x - c.x, u.y - c.y);
}

/** 일을 맡길 수 있는 일꾼: 쉬는 것 먼저, 그다음 미네랄 캐는 것. 곁에 있는 것부터 */
function pickWorker(free: Unit[], near: Building): Unit | undefined {
  const order = (u: Unit): number => (u.order.type === 'idle' ? 0 : 1000) + distTo(u, near);
  const best = [...free].sort((a, b) => order(a) - order(b))[0];
  if (best) free.splice(free.indexOf(best), 1);
  return best;
}

function count(workers: readonly Unit[], test: (u: Unit) => boolean): number {
  return workers.filter(test).length;
}

/** 지휘관이 놓고 떠난 자리를 짓는다 (혼자 지어지는 첫 사령부는 빼고) */
function staffSites(world: World, workers: readonly Unit[], free: Unit[]): void {
  for (const b of world.buildings) {
    if (b.owner !== 'player' || b.complete || b.selfBuild) continue;
    const have = count(workers, (u) => u.order.type === 'build' && u.order.buildingId === b.id);
    for (let i = have; i < AUTO.buildersPerSite; i++) {
      const w = pickWorker(free, b);
      if (!w) return;
      orderBuild(world, [w.id], b);
    }
  }
}

function staffRefineries(world: World, workers: readonly Unit[], free: Unit[]): void {
  for (const b of world.buildings) {
    if (b.owner !== 'player' || !b.complete || !BUILDINGS[b.kind].onGeyser) continue;
    const have = count(workers, (u) => u.order.type === 'gatherGas' && u.order.buildingId === b.id);
    for (let i = have; i < AUTO.gasWorkersPerRefinery; i++) {
      const w = pickWorker(free, b);
      if (!w) return;
      commandGatherGas(world, [w.id], b.id);
    }
  }
}

function isSafe(world: World, b: Building): boolean {
  return !world.creatures.some((c) => isMonster(c) && c.hp > 0 && !c.retreating && rectDistance(b, Math.round(c.x), Math.round(c.y)) <= AUTO.repairSafeRadius);
}

function repairBuildings(world: World, workers: readonly Unit[], free: Unit[]): void {
  let repairing = count(workers, (u) => u.order.type === 'repair');
  const hurt = world.buildings.filter((b) => b.owner === 'player' && b.complete && b.hp < b.maxHp && isSafe(world, b));
  for (const b of hurt) {
    if (repairing >= AUTO.repairers || world.stock.mineral < 1) return;
    if (workers.some((u) => u.order.type === 'repair' && u.order.buildingId === b.id)) continue;
    const w = pickWorker(free, b);
    if (!w) return;
    if (commandRepair(world, [w.id], b.id)) repairing += 1;
  }
}

/** 쉬는 일꾼은 가장 가까운 사령부 곁의 미네랄 중 캐는 일꾼이 적은 덩어리로 */
function mineMinerals(world: World, workers: readonly Unit[]): void {
  const bases = world.buildings.filter((b) => b.owner === 'player' && b.kind === 'commandCenter' && b.complete);
  if (bases.length === 0) return;
  const minerals = world.nodes.filter((n) => n.kind === 'mineral');
  for (const w of workers) {
    if (w.order.type !== 'idle') continue;
    const base = [...bases].sort((a, b) => distTo(w, a) - distTo(w, b))[0]!;
    const c = centerOf(base);
    const crowd = (id: number): number => count(workers, (u) => u.order.type === 'gather' && u.order.nodeId === id);
    const node = [...minerals].sort((a, b) => crowd(a.id) - crowd(b.id) || Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
    if (node) commandGather(world, [w.id], node.id);
  }
}

export function stepAutoWorkers(world: World): void {
  const workers = world.units.filter((u) => u.owner === 'player' && u.kind === 'worker' && u.hp > 0);
  const free = workers.filter((u) => u.order.type === 'idle' || u.order.type === 'gather');
  staffSites(world, workers, free);
  staffRefineries(world, workers, free);
  repairBuildings(world, workers, free);
  mineMinerals(world, workers);
}
