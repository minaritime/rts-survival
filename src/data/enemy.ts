import type { BuildingKind } from './buildings.ts';

/**
 * 거울 적 기지 (기획.md 8-2). 시간은 초.
 */
export const ENEMY = {
  /** 시작 미네랄 */
  startMineral: 200,
  /** 다 지은 정제소마다 가스 일꾼 수 (일꾼이 gasFromWorkers 이상일 때부터) */
  gasWorkers: 3,
  gasFromWorkers: 10,
  /** 생각하는 간격 (매 틱 하지 않음) */
  thinkSeconds: 1,
  /** 공격 중 병력이 처음의 이 비율 이하로 줄면 물러난다 */
  retreatRatio: 0.5,
  /** 보급이 이만큼 남으면 보급고를 더 짓는다 */
  supplyMargin: 2,
} as const;

type Range = readonly [number, number];

/**
 * 공격: 적은 내 병력을 모른다 (2026-11-26 사용자 확정: 완전히 따로 생각해서 알아서 모으고 발전).
 * 공격 규모(힘)를 스스로 정해 그만큼 모이면 간다. 오래 기다렸으면(인내심) 최소 병력만 돼도 간다.
 * 범위로 적힌 값은 시드 난수로 뽑아서 매판 다르다 (같은 시드면 같은 판).
 */
export const ENEMY_ATTACK = {
  /** 첫 공격은 이 시각 사이 어딘가부터 할 수 있다 */
  firstEarliest: [5.5 * 60, 8 * 60] as Range,
  /** 첫 공격 규모 (힘) */
  firstWave: [6, 9] as Range,
  /** 공격을 보낼 때마다 다음 규모가 이만큼 는다 */
  waveGrowth: [2, 4] as Range,
  /** 공격대는 적어도 이만큼 힘 */
  minArmy: 4,
  maxArmy: 40,
  /** 갈 수 있게 된 뒤 이만큼 지나면 최소 병력만 돼도 간다 */
  patience: [150, 270] as Range,
  /** 물러난 뒤 다음 공격까지 쉬는 시간 */
  regroup: [40, 100] as Range,
  /** 공격대가 이 칸 안에서 본 내 유닛·건물만 노린다. 못 봤으면 지도에서 아는 곳(내 시작 자리 등)을 차례로 찾아간다 */
  sightRadius: 10,
  /** 찾아간 곳에 이만큼 다가가면 다음 곳으로 */
  arriveRadius: 4,
  /** 새로 뽑는 병사가 돌격병일 확률 */
  assaultChance: 0.35,
  /** 화염병일 확률 (가스 25 가 있을 때) */
  flamerChance: 0.2,
  /** 치료병은 집 병력 이만큼마다 하나까지 (가스 25 가 있을 때) */
  soldiersPerMedic: 5,
} as const;

/** 적 자기 병력의 힘 점수 (보급 1 = 소총병 1) */
export const POWER: Readonly<Record<string, number>> = {
  rifleman: 1,
  assault: 1.5,
  flamer: 1.3,
  medic: 0.8,
  /** 포격 전차 (6맵부터 적도 씀, 12/24): 보급 3 몫 */
  tank: 3,
  /** 중장 보행기 (10맵부터 적도 씀, 12/26): 보급 4 몫 */
  walker: 4,
  titan: 6,
};

/** 발전: 쓸 미네랄이 쌓이면 병영을 더 짓는다 (최대 maxBarracks) */
export const ENEMY_GROW = {
  surplusMineral: 400,
  maxBarracks: 3,
} as const;

/**
 * 기지 포탑 (2026-11-29 사용자 요청): 다 지은 사령부마다 곁(radius 칸 안)에 포탑이 없으면 하나는 꼭 짓는다 (확장 기지 포함).
 * 남는 미네랄로는 기지마다 perBase 개까지 더 짓는다. 수치는 임시
 */
export const ENEMY_TURRETS = {
  radius: 6,
  perBase: 3,
} as const;

/** 내 비행 유닛을 보면 다 지은 사령부마다 대공포를 이만큼 (발전기는 하나, 12/24 사용자 확정, 수는 임시) */
export const ENEMY_ANTI_AIR = {
  perBase: 2,
} as const;

/**
 * 남는 미네랄 쓰기 (2026-11-29 사용자 요청, 수치는 임시). 미네랄이 reserve 이상 쌓였을 때만:
 * 1. 기지 포탑 더 (ENEMY_TURRETS.perBase 까지) 2. 수비 병력 (공격에 안 나가고 집에 남는 힘, guardMax 까지)
 * 3. 그래도 남으면 다음 공격 규모를 1씩 키운다 (ENEMY_ATTACK.maxArmy 까지)
 */
export const ENEMY_SURPLUS = {
  reserve: 300,
  guardMax: 6,
} as const;

/**
 * 확장: 새 미네랄 무리 곁(맵의 expansions 자리)에 사령부를 짓는다 (기획.md 8-2).
 * 고정 "8분마다" 대신 수입이 찼을 때(일꾼이 목표에 가까움). 내가 자리를 먼저 차지했으면 다음 자리로.
 */
export const ENEMY_EXPAND = {
  /** 첫 확장은 이 시각 사이 어딘가부터 */
  earliest: [4 * 60, 6 * 60] as Range,
  /** 다음 확장까지 간격 */
  gap: [150, 240] as Range,
  /** 일꾼이 목표의 이 비율 이상이면 넓힌다 */
  workerRatio: 0.75,
  /** 다 지은 사령부 하나당 일꾼 목표 */
  workersPerBase: 16,
  maxWorkers: 32,
} as const;

/** 적 건설 순서 한 줄: 시각이 되고 미네랄이 있으면 정해진 자리에 짓는다 */
export interface BuildStep {
  readonly kind: BuildingKind;
  readonly at: { readonly x: number; readonly y: number };
  readonly afterSeconds: number;
}

/** 거울 적이 맞은 일을 이 초 동안 기억하고 그 자리로 간다 (enemyArmy.defend). 그동안 괴물에게 맞은 일이 내 공격 기록을 덮지 않는다 */
export const ENEMY_HIT_MEMORY = 5;
