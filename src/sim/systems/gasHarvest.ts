import { GAS } from '../../data/resources.ts';
import { droughtGasScale } from '../drought.ts';
import { goIdle, unitTile, type Building, type Unit } from '../entities.ts';
import { walkableFrom } from '../navigation.ts';
import { findPathNextToRect, rectDistance } from '../path.ts';
import type { World } from '../world.ts';
import { deposit, nearestDepot } from './harvest.ts';

/**
 * 가스 채집 (기획.md 4-1): 일꾼이 내 정제소 곁에서 떠서(GAS.workSeconds) GAS.perTrip 을 들고 사령부로 나른다.
 * 정제소 하나는 한 번에 한 명만 뜬다. 다른 일꾼은 곁에서 기다린다 (그래서 3기쯤이면 꽉 참).
 */

/** 다른 일꾼이 지금 이 정제소에서 뜨는 중인지 */
function busyByOther(world: World, me: Unit, refinery: Building): boolean {
  return world.units.some(
    (u) =>
      u.id !== me.id &&
      u.hp > 0 &&
      u.order.type === 'gatherGas' &&
      u.order.buildingId === refinery.id &&
      u.workSeconds > 0 &&
      u.carry === 0,
  );
}

/** 들고 있는 것을 가까운 사령부에 내려놓는다 (곁이 아니면 그리로 걸어감) */
function carryHome(world: World, unit: Unit): void {
  const here = unitTile(unit);
  const depot = nearestDepot(world, unit, here);
  if (!depot) {
    goIdle(unit); // 사령부가 없으면 든 채로 쉰다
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

export function stepGasHarvest(world: World, unit: Unit, refineryId: number, dt: number): void {
  if (unit.path.length > 0) return; // 가는 중
  const refinery = world.buildings.find((b) => b.id === refineryId);
  // 들고 있으면(가스든, 전에 캐던 미네랄이든) 먼저 내려놓는다. 정제소가 부서졌어도 든 가스는 나른다
  if (unit.carry > 0) {
    carryHome(world, unit);
    if (!refinery && unit.carry === 0) goIdle(unit);
    return;
  }
  if (!refinery || !refinery.complete || refinery.owner !== unit.owner) {
    goIdle(unit);
    return;
  }
  const here = unitTile(unit);
  if (rectDistance(refinery, here.x, here.y) !== 1) {
    const path = findPathNextToRect(walkableFrom(world, here), here, refinery);
    if (path && path.length > 0) unit.path = path;
    else goIdle(unit);
    return;
  }
  if (unit.workSeconds === 0 && busyByOther(world, unit, refinery)) return; // 곁에서 기다림
  unit.workSeconds += dt;
  if (unit.workSeconds + 1e-9 < GAS.workSeconds) return;
  unit.workSeconds = 0;
  unit.carry = GAS.perTrip * droughtGasScale(world); // 가뭄이면 절반 (drought.ts)
  unit.carryKind = 'gas';
}
