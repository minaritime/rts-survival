import type { FinaleKind } from './finale.ts';
import type { AttackSpec } from './combat.ts';

/** 괴물 무리 (기획.md 5-2). 1맵은 떼거리·돌진형만, 침 뱉기는 2맵부터, 비행형은 5맵부터 */
export type MonsterKind = 'swarm' | 'charger' | 'spitter' | 'flyer' | 'exploder' | 'boss';
/** 맵에 사는 것 (사냥감은 식량과 함께 없앰, 2026-12-23). guardian = 13맵 신전 우두머리 (공격 무리에는 안 섞임). grazer = 침략 모드 들짐승 (12/27) */
export type CreatureKind = MonsterKind | 'guardian' | 'grazer';

export interface CreatureSpec {
  readonly name: string;
  readonly maxHp: number;
  /** 칸/초 */
  readonly speed: number;
  /** 공격 규모 계산용 점수 */
  readonly value: number;
  readonly attack: AttackSpec | null;
  /** 이 거리 안의 내 유닛·건물을 먼저 친다 */
  readonly aggroRange: number;
  /** 벽 너머 공격 (침 뱉기): 사거리 안에 벽 말고 다른 내 것이 있으면 그것을 먼저 친다 */
  readonly overWalls?: boolean;
  /** 난다 (비행형): 벽·바위·물을 무시하고 곧장 날아오며, 대공 공격(AttackSpec.air)만 맞힌다 */
  readonly flying?: boolean;
  /** 자폭 (자폭형): 한 번 치면 둘레(attack.splash)를 터뜨리고 죽는다. 잡은 괴물 수에는 안 센다 */
  readonly explodes?: boolean;
  /** 들짐승 (침략 모드): 아무도 스스로 노리지 않고, 무리 자리 둘레를 떠돌며, 죽으면 고기를 남긴다 */
  readonly wild?: boolean;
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
  /** 기획.md 5-2 (가치 3, 체력 70, 공격 8 보통, 사거리 3, 빠름, 벽 무시, 대공 필요). 공격 간격·장갑은 표에 없어 임시 (12/24) */
  flyer: {
    name: '비행형',
    maxHp: 70,
    speed: 3.6,
    value: 3,
    attack: { damage: 8, range: 3, cooldown: 1.2 },
    aggroRange: 6,
    flying: true,
    role: '날개 달린 괴물입니다. 벽을 넘어 곧장 날아오며 대공포와 소총병만 맞힙니다',
  },
  /** 기획.md 5-2 (가치 2, 체력 40, 공격 80 범위, 자폭, 사거리 1, 매우 빠름). 빠르기·범위·장갑은 표에 없어 임시 (12/26) */
  exploder: {
    name: '자폭형',
    maxHp: 40,
    speed: 4.6,
    value: 2,
    attack: { damage: 80, range: 1, cooldown: 1, splash: 1.5 },
    aggroRange: 5,
    explodes: true,
    role: '아주 빠르게 달려와 몸을 터뜨립니다. 둘레를 크게 다치게 하고 죽습니다',
  },
  /** 기획.md 5-2 (가치 15, 체력 1500, 공격 40 범위, 사거리 3, 느림). 공격 간격·범위·빠르기·장갑은 표에 없어 임시 (12/26) */
  boss: {
    name: '우두머리',
    maxHp: 1500,
    speed: 1.8,
    value: 15,
    attack: { damage: 40, range: 3, cooldown: 2, splash: 1.5, buildingFactor: 1.5 },
    aggroRange: 6,
    role: '거대한 괴물입니다. 느리지만 아주 튼튼하고, 내려찍어 둘레를 함께 다치게 합니다',
  },
  /** 13맵 무너진 신전을 지키는 우두머리 (12/27 사용자 결정). 기획서에 값이 없어 모두 임시 */
  guardian: {
    name: '신전 우두머리',
    maxHp: 5000,
    speed: 1.6,
    value: 0,
    attack: { damage: 60, range: 3, cooldown: 2.2, splash: 2, buildingFactor: 1.5 },
    aggroRange: 6,
    role: '무너진 신전을 지키는 거대한 괴물입니다. 다가오는 것은 누구든 내려찍고, 신전에서 멀어지면 돌아가 상처를 아물립니다',
  },
  /** 침략 모드 들짐승 (12/27, 임시): 사냥꾼이 잡으면 고기를 남긴다 (data/invader.ts HERD) */
  grazer: {
    name: '들짐승',
    maxHp: 30,
    speed: 1.6,
    value: 0,
    attack: null,
    aggroRange: 0,
    wild: true,
    role: '풀을 뜯는 들짐승입니다. 잡으면 고기가 남고, 무리는 천천히 다시 불어납니다',
  },
};

