import { BUILDINGS, BUNKER_RANGE_BONUS } from '../../data/buildings.ts';
import { attackOf } from '../../data/combat.ts';
import { BUNKER_EXPANSION_SEATS } from '../../data/upgrades.ts';
import { isSoldier } from '../../data/units.ts';
import { goIdle, unitTile, type Building, type Owner, type Unit } from '../entities.ts';
import { issue } from '../orderQueue.ts';
import type { Point } from '../grid.ts';
import { walkableFrom } from '../navigation.ts';
import { findPathNextToRect, rectDistance } from '../path.ts';
import { findUnit, type World } from '../world.ts';
import { fireFrom } from './combat.ts';
import { spawnTile } from './production.ts';

/**
 * 벙커 (기획.md 6장, 2026-12-21): 보병이 타면 맞지 않고 안에서 쏜다 (사거리 +1). 부서지면 살아서 내린다.
 * 탄 유닛은 world.units 에서 빠져 building.garrison 에 들어간다: 고르기·밀어내기·괴물의 목표에서 저절로 빠진다
 */

/** 그 편 벙커 하나의 자리 수: 기본 holds, 벙커 확장(12맵 전용 연구)을 마쳤으면 더 많다 */
export function bunkerHolds(world: World, owner: Owner): number {
  const base = BUILDINGS.bunker.holds ?? 0;
  return world.upgrades[owner].bunkerExpansion > 0 ? base + BUNKER_EXPANSION_SEATS : base;
}

/** 이 건물의 자리 수 (벙커가 아니면 0) */
export function bunkerSeats(world: World, b: Building): number {
  return BUILDINGS[b.kind].holds === undefined ? 0 : bunkerHolds(world, b.owner);
}

/** 지금 더 탈 수 있는 벙커인지 (아니면 undefined) */
function openBunker(world: World, buildingId: number): Building | undefined {
  const b = world.buildings.find((x) => x.id === buildingId);
  return b && b.complete && b.hp > 0 && b.garrison.length < bunkerSeats(world, b) ? b : undefined;
}

/** 벙커에 탈 수 있는 유닛: 쏠 수 있는 보병 (치료병은 안에서 할 일이 없어 자리만 차지한다) */
export function canBoard(unit: Unit): boolean {
  return isSoldier(unit.kind) && attackOf(unit.kind) !== undefined;
}

/** 태우기: 고른 보병이 벙커로 가서 탄다. 자리가 차면 나머지는 곁에 선다 */
export function commandBoard(world: World, unitIds: readonly number[], buildingId: number, queue = false): boolean {
  const bunker = openBunker(world, buildingId);
  if (world.outcome !== 'playing' || !bunker) return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || unit.owner !== bunker.owner || !canBoard(unit)) continue;
    if (issue(unit, { type: 'board', buildingId }, queue)) any = true;
  }
  return any;
}

/** 내리기: 한 명(index) 또는 모두. 벙커 곁의 빈 칸에 선다 */
export function commandUnload(world: World, buildingId: number, index?: number): boolean {
  const b = world.buildings.find((x) => x.id === buildingId);
  if (world.outcome !== 'playing' || !b || b.owner !== 'player') return false;
  const out = index === undefined ? b.garrison.splice(0) : b.garrison.splice(index, 1);
  for (const unit of out) putOut(world, unit, spawnTile(world, b));
  return out.length > 0;
}

/** 벙커가 부서졌다: 안에 있던 유닛이 그 자리에 선다 (자리를 비운 뒤에 부를 것) */
export function spillGarrison(world: World, b: Building): void {
  b.garrison.splice(0).forEach((unit, i) => putOut(world, unit, { x: b.x + (i % b.width), y: b.y + (Math.floor(i / b.width) % b.height) }));
}

function putOut(world: World, unit: Unit, at: Point): void {
  unit.x = at.x;
  unit.y = at.y;
  unit.prevX = at.x;
  unit.prevY = at.y;
  goIdle(unit);
  world.units.push(unit);
}

/** 타러 가는 유닛의 한 틱: 곁까지 걷는다. 그사이 벙커가 찼거나 사라졌으면 선다 */
export function stepBoard(world: World, unit: Unit, buildingId: number): void {
  const bunker = openBunker(world, buildingId);
  if (!bunker) {
    goIdle(unit);
    return;
  }
  const here = unitTile(unit);
  if (unit.path.length > 0 || rectDistance(bunker, here.x, here.y) === 1) return;
  const path = findPathNextToRect(walkableFrom(world, here), here, bunker);
  if (path === null || path.length === 0) goIdle(unit);
  else unit.path = path;
}

/** 곁에 닿은 유닛을 태운다 (유닛을 다 돌린 뒤 한 번에: 도는 중에 목록이 바뀌지 않게) */
export function boardArrived(world: World): void {
  for (const unit of world.units.filter((u) => u.order.type === 'board' && u.hp > 0)) {
    if (unit.order.type !== 'board') continue;
    const bunker = openBunker(world, unit.order.buildingId);
    const here = unitTile(unit);
    if (!bunker || rectDistance(bunker, here.x, here.y) > 1) continue;
    goIdle(unit);
    unit.orderQueue = []; // 안에 탄 뒤의 예약은 버린다 (내릴 때 엉뚱하게 움직이지 않게)
    bunker.garrison.push(unit);
    world.units.splice(world.units.indexOf(unit), 1);
  }
}

/** 벙커 안 보병들이 각자 쏜다 */
export function stepBunkers(world: World, dt: number): void {
  for (const b of world.buildings) {
    if (b.garrison.length === 0 || b.hp <= 0) continue;
    for (const unit of b.garrison) {
      unit.cooldown = Math.max(0, unit.cooldown - dt);
      const spec = attackOf(unit.kind);
      if (!spec || unit.cooldown > 0) continue;
      // 쏘는 이는 보병(업그레이드·불길)이지만 맞은 쪽이 찾아갈 곳은 벙커다
      const shooter = { ...unit, id: b.id };
      if (fireFrom(world, b, shooter, { ...spec, range: spec.range + BUNKER_RANGE_BONUS })) unit.cooldown = spec.cooldown;
    }
  }
}
