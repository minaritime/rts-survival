import type { BuildingKind } from './buildings.ts';

/**
 * 생산 유닛 수치 (기획.md 5장). 지휘관은 commander.ts.
 * 미네랄은 누가 캐든 한 번에 8 (2026-11-24 사용자 확정).
 * 일꾼은 지휘관(6초에 8, 반납 없음)보다 조금 느리다: 캐는 데 5.5초 + 사령부까지 오가는 시간.
 */
export type TrainableKind = 'worker' | 'rifleman' | 'assault' | 'medic' | 'flamer' | 'scout' | 'tank';
export type UnitKind = 'commander' | TrainableKind;

export interface UnitSpec {
  readonly name: string;
  readonly mineral: number;
  /** 가스 값 (2맵부터) */
  readonly gas?: number;
  /** 뽑는 데 걸리는 시간 (초) */
  readonly trainSeconds: number;
  readonly supply: number;
  readonly maxHp: number;
  /** 칸/초 */
  readonly speed: number;
  /** 이 건물들을 (그 편이) 다 지어 두어야 뽑을 수 있다 (테크 유닛) */
  readonly requires?: readonly BuildingKind[];
}

export const UNITS: Readonly<Record<TrainableKind, UnitSpec>> = {
  worker: { name: '일꾼', mineral: 50, trainSeconds: 12, supply: 1, maxHp: 40, speed: 3 },
  rifleman: { name: '소총병', mineral: 50, trainSeconds: 18, supply: 1, maxHp: 45, speed: 2.8 },
  /** 근접 탱커 (기획.md 5-1: 체력 100 중장). 장갑 종류는 시제품에서 빠져 체력만 높다 */
  assault: { name: '돌격병', mineral: 75, trainSeconds: 20, supply: 1, maxHp: 100, speed: 2.8, requires: ['infantryLab'] },
  /** 2단계 보병 (기획.md 5-1, 2026-11-29): 생물 유닛을 초당 4 치료, 공격 없음 */
  medic: { name: '치료병', mineral: 50, gas: 25, trainSeconds: 24, supply: 1, maxHp: 60, speed: 2.8, requires: ['infantryLab'] },
  /** 2단계 보병: 대경장 범위 공격, 떼거리 처리 */
  flamer: { name: '화염병', mineral: 75, gas: 25, trainSeconds: 24, supply: 1, maxHp: 70, speed: 2.8, requires: ['infantryLab'] },
  /** 차량 (기획.md 5-1, 2026-12-21). 속도는 기획서에 "매우 빠름" 뿐이라 임시: 떼거리(3.6)보다 빠르게 */
  scout: { name: '정찰 차량', mineral: 75, trainSeconds: 20, supply: 2, maxHp: 80, speed: 4.8 },
  tank: { name: '포격 전차', mineral: 150, gas: 100, trainSeconds: 40, supply: 3, maxHp: 150, speed: 2.4, requires: ['vehicleLab'] },
};

/** 포격 전차 고정 모드로 바꾸거나 푸는 시간 (초). 그동안 움직이지도 쏘지도 못한다 */
export const SIEGE_SHIFT_SECONDS = 3;

/** 치료병 (기획.md 5-1: 치료 초당 4, 사거리 4). acquire = 다친 아군을 알아채는 거리 (임시) */
export const HEAL = { perSecond: 4, range: 4, acquire: 7 } as const;

/** 보병 = 병영에서 뽑는 유닛 (적 머리가 병력으로 세고, 보병 업그레이드를 받음) */
export const SOLDIER_KINDS: readonly TrainableKind[] = ['rifleman', 'assault', 'medic', 'flamer'];

export function isSoldier(kind: UnitKind): boolean {
  return (SOLDIER_KINDS as readonly UnitKind[]).includes(kind);
}

/** 차량 = 공장에서 뽑는 유닛 (차량 업그레이드를 받고, 치료 대신 수리) */
export function isVehicle(kind: UnitKind): boolean {
  return kind === 'scout' || kind === 'tank';
}

/** 생물 유닛 (치료병이 고칠 수 있음). 차량·비행이 생기면 그것들은 빠진다 */
export function isBiological(kind: UnitKind): boolean {
  return kind === 'commander' || kind === 'worker' || isSoldier(kind);
}

/** 일꾼 채집 */
export const WORKER = {
  mineralPerTrip: 8,
  mineSeconds: 5.5,
} as const;

/** 건물 한 곳의 생산 줄 최대 길이 (스타처럼 5) */
export const PRODUCTION_QUEUE_MAX = 5;
