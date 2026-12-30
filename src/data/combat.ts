import type { BuildingKind } from './buildings.ts';
import type { CreatureKind } from './monsters.ts';
import type { UnitKind } from './units.ts';

/** 공격 유형 (기획.md 5-1): 보통 / 대경장(경장에 +50%) / 대중장(중장에 +50%) */
export type DamageType = 'normal' | 'antiLight' | 'antiHeavy';
/** 장갑 (기획.md 5-1): 경장·중장 */
export type ArmorType = 'light' | 'heavy';

export const ARMOR_NAME: Readonly<Record<ArmorType, string>> = { light: '경장', heavy: '중장' };
export const DAMAGE_TYPE_NAME: Readonly<Record<DamageType, string>> = { normal: '보통', antiLight: '대경장', antiHeavy: '대중장' };

/** 맞는 장갑과 짝이 맞으면 피해 배율 */
export const ARMOR_BONUS = 1.5;

export function damageMultiplier(type: DamageType, armor: ArmorType): number {
  if (type === 'antiLight' && armor === 'light') return ARMOR_BONUS;
  if (type === 'antiHeavy' && armor === 'heavy') return ARMOR_BONUS;
  return 1;
}

/** 한 번 공격: 피해, 사거리(칸), 다시 쏘기까지(초). buildingFactor 는 건물에 줄 때 배율, type 이 없으면 보통 */
export interface AttackSpec {
  readonly damage: number;
  readonly range: number;
  readonly cooldown: number;
  readonly buildingFactor?: number;
  readonly type?: DamageType;
  /** 범위 공격: 맞은 곳 이 칸 안의 다른 적(움직이는 것)도 같은 피해 (화염병, 고정 전차) */
  readonly splash?: number;
  /** 화면에 그리는 날아가는 것 (침 뱉기: 산성 침, 고정 전차: 포탄). 없으면 총알·근접 */
  readonly projectile?: 'spit' | 'shell';
  /** 나는 괴물을 맞히는지 (12/24 사용자 확정: 대공포와 소총병만). also = 땅과 공중 둘 다, only = 공중만. 없으면 땅만 */
  readonly air?: 'also' | 'only';
}

/** 이 공격이 그 상대(나는지)를 맞힐 수 있는지 */
export function hitsTarget(spec: AttackSpec, flying: boolean): boolean {
  return flying ? spec.air !== undefined : spec.air !== 'only';
}

/** 유닛 장갑 (기획.md 5-1 표) */
export const UNIT_ARMOR: Readonly<Record<UnitKind, ArmorType>> = {
  worker: 'light',
  rifleman: 'light',
  assault: 'heavy',
  medic: 'light',
  flamer: 'light',
  scout: 'light',
  tank: 'heavy',
  walker: 'heavy',
  titan: 'heavy',
  fighter: 'light',
  bomber: 'heavy',
  // 침략 모드 괴물: 생존형 괴물과 같게
  hunter: 'light',
  brood: 'light',
  ram: 'heavy',
  spewer: 'light',
  glider: 'light',
  burster: 'light',
};

/** 괴물 장갑 (기획서에 없어 2026-11-28 임시로 정함: 떼거리 경장, 돌진형 중장) */
export const CREATURE_ARMOR: Readonly<Record<CreatureKind, ArmorType>> = {
  swarm: 'light',
  charger: 'heavy',
  spitter: 'light',
  flyer: 'light',
  /** 9맵 (12/26 임시): 자폭형 경장, 우두머리 중장 */
  exploder: 'light',
  boss: 'heavy',
  guardian: 'heavy',
  grazer: 'light',
};

/** 건물은 모두 중장 (스타처럼) */
export const BUILDING_ARMOR: ArmorType = 'heavy';

/** 공격하는 유닛 (치료병 빼고 모두) */
export type ArmedKind = Exclude<UnitKind, 'medic'>;

