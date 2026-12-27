import { HERD, HUNT } from '../../data/invader.ts';
import { createNode, goIdle, isTouching, unitTile, type Creature, type ResourceNode, type Unit } from '../entities.ts';
import { tileIndex, type Point } from '../grid.ts';
import { routeFor, walkableFrom } from '../navigation.ts';
import { findPathNextToRect, rectDistance } from '../path.ts';
import { issue } from '../orderQueue.ts';
import { findUnit, isWalkable, removeNode, type World } from '../world.ts';
import { engage } from './combat.ts';
import { deposit, nearestDepot, pathToFreeSide } from './harvest.ts';
import { freeTilesAround } from '../startBase.ts';

/**
 * 사냥 (침략 모드 사냥꾼, 2026-12-27): 원래 모드의 일꾼 미네랄 캐기와 같은 되풀이.
 * 맡은 무리의 들짐승을 쫓아가 잡으면 그 자리에 고기가 남는다 → 곁에서 뜯어(HUNT.chewSeconds) 한 번에 HUNT.perTrip 씩 둥지로 나른다
 * → 고기가 다 떨어지면 같은 무리의 다음 들짐승. 무리가 비면 무리 자리 곁에서 새끼를 기다린다
 */

/** 사냥 명령 (사냥꾼만) */
export function commandHunt(world: World, unitIds: readonly number[], herd: number, queue = false): boolean {
  if (!world.invader?.plan.herds[herd]) return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || unit.kind !== 'hunter') continue;
    if (issue(unit, { type: 'hunt', herd }, queue)) any = true;
  }
  return any;
}

/** 들짐승이 쓰러진 자리에 고기를 남긴다 (그 칸이 막혔거나 유닛이 서 있으면 곁의 빈 칸) */
export function leaveCarcass(world: World, c: Creature): void {
  const here = { x: Math.round(c.x), y: Math.round(c.y) };
  const standing = world.units.some((u) => Math.round(u.x) === here.x && Math.round(u.y) === here.y);
  const at = isWalkable(world, here.x, here.y) && !standing ? here : freeTilesAround(world, { ...here, width: 1, height: 1 }, 1)[0];
  if (!at) return;
  world.nodes.push(createNode(world.nextId++, 'carcass', at));
  world.occupied.add(tileIndex(world.map.grid, at.x, at.y));
}

export function stepHunt(world: World, unit: Unit, herd: number, dt: number): void {
  const home = world.invader?.plan.herds[herd];
  if (!home) {
    goIdle(unit);
    return;
  }
  if (unit.carry > 0) {
    deliver(world, unit);
    return;
  }
  const carcass = nearestCarcass(world, unit, home);
  if (carcass) {
    chew(world, unit, carcass, dt);
    return;
  }
  const prey = nearestGrazer(world, unit, herd);
  if (prey && engage(world, unit, prey)) return;
  // 무리가 비었다 (또는 갈 길이 없다): 무리 자리 곁에서 기다린다
  if (unit.path.length === 0 && Math.hypot(unit.x - home.x, unit.y - home.y) > HERD.roam + 1) unit.path = routeFor(world, unit, home) ?? [];
}

/** 들고 있는 고기를 가장 가까운 둥지에 내려놓는다 */
function deliver(world: World, unit: Unit): void {
  if (unit.path.length > 0) return;
  const here = unitTile(unit);
  const depot = nearestDepot(world, unit, here);
  if (!depot) {
    goIdle(unit);
    return;
  }
  if (rectDistance(depot, here.x, here.y) === 1) {
    deposit(world, unit);
    return;
  }
  const path = findPathNextToRect(walkableFrom(world, here), here, depot);
  if (path && path.length > 0) unit.path = path;
  else goIdle(unit);
}

/** 고기 곁에서 뜯는다. 다 뜯으면 들고 둥지로 (다 떨어진 고기는 치움) */
function chew(world: World, unit: Unit, node: ResourceNode, dt: number): void {
  if (unit.path.length > 0) return;
  if (!isTouching(unitTile(unit), node)) {
    const path = pathToFreeSide(world, unit, node);
    if (path === null || path.length === 0) goIdle(unit);
    else unit.path = path;
    return;
  }
  unit.workSeconds += dt;
  if (unit.workSeconds + 1e-9 < HUNT.chewSeconds) return;
  unit.workSeconds = 0;
  const take = Math.min(HUNT.perTrip, node.amount);
  node.amount -= take;
  unit.carry = take;
  unit.carryKind = 'mineral';
  if (node.amount <= 0) removeNode(world, node);
}

/** 이 무리 둘레(또는 사냥꾼 곁)의 남은 고기 중 가장 가까운 것 */
function nearestCarcass(world: World, unit: Unit, home: Point): ResourceNode | undefined {
  const near = (n: ResourceNode): boolean =>
    Math.hypot(n.x - home.x, n.y - home.y) <= HERD.roam + 3 || Math.hypot(n.x - unit.x, n.y - unit.y) <= 3;
  return world.nodes
    .filter((n) => n.kind === 'carcass' && n.amount > 0 && near(n))
    .sort((a, b) => Math.hypot(a.x - unit.x, a.y - unit.y) - Math.hypot(b.x - unit.x, b.y - unit.y))[0];
}

/** 이 무리의 살아 있는 들짐승 중 가장 가까운 것 */
function nearestGrazer(world: World, unit: Unit, herd: number): Creature | undefined {
  let best: Creature | undefined;
  let bestD = Infinity;
  for (const c of world.creatures) {
    if (c.herd !== herd || c.hp <= 0) continue;
    const d = Math.hypot(c.x - unit.x, c.y - unit.y);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}
