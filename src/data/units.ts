import type { BuildingKind } from './buildings.ts';

/**
 * 생산 유닛 수치 (기획.md 5장).
 * 미네랄은 한 번에 8 (2026-11-24 사용자 확정): 캐는 데 5.5초 + 사령부까지 오가는 시간.
 */
export type TrainableKind = 'worker' | 'rifleman' | 'assault' | 'medic' | 'flamer' | 'scout' | 'tank' | 'fighter' | 'bomber' | 'walker' | 'titan' | MonsterUnitKind;
/** 침략 모드에서 내가 부리는 괴물 (2026-12-27 사용자 결정: 괴물을 하나하나 골라 부림). 값(mineral 칸)은 식량 */
export type MonsterUnitKind = 'hunter' | 'brood' | 'ram' | 'spewer' | 'glider' | 'burster';
export type UnitKind = TrainableKind;

export interface UnitSpec {
  readonly name: string;
  readonly mineral: number;
  /** 가스 값 (2맵부터) */
  readonly gas?: number;
  /** 결정 값 (9맵부터, 중장 보행기) */
  readonly crystal?: number;
  /** 뽑는 데 걸리는 시간 (초) */
  readonly trainSeconds: number;
  readonly supply: number;
  readonly maxHp: number;
  /** 칸/초 */
  readonly speed: number;
  /** 이 건물들을 (그 편이) 다 지어 두어야 뽑을 수 있다 (테크 유닛) */
  readonly requires?: readonly BuildingKind[];
  /** 비행 유닛: 길을 찾지 않고 곧장 날며, 대공 공격에만 맞는다 (폭풍 중에는 내려앉음, sim/storm.ts) */
  readonly flying?: boolean;
  /** 한 번에 한 기만 (살아 있거나 생산 줄에 있으면 더 못 뽑음, 최종 유닛) */
  readonly unique?: boolean;
  /** 한 번 치면 둘레를 터뜨리고 죽는다 (침략 모드 자폭형) */
  readonly explodes?: boolean;
  /** 한 번 뽑으면 이만큼 나온다 (없으면 1). 값·시간은 한 번 몫, 보급(supply)은 한 기 몫 */
  readonly batch?: number;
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
  /** 비행 (기획.md 5-1, 6맵부터 비행장, 2026-12-24). 빠르기는 기획서에 없어 임시 */
  fighter: { name: '전투기', mineral: 150, gas: 100, trainSeconds: 40, supply: 2, maxHp: 120, speed: 5, flying: true },
  bomber: { name: '폭격기', mineral: 200, gas: 150, trainSeconds: 50, supply: 3, maxHp: 180, speed: 3.2, flying: true },
  /** 중장 보행기 (기획.md 5-1: 300+200+결정 25, 보급 4, 체력 400 중장, 25 대중장, 사거리 6, 60초, 대공도 가능). 공장에서, 고등 연구소 필요. 빠르기 2.2 는 임시 */
  walker: { name: '중장 보행기', mineral: 300, gas: 200, crystal: 25, trainSeconds: 60, supply: 4, maxHp: 400, speed: 2.2, requires: ['advancedLab'] },
  // 최종 유닛 (기획.md 5-1, 11맵부터, 12/26 사용자 확정: 나만 씀). 빠르기는 기획서에 없어 임시
  titan: { name: '강철 거인', mineral: 400, gas: 300, crystal: 75, trainSeconds: 90, supply: 6, maxHp: 800, speed: 1.6, requires: ['advancedLab'], unique: true },
  // 침략 모드 괴물 (12/27, 값은 식량, 모두 임시). 둥지에서 낳는다. 싸움 수치는 생존형 괴물(data/monsters.ts)을 따름
  /** 사냥꾼: 일꾼 자리. 들짐승을 잡아 고기를 둥지로 나르고, 괴물 건물을 짓는다 */
  hunter: { name: '사냥꾼', mineral: 50, trainSeconds: 10, supply: 1, maxHp: 45, speed: 3.2 },
  /** 12/30 사용자: 25 로 하나는 쓸모가 안 느껴짐 → 한 번에 둘, 한 기 보급 0.5 (둘이 1). 둘이 되며 값에 비해 너무 세서(자동 플레이로 6분 승) 체력 35 → 25·피해 5 → 3. 낳는 시간은 모두 12/30 줄임 (둥지 하나가 사냥 수입을 못 따라가서) */
  brood: { name: '떼거리', mineral: 25, trainSeconds: 7, supply: 0.5, maxHp: 25, speed: 3.6, batch: 2 },
  ram: { name: '돌진형', mineral: 100, trainSeconds: 15, supply: 2, maxHp: 140, speed: 2.8, requires: ['den'] },
  spewer: { name: '침 뱉기', mineral: 75, trainSeconds: 12, supply: 1, maxHp: 55, speed: 2.8, requires: ['den'] },
  burster: { name: '자폭형', mineral: 50, trainSeconds: 8, supply: 1, maxHp: 40, speed: 4.6, requires: ['den'], explodes: true },
  glider: { name: '비행형', mineral: 125, trainSeconds: 17, supply: 2, maxHp: 80, speed: 3.6, requires: ['roost'], flying: true },
};

