import type { BuildingKind } from './buildings.ts';
import type { UnitKind } from './units.ts';

/**
 * 시야 (칸, 둥글게). 기획.md 6장에 값이 있는 것은 모닥불 5칸뿐이라 나머지는 스타 감각으로 정한 임시 값 (2026-12-07).
 * 사용자가 표를 보고 바꿀 수 있게 한곳에 모아 둔다.
 */
export const UNIT_SIGHT: Readonly<Record<UnitKind, number>> = {
  commander: 9,
  worker: 7,
  rifleman: 8,
  assault: 7,
  medic: 8,
  flamer: 7,
  scout: 11,
  tank: 8,
};

export const BUILDING_SIGHT: Readonly<Record<BuildingKind, number>> = {
  campfire: 5,
  barricade: 3,
  scrapTurret: 8,
  commandCenter: 10,
  supplyDepot: 6,
  barracks: 7,
  turret: 9,
  infantryLab: 6,
  refinery: 6,
  farm: 6,
  storage: 6,
  factory: 7,
  vehicleLab: 6,
  reinforcedWall: 3,
  bunker: 8,
};

/** 짓는 중인 건물은 이만큼만 본다 */
export const UNFINISHED_SIGHT = 3;

/** 시야를 다시 셈하는 간격 (초). 매 틱 할 만큼 빨리 바뀌지 않는다 */
export const VISION_REFRESH_SECONDS = 0.25;
