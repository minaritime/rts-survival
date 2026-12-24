import { COLD } from '../data/environment.ts';
import { isBiological } from '../data/units.ts';
import type { Building, Unit } from './entities.ts';
import { isActiveAt, nextChange, startWarning } from './periodic.ts';
import type { World } from './world.ts';

/**
 * 혹한 (기획.md 9장, 5맵 설원, 수치 data/environment.ts COLD): 6분마다 2분, 따뜻한 곳 밖의 생물 유닛(보병·일꾼)이 초당 1 피해.
 * 따뜻한 곳 = 같은 편의 다 지은 사령부·발전기 둘레 4칸 (12/24 사용자 확정). 벙커에 탄 보병은 world.units 에 없어 늘 안전하다.
 * 차량은 다치지 않는다. 적에게도 똑같다.
 */
export interface ColdState {
  /** 지금 혹한인지 */
  active: boolean;
}

export function isColdAt(seconds: number): boolean {
  return isActiveAt(COLD, seconds);
}

/** 다음에 혹한이 오거나 끝나는 시각 */
export function nextColdChange(seconds: number): { at: number; starts: boolean } {
  return nextChange(COLD, seconds);
}

/** 30초 안에 혹한이 오면 남은 초, 아니면 null (화면 경고) */
export function coldWarning(world: World, seconds: number): number | null {
  if (!world.cold || world.cold.active) return null;
  return startWarning(COLD, COLD.warnSeconds, seconds);
}

/** 혹한을 켠다 (그 스테이지에 이 위협이 있을 때 화면 쪽이 부른다) */
export function enableCold(world: World): void {
  world.cold = { active: false };
}

/** 몸을 녹여 주는 건물 (다 지은 사령부·발전기) */
export function isHeater(b: Building): boolean {
  return b.complete && b.hp > 0 && (COLD.warmBuildings as readonly string[]).includes(b.kind);
}

/** 점에서 건물 사각형까지 거리 (칸) */
function gap(b: Building, x: number, y: number): number {
  const dx = Math.max(b.x - x, 0, x - (b.x + b.width - 1));
  const dy = Math.max(b.y - y, 0, y - (b.y + b.height - 1));
  return Math.hypot(dx, dy);
}

/** 이 유닛이 따뜻한 곳에 있는지 */
export function isWarm(world: World, unit: Unit): boolean {
  return world.buildings.some((b) => b.owner === unit.owner && isHeater(b) && gap(b, unit.x, unit.y) <= COLD.warmRange);
}

/** 혹한 중 따뜻한 곳 밖이라 다치는 생물 유닛인지 (화면이 푸르게 칠할 때도 씀) */
export function isFreezing(world: World, unit: Unit): boolean {
  return world.cold?.active === true && unit.hp > 0 && isBiological(unit.kind) && !isWarm(world, unit);
}

export function stepCold(world: World, seconds: number, dt: number): void {
  if (!world.cold) return;
  world.cold.active = isColdAt(seconds);
  if (!world.cold.active) return;
  for (const unit of world.units) {
    if (isFreezing(world, unit)) unit.hp -= COLD.damagePerSecond * dt;
  }
}
