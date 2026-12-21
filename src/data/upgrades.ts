import type { BuildingKind } from './buildings.ts';

/**
 * 한 판 안 업그레이드 (기획.md 5-1, 2026-11-29 사용자 확정: 기획서대로 미네랄+가스).
 * 보병·차량이 따로, 공격 +1/+2/+3, 방어 +1/+2/+3. 단계마다 미네랄·가스 100/175/250, 60/90/120초.
 * 방어 n 단계 = 한 대 맞을 때 피해 n 감소 (최소 MIN_DAMAGE)
 */
export type UpgradeKind = 'infantryAttack' | 'infantryArmor' | 'vehicleAttack' | 'vehicleArmor';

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
};

export const UPGRADE_KINDS = Object.keys(UPGRADES) as UpgradeKind[];

/** 방어 업그레이드로 깎여도 한 대에 이만큼은 들어간다 (스타처럼) */
export const MIN_DAMAGE = 0.5;