/** 내 유닛 공격 (기획.md 5-1 유닛표). 화염병 범위는 기획서에 없어 1칸 (2026-11-29 임시) */
export const UNIT_ATTACK: Readonly<Record<ArmedKind, AttackSpec>> = {
  worker: { damage: 5, range: 1, cooldown: 1 },
  rifleman: { damage: 6, range: 5, cooldown: 1, air: 'also' },
  assault: { damage: 10, range: 1, cooldown: 1 },
  flamer: { damage: 8, range: 2, cooldown: 1, type: 'antiLight', splash: 1 },
  scout: { damage: 8, range: 5, cooldown: 1 },
  tank: { damage: 15, range: 7, cooldown: 1, type: 'antiHeavy' },
  /** 중장 보행기: 기획서에 공격 간격이 없어 1.5초는 임시. 땅과 공중 둘 다 */
  walker: { damage: 25, range: 6, cooldown: 1.5, type: 'antiHeavy', air: 'also' },
  // 강철 거인: 50 범위, 사거리 9 (기획서). 공격 간격 2.5초·범위 1.5칸은 임시. 땅만
  titan: { damage: 50, range: 9, cooldown: 2.5, splash: 1.5, projectile: 'shell' },
  /** 비행 (기획.md 5-1, 12/24): 전투기는 대공 전용(쏘는 간격 1초 임시), 폭격기는 땅만 범위 30, 3초마다 (범위 1.5칸 임시, 고정 전차와 같게) */
  fighter: { damage: 10, range: 6, cooldown: 1, air: 'only' },
  bomber: { damage: 30, range: 5, cooldown: 3, splash: 1.5, projectile: 'shell' },
  // 침략 모드 괴물 (12/27): 생존형 괴물 공격을 그대로 (사냥꾼만 새로, 임시)
  hunter: { damage: 6, range: 1, cooldown: 1 },
  brood: { damage: 3, range: 1, cooldown: 1 },
  ram: { damage: 20, range: 1, cooldown: 1.5, buildingFactor: 2 },
  spewer: { damage: 8, range: 5, cooldown: 1.5, projectile: 'spit' },
  burster: { damage: 80, range: 1, cooldown: 1, splash: 1.5 },
  glider: { damage: 8, range: 3, cooldown: 1.2 },
};

/**
 * 고정 모드 전차 (기획.md 5-1: 40 범위, 사거리 12). 범위 크기와 쏘는 간격은 기획서에 없어 임시 (2026-12-21):
 * 1초마다면 포탑 열 대 몫이라 3초마다로 둔다
 */
export const SIEGE_ATTACK: AttackSpec = { damage: 40, range: 12, cooldown: 3, splash: 1.5, projectile: 'shell' };

/** 이 유닛의 공격. 치료병처럼 공격이 없으면 undefined */
export function attackOf(kind: UnitKind): AttackSpec | undefined {
  return kind === 'medic' ? undefined : UNIT_ATTACK[kind];
}

/** 공격하는 건물 (기획.md 6장) */
export const BUILDING_ATTACK: Readonly<Partial<Record<BuildingKind, AttackSpec>>> = {
  scrapTurret: { damage: 6, range: 5, cooldown: 1 },
  turret: { damage: 10, range: 7, cooldown: 1 },
  /** 기획.md 6장 (대공 12, 사거리 8). 쏘는 간격은 표에 없어 포탑과 같은 1초 (12/24 임시) */
  aaGun: { damage: 12, range: 8, cooldown: 1, air: 'only' },
};

/** 가만히 있는 유닛이 괴물을 알아채는 거리 = 사거리 + 이 값. 쫓아가다 사거리 + LEASH 를 넘으면 놓아 줌 */
export const AUTO_ACQUIRE_EXTRA = 2;
export const LEASH_EXTRA = 4;

/**
 * 맞은 적의 반응 (2026-12-21 사용자 요청): 때린 유닛·포탑을 이 초 동안 기억하고, 둘레 이 칸 안의 무리도 같이 안다.
 * 이미 노리던 것보다 switchMargin 칸 넘게 가까울 때만 상대를 바꾼다
 */
export const PROVOKE = { memorySeconds: 6, shareRadius: 5, switchMargin: 1 } as const;

/** 사거리 판정 여유: 칸 한가운데끼리 재므로 옆 칸(대각선 1.41)도 사거리 1 안에 들게 */
export const RANGE_SLACK = 0.5;

/** 수리 (기획.md 6장): 체력 1 당 미네랄 0.25, 짓는 속도와 같은 빠르기 */
export const REPAIR = { mineralPerHp: 0.25 } as const;
