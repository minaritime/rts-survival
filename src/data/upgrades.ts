import type { BuildingKind } from './buildings.ts';

/**
 * 한 판 안 업그레이드 (기획.md 5-1, 2026-11-29 사용자 확정: 기획서대로 미네랄+가스).
 * 보병·차량이 따로, 공격 +1/+2/+3, 방어 +1/+2/+3. 단계마다 미네랄·가스 100/175/250, 60/90/120초.
 * 방어 n 단계 = 한 대 맞을 때 피해 n 감소 (최소 MIN_DAMAGE)
 */
export type UpgradeKind = 'infantryAttack' | 'infantryArmor' | 'vehicleAttack' | 'vehicleArmor' | 'crystalRefining' | 'meteorDetection' | 'bunkerExpansion';

export interface UpgradeLevel {
  readonly mineral: number;
  readonly gas: number;
  readonly seconds: number;
}

export interface UpgradeSpec {
  readonly name: string;
  /** 연구하는 건물 */
  readonly building: BuildingKind;
  /** 1단계부터 차례로 */
  readonly levels: readonly UpgradeLevel[];
  /** 스테이지 전용 연구 (기획.md 6장 갈림 전용): 그 판(GameScene ModeSpec.research)에서만 열린다 */
  readonly stageOnly?: boolean;
}

const LEVELS: readonly UpgradeLevel[] = [
  { mineral: 100, gas: 100, seconds: 60 },
  { mineral: 175, gas: 175, seconds: 90 },
  { mineral: 250, gas: 250, seconds: 120 },
];

export const UPGRADES: Readonly<Record<UpgradeKind, UpgradeSpec>> = {
  infantryAttack: { name: '보병 공격', building: 'infantryLab', levels: LEVELS },
  infantryArmor: { name: '보병 방어', building: 'infantryLab', levels: LEVELS },
  vehicleAttack: { name: '차량 공격', building: 'vehicleLab', levels: LEVELS },
  vehicleArmor: { name: '차량 방어', building: 'vehicleLab', levels: LEVELS },
  /** 10맵 늪 전용 (기획.md 6장): 결정 채굴기 생산 +50%. 값·시간은 기획서에 없어 임시 (12/26) */
  crystalRefining: { name: '결정 정제', building: 'advancedLab', levels: [{ mineral: 150, gas: 150, seconds: 80 }], stageOnly: true },
  // 11맵 화산 전용 (기획.md 6장). 정찰탑에서, 값은 임시
  meteorDetection: { name: '운석 감지', building: 'scoutTower', levels: [{ mineral: 100, gas: 100, seconds: 60 }], stageOnly: true },
  // 12맵 폐광 전용 (기획.md 6장): 벙커 탑승 4 → 6. 보병 연구소에서 (12/27 사용자 선택), 값은 임시
  bunkerExpansion: { name: '벙커 확장', building: 'infantryLab', levels: [{ mineral: 100, gas: 100, seconds: 60 }], stageOnly: true },
};

/** 벙커 확장을 마치면 벙커마다 더 탈 수 있는 수 */
export const BUNKER_EXPANSION_SEATS = 2;

/** 결정 정제를 마치면 채굴기 생산 배율 */
export const CRYSTAL_REFINING_BONUS = 1.5;

export const UPGRADE_KINDS = Object.keys(UPGRADES) as UpgradeKind[];

/** 방어 업그레이드로 깎여도 한 대에 이만큼은 들어간다 (스타처럼) */
export const MIN_DAMAGE = 0.5;
