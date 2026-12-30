import type { UnitKind } from './units.ts';

/**
 * 침략 모드 (2026-12-27 사용자 결정): 내가 괴물이 되어 거울 적의 방어를 뚫는다.
 * - 자원은 식량 (미네랄 자리, world.stock.mineral 칸을 그대로 쓴다). 사냥꾼이 들짐승을 잡아 고기를 나르고, 적을 죽이고 부숴도 얻는다
 * - 식량은 낳을 때·지을 때만 쓴다 (유지비 없음)
 * - 시간은 적의 편: 적의 정화 장치가 완성되면 진다. 중계탑을 부술 때마다 늦어진다
 * - 처음 몇 분은 적 고원에 보호막: 못 들어가고, 밖에서 때려도 안 다친다 (초반 러시 막기)
 * - 적은 쳐들어오지 않는다 (사용자: 적이 쳐들어오면 종족만 바뀐 것)
 * 수치는 모두 임시
 */

/** 시작: 둥지 + 사냥꾼 넷, 식량 50 */
export const INVADER_START = { food: 50, hunters: 4 } as const;

/** 정화 장치: 판 시작부터 seconds 뒤 완성 (사용자 선택 15분). 중계탑 하나를 부술 때마다 relayDelay 초 늦어진다 */
export const PURGE = { seconds: 15 * 60, relayDelay: 90 } as const;

/** 보호막: 판 시작부터 seconds 동안 적 고원을 덮는다 */
export const SHIELD = { seconds: 4 * 60 } as const;

/**
 * 들짐승 무리 (사용자 선택: 천천히 다시 불어남): 자리마다 size 마리까지.
 * 한 마리라도 남았으면 regrowSeconds 마다 한 마리, 다 잡혔으면 emptyRegrowSeconds 마다. 자리 둘레 roam 칸 안을 떠돈다
 */
export const HERD = { size: 6, regrowSeconds: 15, emptyRegrowSeconds: 45, roam: 3 } as const;

/** 사냥: 들짐승 한 마리가 남기는 고기, 한 번에 뜯어 나르는 양, 뜯는 시간 (일꾼 미네랄 8 과 같은 감각) */
export const HUNT = { meatPerCarcass: 40, perTrip: 8, chewSeconds: 2 } as const;

/** 적을 죽이고 부숴 얻는 식량: 유닛은 kind 별, 건물은 값(미네랄)의 buildingRatio */
export const BOUNTY: { readonly unit: Partial<Record<UnitKind, number>>; readonly unitDefault: number; readonly buildingRatio: number } = {
  unit: { worker: 15, rifleman: 20, assault: 25, flamer: 25, medic: 20, tank: 60 },
  unitDefault: 20,
  buildingRatio: 0.4,
};

export interface ShieldRect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** 지도가 정하는 침략 모드 자리 (maps/map14.ts) */
export interface InvaderPlan {
  /** 내 둥지 자리 (왼쪽 위 칸) */
  readonly nest: { readonly x: number; readonly y: number };
  /** 적 정화 장치 자리 (왼쪽 위 칸, 4x4) */
  readonly purifier: { readonly x: number; readonly y: number };
  /** 보호막이 덮는 사각형들 (칸, 끝 포함). 적 고원과 멀리 떨어진 중계탑 자리마다 하나씩 (12/30 사용자: 중계탑을 포함해 넓힘) */
  readonly shield: readonly ShieldRect[];
  /** 들짐승 무리 자리 */
  readonly herds: readonly { readonly x: number; readonly y: number }[];
}
