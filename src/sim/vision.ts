import { NIGHT } from '../data/environment.ts';
import { BUILDING_SIGHT, UNFINISHED_SIGHT, UNIT_SIGHT, VISION_REFRESH_SECONDS } from '../data/vision.ts';
import type { Building, Unit } from './entities.ts';
import type { World } from './world.ts';

/**
 * 시야와 안개 (스타식 세 단계, 2026-12-07 사용자 선택: 밤보다 먼저 시야부터).
 * - 안 가 본 칸: 검게 (explored 0)
 * - 가 봤지만 지금 안 보이는 칸: 어둡게. 지형·자원·본 적 있는 적 건물은 보이고, 괴물·적 유닛은 안 보인다
 * - 보이는 칸 (visible 1): 내 유닛·건물의 시야 안
 * 내 편만 센다. 적 머리는 따로 자기 시야 규칙(enemyArmy)을 쓰고, 괴물은 시야 없이 내 것을 찾는다.
 * 규칙(전투·채집)은 시야와 상관없이 그대로이고, 화면이 보여 주는 것과 누를 수 있는 것만 바뀐다.
 */
export interface Vision {
  readonly width: number;
  readonly height: number;
  /** 칸마다 1 이면 지금 보임 */
  readonly visible: Uint8Array;
  /** 칸마다 1 이면 한 번이라도 봤음 */
  readonly explored: Uint8Array;
  /** 다시 셀 때마다 1씩 (화면이 바뀐 때만 다시 그리게) */
  version: number;
  /** 다음에 다시 셀 시각 (초) */
  nextAt: number;
}

export function createVision(width: number, height: number): Vision {
  return {
    width,
    height,
    visible: new Uint8Array(width * height),
    explored: new Uint8Array(width * height),
    version: 0,
    nextAt: 0,
  };
}

/** 안개를 켠다 (튜토리얼은 끔: 화면 쪽이 판마다 정한다) */
export function enableVision(world: World): void {
  world.vision = createVision(world.map.grid.width, world.map.grid.height);
  refreshVision(world);
}

/** 이 유닛·건물이 지금 보는 반경 (밤 등 환경이 줄이는 것은 sightScale 이 정한다) */
function unitSight(world: World, unit: Unit): number {
  return UNIT_SIGHT[unit.kind] * sightScale(world, false);
}

function buildingSight(world: World, b: Building): number {
  if (!b.complete) return UNFINISHED_SIGHT * sightScale(world, false);
  // 모닥불은 불빛이라 밤에도 줄지 않는다 (기획.md 9장: 밤 대응 = 모닥불)
  return BUILDING_SIGHT[b.kind] * sightScale(world, b.kind === 'campfire');
}

/** 환경 위협이 시야를 줄이는 배율. glows = 스스로 빛나는 것(모닥불)은 안 줄어듦 */
export function sightScale(world: World, glows: boolean): number {
  if (glows) return 1;
  return world.night?.active ? NIGHT.sightScale : 1;
}

/** (cx, cy) 를 가운데로 반지름 r 안의 칸을 보이게 */
function reveal(v: Vision, cx: number, cy: number, r: number): void {
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(v.width - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(v.height - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > r2) continue;
      const i = y * v.width + x;
      v.visible[i] = 1;
      v.explored[i] = 1;
    }
  }
}

/** 지금 보이는 칸을 처음부터 다시 센다 */
export function refreshVision(world: World): void {
  const v = world.vision;
  if (!v) return;
  v.visible.fill(0);
  for (const u of world.units) {
    if (u.owner === 'player' && u.hp > 0) reveal(v, u.x, u.y, unitSight(world, u));
  }
  for (const b of world.buildings) {
    if (b.owner !== 'player' || b.hp <= 0) continue;
    reveal(v, b.x + (b.width - 1) / 2, b.y + (b.height - 1) / 2, buildingSight(world, b) + Math.max(b.width, b.height) / 2 - 0.5);
  }
  v.version += 1;
}

export function stepVision(world: World, now: number): void {
  const v = world.vision;
  if (!v || now < v.nextAt) return;
  v.nextAt = now + VISION_REFRESH_SECONDS;
  refreshVision(world);
}

function tileIndexOf(v: Vision, x: number, y: number): number {
  const tx = Math.round(x);
  const ty = Math.round(y);
  if (tx < 0 || ty < 0 || tx >= v.width || ty >= v.height) return -1;
  return ty * v.width + tx;
}

/** 이 자리가 지금 보이는지 (안개가 꺼져 있으면 늘 보임) */
export function isVisibleAt(world: World, x: number, y: number): boolean {
  const v = world.vision;
  if (!v) return true;
  const i = tileIndexOf(v, x, y);
  return i >= 0 && v.visible[i] === 1;
}

/** 이 자리를 한 번이라도 봤는지 */
export function isExploredAt(world: World, x: number, y: number): boolean {
  const v = world.vision;
  if (!v) return true;
  const i = tileIndexOf(v, x, y);
  return i >= 0 && v.explored[i] === 1;
}

/** 건물: 자리 칸 중 하나라도 보이면/본 적 있으면 */
export function isBuildingVisible(world: World, b: Building): boolean {
  return anyTile(b, (x, y) => isVisibleAt(world, x, y));
}

export function isBuildingExplored(world: World, b: Building): boolean {
  return anyTile(b, (x, y) => isExploredAt(world, x, y));
}

function anyTile(b: Building, test: (x: number, y: number) => boolean): boolean {
  for (let y = b.y; y < b.y + b.height; y++) {
    for (let x = b.x; x < b.x + b.width; x++) if (test(x, y)) return true;
  }
  return false;
}