/** 신전 우두머리 (13맵): 집(신전)에서 leash 칸 안의 것만 노린다. 맞으면 때린 것을 leash + chaseExtra 칸까지 쫓는다. 할 일이 없으면 집으로 돌아가 초당 regenPerSecond 씩 낫는다 (임시) */
export const GUARDIAN = { leash: 10, chaseExtra: 8, regenPerSecond: 15 } as const;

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
  /** 끝나기 전 이 초 동안은 공격 간격이 절반 ("최후의 파도", 기획.md 8-1) */
  finalSeconds: 120,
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
  /** 이 번째 공격부터 비행형 (기획.md 8-1: 5맵 이후). null 이면 안 나옴 */
  readonly flyerFromWave: number | null;
  /** 돌진형·침 뱉기가 차지하는 가치 비율: [처음 나올 때, 공격마다 느는 값, 상한] */
  readonly chargerShare: ShareCurve;
  readonly spitterShare: ShareCurve;
  readonly flyerShare: ShareCurve;
  /** 이 번째 공격부터 자폭형 (기획.md 8-1: 6번째부터, 9맵부터). 없으면 안 나옴 */
  readonly exploderFromWave?: number;
  readonly exploderShare?: ShareCurve;
  /** 이 번째 공격에 우두머리 1기, 그 뒤 bossEvery 번째마다 1기 (9맵부터). 없으면 안 나옴 */
  readonly bossFromWave?: number;
  readonly bossEvery?: number;
  /** 이 번째 공격부터 두 방향, 세 방향에서 한꺼번에 온다. null 이면 늘 한 방향 */
  readonly twoWaysFromWave: number | null;
  readonly threeWaysFromWave: number | null;
  /** 공격이 거듭될수록 괴물이 강해진다: 번째마다 체력·공격이 이 비율씩 (0 이면 그대로) */
  readonly strengthPerWave: number;
  /** 이 시각(초)까지 버티면 승리. null 이면 끝없이 온다 (혼합형: 적 기지를 부숴야 끝남) */
  readonly surviveSeconds: number | null;
  /** 버텼을 때의 끝 연출 (data/finale.ts). 없으면 구조 신호탑 */
  readonly finale?: FinaleKind;
}

type ShareCurve = readonly [start: number, step: number, max: number];

/** 1맵 초원: 15분, 6:00 첫 공격, 90초마다, 4 x 1.3^(n-1) */
export const STAGE1_WAVES: WavePlan = {
  finale: 'beacon',
  firstSeconds: WAVES.firstSeconds,
  intervalSeconds: WAVES.intervalSeconds,
  firstValue: WAVES.firstValue,
  growth: WAVES.growth,
  chargerFromWave: WAVES.chargerFromWave,
  // 1맵은 튜토리얼 구간이라 떼거리·돌진형만 (지금까지와 같게)
  spitterFromWave: null,
  chargerShare: [0.3, 0, 0.3],
  spitterShare: [0.25, 0, 0.25],
  flyerFromWave: null,
  flyerShare: [0, 0, 0],
  twoWaysFromWave: null,
  threeWaysFromWave: null,
  strengthPerWave: 0,
  surviveSeconds: STAGE1_SURVIVE_SECONDS,
};

/**
 * 2맵 숲: 18분, 5:00 첫 공격, 55초마다, 10 x 1.16^(n-1) (기획.md 8-1).
 * 2026-12-21 사용자 요청으로 올림 (전에는 75초마다 8 x 1.18^(n-1), 한 방향, 강화 없음):
 * 자동 수비(tests/defenseModel.ts)로 재서, 본진만으로는 17분대에 뚫리고 확장하고 지키면 버티게 맞췄다
 */
export const STAGE2_WAVES: WavePlan = {
  finale: 'wildfire',
  firstSeconds: 300,
  intervalSeconds: 55,
  firstValue: 10,
  growth: 1.16,
  chargerFromWave: 3,
  spitterFromWave: 5,
  chargerShare: [0.25, 0.02, 0.4],
  spitterShare: [0.2, 0.02, 0.35],
  flyerFromWave: null,
  flyerShare: [0, 0, 0],
  twoWaysFromWave: 5,
  threeWaysFromWave: 10,
  strengthPerWave: 0.06,
  surviveSeconds: 18 * 60,
};

