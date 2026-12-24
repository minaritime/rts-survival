import { SIEGE_SHIFT_SECONDS } from '../../data/units.ts';
import { goIdle, isRooted, type Unit } from '../entities.ts';
import { findUnit, type World } from '../world.ts';
import { stepHold, stepRootedAttack } from './combat.ts';

/**
 * 포격 전차의 고정 모드 (기획.md 5-1, 2026-12-21).
 * 고정하면 움직이지 못하는 대신 멀리(12칸) 범위로 쏜다. 고정하거나 푸는 데 3초, 그동안은 움직이지도 쏘지도 못한다.
 * 사거리가 자기 시야보다 길어서 보이는 상대만 쏜다: 멀리 쏘려면 앞에 눈(정찰 차량·포탑)이 있어야 한다
 */

/** 고른 내 전차들을 고정하거나(on) 푼다. 바꾸는 중이거나 이미 그 모드면 그대로 */
export function commandSiege(world: World, unitIds: readonly number[], on: boolean): boolean {
  if (world.outcome !== 'playing') return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || unit.owner !== 'player' || unit.kind !== 'tank') continue;
    if (unit.shiftSeconds > 0 || unit.sieged === on) continue;
    goIdle(unit);
    unit.orderQueue = [];
    unit.shiftSeconds = SIEGE_SHIFT_SECONDS;
    any = true;
  }
  return any;
}

/** 땅에 박힌 전차의 한 틱. 움직일 수 있는 유닛이면 아무것도 안 하고 false */
export function stepSiege(world: World, unit: Unit, dt: number): boolean {
  if (!isRooted(unit)) return false;
  unit.path = [];
  if (unit.shiftSeconds > 0) {
    unit.shiftSeconds = Math.max(0, unit.shiftSeconds - dt);
    if (unit.shiftSeconds < 1e-9) {
      unit.shiftSeconds = 0;
      unit.sieged = !unit.sieged;
    }
    return true;
  }
  if (unit.order.type === 'attack') stepRootedAttack(world, unit, unit.order.targetId);
  else stepHold(world, unit);
  return true;
}
