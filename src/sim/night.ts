import { NIGHT } from '../data/environment.ts';
import type { World } from './world.ts';

/**
 * 밤 (기획.md 9장): 판 시작은 낮. 5분 낮 → 3분 밤 → 5분 낮 … 되풀이.
 * 밤에는 내 시야가 절반(vision.sightScale), 괴물 공격 +25%(combat.strike).
 */
export interface NightState {
  /** 지금 밤인지 */
  active: boolean;
}

const CYCLE = NIGHT.daySeconds + NIGHT.nightSeconds;

/** 이 시각이 밤인지 */
export function isNightAt(seconds: number): boolean {
  return seconds % CYCLE >= NIGHT.daySeconds;
}

/** 다음에 낮·밤이 바뀌는 시각과, 바뀐 뒤가 밤인지 */
export function nextNightChange(seconds: number): { at: number; toNight: boolean } {
  const into = seconds % CYCLE;
  const start = seconds - into;
  return into < NIGHT.daySeconds
    ? { at: start + NIGHT.daySeconds, toNight: true }
    : { at: start + CYCLE, toNight: false };
}

/** 밤이 30초 안에 오면 남은 초, 아니면 null (화면 경고) */
export function nightWarning(world: World, seconds: number): number | null {
  if (!world.night || world.night.active) return null;
  const next = nextNightChange(seconds);
  const left = next.at - seconds;
  return next.toNight && left <= NIGHT.warnSeconds ? left : null;
}

export function stepNight(world: World, seconds: number): void {
  if (world.night) world.night.active = isNightAt(seconds);
}

/** 밤을 켠다 (그 스테이지에 밤 위협이 있을 때 화면 쪽이 부른다) */
export function enableNight(world: World): void {
  world.night = { active: false };
}
