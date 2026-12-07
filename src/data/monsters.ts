import type { AttackSpec } from './combat.ts';

/** 괴물 무리 (기획.md 5-2). 1맵은 떼거리·돌진형만, 침 뱉기는 2맵부터 */
export type MonsterKind = 'swarm' | 'charger' | 'spitter';
/** 맵에 사는 것: 괴물 + 사냥감 */
export type CreatureKind = MonsterKind | 'grazer';

export interface CreatureSpec {
  readonly name: string;
  readonly maxHp: number;
  /** 칸/초 */
  readonly speed: number;
  /** 공격 규모 계산용 점수 (사냥감은 0) */
  readonly value: number;
  readonly attack: AttackSpec | null;
  /** 이 거리 안의 내 유닛·건물을 먼저 친다 */
  readonly aggroRange: number;
  /** 벽 너머 공격 (침 뱉기): 사거리 안에 벽 말고 다른 내 것이 있으면 그것을 먼저 친다 */
  readonly overWalls?: boolean;
  readonly role: string;
}

export const CREATURES: Readonly<Record<CreatureKind, CreatureSpec>> = {
  swarm: {
    name: '떼거리',
    maxHp: 30,
    speed: 3.6,
    value: 1,
    attack: { damage: 5, range: 1, cooldown: 1 },
    aggroRange: 5,
    role: '빠르고 약한 괴물입니다. 떼로 몰려옵니다',
  },
  charger: {
    name: '돌진형',
    maxHp: 120,
    speed: 2.6,
    value: 3,
    attack: { damage: 20, range: 1, cooldown: 1.5, buildingFactor: 2 },
    aggroRange: 4,
    role: '튼튼한 괴물입니다. 건물에 두 배 피해를 주어 벽을 부숩니다',
  },
  /** 기획.md 5-2. 공격 간격은 표에 없어 임시 (12/07) */
  spitter: {
    name: '침 뱉기',
    maxHp: 50,
    speed: 2.6,
    value: 2,
    attack: { damage: 8, range: 5, cooldown: 1.5, projectile: 'spit' },
    aggroRange: 6,
    overWalls: true,
    role: '멀리서 산성 침을 뱉습니다. 벽 너머의 유닛·건물을 노립니다',
  },
  grazer: {
    name: '사냥감',
    maxHp: 30,
    speed: 1.2,
    value: 0,
    attack: null,
    aggroRange: 0,
    role: '초식 동물입니다. 잡으면 고기를 남깁니다',
  },
};

/** 사냥감 (기획.md 11-3: 덤불 10개 + 사냥감 6마리 = 처음 식량 약 390 → 한 마리 40) */
export const GRAZER = {
  meat: 40,
  /** 처음 자리에서 이 칸 안을 어슬렁거린다 */
  wanderRadius: 3,
  /** 어슬렁거리기 사이 쉬는 시간 (초) */
  restSeconds: 4,
} as const;

/**
 * 생존형 괴물 공격 (기획.md 8-1, 1맵 줄).
 * n 번째 공격 가치 = firstValue x growth^(n-1). 공격 30초 전에 방향을 알린다.
 */
export const WAVES = {
  firstSeconds: 360,
  intervalSeconds: 90,
  firstValue: 4,
  growth: 1.3,
  warnSeconds: 30,
  /** 이 번째 공격부터 돌진형이 섞인다 */
  chargerFromWave: 3,
  /** 돌진형이 차지하는 가치 비율 */
  chargerShare: 0.3,
  /** 침 뱉기가 차지하는 가치 비율 (기획서에 없어 임시, 12/07) */
  spitterShare: 0.25,
  /** 끝나기 전 이 초 동안은 공격 간격이 절반 ("최후의 파도", 기획.md 8-1) */
  finalSeconds: 120,
  /** 시간이 다 되면 괴물이 물러가는 시간. 이만큼 지나거나 다 빠지면 승리 (기획.md 4장) */
  retreatSeconds: 10,
} as const;

/** 1맵 생존 시간 (기획.md 10장: 생존 15분) */
export const STAGE1_SURVIVE_SECONDS = 15 * 60;

/** 스테이지마다 다른 공격 일정 (기획.md 8-1 표 한 줄). 경고·최후의 파도·물러가기는 WAVES 공용 */
export interface WavePlan {
  readonly firstSeconds: number;
  readonly intervalSeconds: number;
  readonly firstValue: number;
  readonly growth: number;
  /** 이 번째 공격부터 돌진형 */
  readonly chargerFromWave: number;
  /** 이 번째 공격부터 침 뱉기 (기획.md 8-1: 5번째부터). null 이면 안 나옴 */
  readonly spitterFromWave: number | null;
  /** 이 시각(초)까지 버티면 승리 */
  readonly surviveSeconds: number;
}

/** 1맵 초원: 15분, 6:00 첫 공격, 90초마다, 4 x 1.3^(n-1) */
export const STAGE1_WAVES: WavePlan = {
  firstSeconds: WAVES.firstSeconds,
  intervalSeconds: WAVES.intervalSeconds,
  firstValue: WAVES.firstValue,
  growth: WAVES.growth,
  chargerFromWave: WAVES.chargerFromWave,
  // 1맵은 튜토리얼 구간이라 떼거리·돌진형만 (지금까지와 같게)
  spitterFromWave: null,
  surviveSeconds: STAGE1_SURVIVE_SECONDS,
};

/** 2맵 숲: 18분, 5:00 첫 공격, 75초마다, 8 x 1.18^(n-1) (기획.md 8-1) */
export const STAGE2_WAVES: WavePlan = {
  firstSeconds: 300,
  intervalSeconds: 75,
  firstValue: 8,
  growth: 1.18,
  chargerFromWave: 3,
  spitterFromWave: 5,
  surviveSeconds: 18 * 60,
};