/** 침략 모드 괴물인지 */
export function isMonsterUnit(kind: UnitKind): kind is MonsterUnitKind {
  return kind === 'hunter' || kind === 'brood' || kind === 'ram' || kind === 'spewer' || kind === 'glider' || kind === 'burster';
}

/** 포격 전차 고정 모드로 바꾸거나 푸는 시간 (초). 그동안 움직이지도 쏘지도 못한다 */
export const SIEGE_SHIFT_SECONDS = 3;

/** 치료병 (기획.md 5-1: 치료 초당 4, 사거리 4). acquire = 다친 아군을 알아채는 거리 (임시) */
export const HEAL = { perSecond: 4, range: 4, acquire: 7 } as const;

/** 보병 = 병영에서 뽑는 유닛 (적 머리가 병력으로 세고, 보병 업그레이드를 받음) */
export const SOLDIER_KINDS: readonly TrainableKind[] = ['rifleman', 'assault', 'medic', 'flamer'];

export function isSoldier(kind: UnitKind): boolean {
  return (SOLDIER_KINDS as readonly UnitKind[]).includes(kind);
}

/** 땅에서 싸우는 병력 (보병 + 포격 전차 + 중장 보행기): 거울 적의 병력 셈·관문벽 부수기·도발에 쓴다 */
export function isGroundArmy(kind: UnitKind): boolean {
  return isSoldier(kind) || kind === 'tank' || kind === 'walker' || kind === 'titan';
}

/** 차량 = 공장에서 뽑는 유닛 (차량 업그레이드를 받고, 치료 대신 수리) */
export function isVehicle(kind: UnitKind): boolean {
  return kind === 'scout' || kind === 'tank' || kind === 'walker' || kind === 'titan';
}

/** 비행 유닛 (비행장에서 뽑음) */
export function isAirUnit(kind: UnitKind): boolean {
  return UNITS[kind].flying === true;
}

/** 기계 유닛 = 차량·비행: 치료 대신 일꾼이 고친다 */
export function isMechanical(kind: UnitKind): boolean {
  return isVehicle(kind) || isAirUnit(kind);
}

/** 생물 유닛 (치료병이 고칠 수 있음). 차량·비행이 생기면 그것들은 빠진다 */
export function isBiological(kind: UnitKind): boolean {
  return kind === 'worker' || isSoldier(kind);
}

/** 일꾼 채집 */
export const WORKER = {
  mineralPerTrip: 8,
  mineSeconds: 5.5,
} as const;

/** 건물 한 곳의 생산 줄 최대 길이 (스타처럼 5) */
export const PRODUCTION_QUEUE_MAX = 5;

/** 유닛 하나가 Shift 로 예약해 둘 수 있는 명령 수 (사용자 요청 12/24) */
export const ORDER_QUEUE_MAX = 10;

/** 한 번 뽑을 때 나오는 수 */
export function batchOf(kind: TrainableKind): number {
  return UNITS[kind].batch ?? 1;
}

/** 한 번 뽑을 때 차지하는 보급 (나오는 수 x 한 기 보급) */
export function batchSupply(kind: TrainableKind): number {
  return UNITS[kind].supply * batchOf(kind);
}
