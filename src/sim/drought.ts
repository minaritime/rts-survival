import { DROUGHT } from '../data/environment.ts';
import { isActiveAt, nextChange, startWarning } from './periodic.ts';
import type { World } from './world.ts';

/**
 * 가뭄 (기획.md 9장, 7맵 사막, 수치 data/environment.ts DROUGHT): 8분마다 3분 동안 가스가 마른다.
 * 분출구에서 한 번에 뜨는 가스가 절반 (gasHarvest). 적에게도 똑같다.
 */
export interface DroughtState {
  /** 지금 가뭄인지 */
  active: boolean;
}

export function isDroughtAt(seconds: number): boolean {
  return isActiveAt(DROUGHT, seconds);
}

/** 다음에 가뭄이 들거나 끝나는 시각 */
export function nextDroughtChange(seconds: number): { at: number; starts: boolean } {
  return nextChange(DROUGHT, seconds);
}

/** 30초 안에 가뭄이 들면 남은 초, 아니면 null (화면 경고) */
export function droughtWarning(world: World, seconds: number): number | null {
  if (!world.drought || world.drought.active) return null;
  return startWarning(DROUGHT, DROUGHT.warnSeconds, seconds);
}

/** 가뭄을 켠다 (그 스테이지에 이 위협이 있을 때 화면 쪽이 부른다) */
export function enableDrought(world: World): void {
  world.drought = { active: false };
}

export function isDry(world: World): boolean {
  return world.drought?.active === true;
}

/** 분출구에서 한 번에 뜨는 가스 배율 */
export function droughtGasScale(world: World): number {
  return isDry(world) ? DROUGHT.gasScale : 1;
}

export function stepDrought(world: World, seconds: number): void {
  if (world.drought) world.drought.active = isDroughtAt(seconds);
}