/**
 * 4맵 호숫가 (12/24): 공격 수치는 2맵과 같다. 물 차오름으로 오는 길이 바뀌는 것이 이 판의 어려움.
 * 자동 수비(tests/defenseModel MAP4_LAYOUT)로 잰 값(시드 1~4): 2맵 수치면 본진만 3판 버팀(1판 17:59 뚫림), 앞마당 3판 버팀(1판 17:49).
 * 처음 값(12, 1.07배씩)과 중간 값(11, 1.065배씩)은 8판 모두 17:03~17:54 에 뚫려 너무 셌다
 */
export const STAGE4_WAVES: WavePlan = {
  finale: 'sluice',
  firstSeconds: 300,
  intervalSeconds: 55,
  firstValue: 10,
  growth: 1.16,
  chargerFromWave: 3,
  spitterFromWave: 5,
  chargerShare: [0.25, 0.02, 0.4],
  spitterShare: [0.2, 0.02, 0.35],
  flyerFromWave: null,
  flyerShare: [0, 0, 0],
  twoWaysFromWave: 5,
  threeWaysFromWave: 10,
  strengthPerWave: 0.06,
  surviveSeconds: 18 * 60,
};

/**
 * 5맵 설원 (12/24): 기획.md 8-1 줄 그대로 20분, 4:30 첫 공격, 60초마다, 12 x 1.15^(n-1). 4번째부터 비행형이 섞인다.
 * 여러 방향·비행형 비율은 임시. 자동 수비(tests/defenseModel MAP5_LAYOUT, 혹한 포함)로 잰 값(시드 1~4):
 * 강화 없이 본진만 = 18:36·19:12 에 뚫림, 앞마당 = 3판 버팀(1판 19:46). 2맵처럼 번째마다 +5% 강화하면 8판 모두 14~17분에 뚫려 뺐다
 */
export const STAGE5_WAVES: WavePlan = {
  finale: 'heatwave',
  firstSeconds: 270,
  intervalSeconds: 60,
  firstValue: 12,
  growth: 1.15,
  chargerFromWave: 3,
  spitterFromWave: 5,
  flyerFromWave: 4,
  chargerShare: [0.2, 0.02, 0.35],
  spitterShare: [0.15, 0.02, 0.25],
  flyerShare: [0.15, 0.02, 0.3],
  twoWaysFromWave: 6,
  threeWaysFromWave: 11,
  strengthPerWave: 0,
  surviveSeconds: 20 * 60,
};

/**
 * 7맵 사막, 혼합형 (12/26): 끝없이 온다(적 기지를 부숴야 끝남). 괴물은 북쪽 입구 하나로 와서 나와 거울 적 가운데 가까운 쪽을 친다.
 * 기획서에 혼합형 줄이 없어 모두 임시: 6:00 첫 공격, 80초마다, 8 x 1.12^(n-1), 7번째부터 비행형
 */
export const STAGE7_WAVES: WavePlan = {
  firstSeconds: 360,
  intervalSeconds: 80,
  firstValue: 8,
  growth: 1.12,
  chargerFromWave: 3,
  spitterFromWave: 5,
  flyerFromWave: 7,
  chargerShare: [0.2, 0.02, 0.35],
  spitterShare: [0.15, 0.02, 0.25],
  flyerShare: [0.15, 0.02, 0.3],
  twoWaysFromWave: null,
  threeWaysFromWave: null,
  strengthPerWave: 0,
  surviveSeconds: null,
};

/**
 * 8맵 산악 (12/26): 기획.md 8-1 줄 그대로 20분, 4:30 첫 공격, 60초마다, 14 x 1.15^(n-1). 밤이 있고 입구는 북·서·동 셋.
 * 여러 방향·비행형 비율은 5맵과 같은 임시 값. 길목이 좁아 지키기 쉬워서 번째마다 +1% 강화 (갈림 스테이지는 조금 더 셈).
 * 자동 수비(tests/defenseModel MAP8_LAYOUT, 밤 포함, 시드 1~6)로 잰 값: 본진 길목 셋만 지키면 5판 버팀(건물 7~21 잃음, 1판 19:43 뚫림),
 * 앞마당까지 넓히면 지킬 길목이 다섯이 되어 6판 모두 18~19분대에 뚫림. 강화 없음 = 본진만 4판 다 넉넉히 버팀, +2% = 18~20분에 모두 뚫림
 */
export const STAGE8_WAVES: WavePlan = {
  finale: 'rockslide',
  firstSeconds: 270,
  intervalSeconds: 60,
  firstValue: 14,
  growth: 1.15,
  chargerFromWave: 3,
  spitterFromWave: 5,
  flyerFromWave: 4,
  chargerShare: [0.2, 0.02, 0.35],
  spitterShare: [0.15, 0.02, 0.25],
  flyerShare: [0.15, 0.02, 0.3],
  twoWaysFromWave: 6,
  threeWaysFromWave: 11,
  strengthPerWave: 0.01,
  surviveSeconds: 20 * 60,
};

