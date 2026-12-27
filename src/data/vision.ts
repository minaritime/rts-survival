import type { BuildingKind } from './buildings.ts';
import type { UnitKind } from './units.ts';

/**
 * 시야 (칸, 둥글게). 기획서에 값이 없어 스타 감각으로 정한 임시 값 (2026-12-07).
 * 사용자가 표를 보고 바꿀 수 있게 한곳에 모아 둔다.
 */
export const UNIT_SIGHT: Readonly<Record<UnitKind, number>> = {
  worker: 7,
  rifleman: 8,
  assault: 7,
  medic: 8,
  flamer: 7,
  scout: 11,
  tank: 8,
  /** 비행 (12/24 임시) */
  fighter: 10,
  bomber: 9,
  /** 중장 보행기 (12/26 임시) */
  walker: 9,
  titan: 10,
  /** 침략 모드 괴물 (12/27 임시) */
  hunter: 7,
  brood: 7,
  ram: 7,
  spewer: 8,
  glider: 10,
  burster: 6,
};

export const BUILDING_SIGHT: Readonly<Record<BuildingKind, number>> = {
  barricade: 3,
  scrapTurret: 8,
  commandCenter: 10,
  supplyDepot: 6,
  barracks: 7,
  turret: 9,
  infantryLab: 6,
  refinery: 6,
  factory: 7,
  vehicleLab: 6,
  reinforcedWall: 3,
  bunker: 8,
  /** 기획서 감지탑 값 */
  scoutTower: 12,
  generator: 6,
  aaGun: 9,
  airfield: 7,
  crystalExtractor: 6,
  advancedLab: 6,
  // 침략 모드 (12/27 임시)
  nest: 9,
  den: 6,
  roost: 6,
  sac: 5,
  purifier: 8,
  relay: 7,
};

/** 스스로 빛을 내 밤에도 시야가 줄지 않는 건물 (기획.md 9장: 밤의 대응 = 감지탑) */
export const NIGHT_SIGHTED: readonly BuildingKind[] = ['scoutTower'];

/** 짓는 중인 건물은 이만큼만 본다 */
export const UNFINISHED_SIGHT = 3;

/** 시야를 다시 셈하는 간격 (초). 매 틱 할 만큼 빨리 바뀌지 않는다 */
export const VISION_REFRESH_SECONDS = 0.25;
