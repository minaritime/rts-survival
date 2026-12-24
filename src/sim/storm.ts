import { STORM } from '../data/environment.ts';
import { isAirUnit } from '../data/units.ts';
import { isActiveAt, nextChange, startWarning } from './periodic.ts';
import type { World } from './world.ts';

/**
 * 폭풍 (기획.md 9장, 6맵 고원, 수치 data/environment.ts STORM): 7분마다 90초.
 * - 이동 -30% (유닛·괴물 모두, speedScale)
 * - 시야 절반 (내 시야 vision.sightScale, 적 머리가 보는 거리도)
 * - 비행 불가: 비행 유닛은 그 자리에 내려앉는다(unit.landed). 못 움직이고 못 쏘며, 나는 것이 아니라서 땅 공격에 맞는다.
 *   명령과 길은 그대로 두었다가 폭풍이 끝나면 이어 간다
 * 적에게도 똑같다.
 */
export interface StormState {
  /** 지금 폭풍인지 */
  active: boolean;
}

export function isStormAt(seconds: number): boolean {
  return isActiveAt(STORM, seconds);
}

/** 다음에 폭풍이 오거나 그치는 시각 */
export function nextStormChange(seconds: number): { at: number; starts: boolean } {
  return nextChange(STORM, seconds);
}

/** 30초 안에 폭풍이 오면 남은 초, 아니면 null (화면 경고) */
export function stormWarning(world: World, seconds: number): number | null {
  if (!world.storm || world.storm.active) return null;
  return startWarning(STORM, STORM.warnSeconds, seconds);
}

/** 폭풍을 켠다 (그 스테이지에 이 위협이 있을 때 화면 쪽이 부른다) */
export function enableStorm(world: World): void {
  world.storm = { active: false };
}

export function isStorming(world: World): boolean {
  return world.storm?.active === true;
}

/** 폭풍 중 움직이는 빠르기 배율 */
export function stormSpeed(world: World): number {
  return isStorming(world) ? STORM.speedScale : 1;
}

export function stepStorm(world: World, seconds: number): void {
  if (!world.storm) return;
  world.storm.active = isStormAt(seconds);
  // 비행 유닛은 폭풍 동안 내려앉는다 (새로 뽑힌 것도)
  for (const u of world.units) if (isAirUnit(u.kind)) u.landed = world.storm.active;
}