/**
 * 9맵 빙하 (12/26): 22분, 4:00 첫 공격, 60초마다는 기획.md 8-1 줄 그대로. 혹한 + 밤, 입구는 북 하나·동 둘.
 * 자폭형 6번째부터, 우두머리 10번째에 1기 그 뒤 5번째마다 1기 (사용자 결정). 비율·여러 방향은 8맵과 같은 임시 값.
 * **가치는 기획서 18 x 1.15 대신 14 x 1.10**: 자동 수비(tests/defenseModel MAP9_LAYOUT, 혹한·밤, 보행기 없이)로 재니
 * 기획서 값은 본진만 14분, 앞마당까지 15~18분에 모두 뚫림(성장 1.12·첫 가치 14 도 앞마당 19분대 뚫림).
 * 14 x 1.10 = 앞마당을 먹으면 시드 1~4 모두 버팀(건물 7~15 잃음), 본진만이면 15분대에 뚫림 (본진으로 드는 틈이 셋이라 넓혀서 남쪽 틈을 안쪽으로 만들어야 함)
 */
/**
 * 11맵 화산 (혼합형, 12/26 사용자 확정: 7맵보다 세게 + 새 괴물 섞음): 끝없이, 6:00 첫 공격, 70초마다, 10 x 1.12^(n-1).
 * 둥지는 지도 가운데 분화구라 나와 적의 가까운 쪽을 친다. 비행형 6번째·자폭형 8번째부터. 모두 임시 (내가 가만히 있으면 괴물은 모두 적 둘째 쪽으로 감, CLAUDE.md 11스테이지 절)
 */
export const STAGE11_WAVES: WavePlan = {
  firstSeconds: 360,
  intervalSeconds: 70,
  firstValue: 10,
  growth: 1.12,
  chargerFromWave: 3,
  spitterFromWave: 4,
  flyerFromWave: 6,
  chargerShare: [0.2, 0.02, 0.35],
  spitterShare: [0.15, 0.02, 0.25],
  flyerShare: [0.15, 0.02, 0.3],
  exploderFromWave: 8,
  exploderShare: [0.1, 0.01, 0.2],
  twoWaysFromWave: null,
  threeWaysFromWave: null,
  strengthPerWave: 0,
  surviveSeconds: null,
};

/**
 * 12맵 폐광 (기획.md 8-1 줄: 22분, 4:00, 60초마다, 20 x 1.15). 9맵과 같은 괴물 구성.
 * 가치는 자동 수비(tests/defenseModel MAP12_LAYOUT, 밤 + 운석, 벙커 없이)로 재서 16 x 1.09 (사용자 선택 12/27):
 * 기획서 값은 앞마당까지 지켜도 13~14분에 모두 뚫림. 16 x 1.09 = 앞마당까지 지키면 시드 1~4 모두 버팀(빠듯), 본진만이면 15:33~19:45 에 뚫림
 */
export const STAGE12_WAVES: WavePlan = {
  finale: 'cavein',
  firstSeconds: 240,
  intervalSeconds: 60,
  firstValue: 16,
  growth: 1.09,
  chargerFromWave: 3,
  spitterFromWave: 5,
  flyerFromWave: 4,
  chargerShare: [0.2, 0.02, 0.35],
  spitterShare: [0.15, 0.02, 0.25],
  flyerShare: [0.15, 0.02, 0.3],
  exploderFromWave: 6,
  exploderShare: [0.1, 0.01, 0.2],
  bossFromWave: 10,
  bossEvery: 5,
  twoWaysFromWave: 6,
  threeWaysFromWave: 11,
  strengthPerWave: 0,
  surviveSeconds: 22 * 60,
};

export const STAGE9_WAVES: WavePlan = {
  finale: 'resonance',
  firstSeconds: 240,
  intervalSeconds: 60,
  firstValue: 14,
  growth: 1.1,
  chargerFromWave: 3,
  spitterFromWave: 5,
  flyerFromWave: 4,
  chargerShare: [0.2, 0.02, 0.35],
  spitterShare: [0.15, 0.02, 0.25],
  flyerShare: [0.15, 0.02, 0.3],
  exploderFromWave: 6,
  exploderShare: [0.1, 0.01, 0.2],
  bossFromWave: 10,
  bossEvery: 5,
  twoWaysFromWave: 6,
  threeWaysFromWave: 11,
  strengthPerWave: 0,
  surviveSeconds: 22 * 60,
};
