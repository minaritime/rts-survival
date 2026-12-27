/**
 * 생존형 판의 끝 연출 (2026-12-27 사용자: 시간이 다 되면 괴물이 물러가는 대신 그 판의 장치가 완성되어 괴물을 쓸어 낸다, 판마다 다르게).
 * 장치가 켜지고 잠시 뒤 장치 자리에서 물결이 퍼져 나가며 닿은 괴물이 쓰러진다. 물결이 지도를 다 덮으면 승리.
 */
export type FinaleKind = 'beacon' | 'wildfire' | 'sluice' | 'heatwave' | 'rockslide' | 'resonance' | 'cavein' | 'purge';

/** 물결이 퍼지기 시작하는 곳: 내 사령부 / 괴물 입구 / 깊은 물 / 내 발전기·사령부(따뜻한 곳) / 결정 광맥 */
export type FinaleSource = 'commandCenters' | 'entrances' | 'water' | 'warmth' | 'crystals' | 'purifier';

export interface FinaleSpec {
  /** 장치가 켜질 때 화면 가운데에 잠깐 뜨는 이름 */
  readonly title: string;
  readonly source: FinaleSource;
  /** 내가 지는 끝 (침략 모드 정화): 물결이 괴물 대신 내 유닛을 쓸고, 다 덮으면 패배 */
  readonly defeat?: boolean;
}

export const FINALES: Readonly<Record<FinaleKind, FinaleSpec>> = {
  /** 1 초원: 구조 신호탑이 켜지고 하늘에서 빛줄기 포격 */
  beacon: { title: '구조 신호탑 가동', source: 'commandCenters' },
  /** 2 숲: 방화선에 불이 붙어 숲 입구부터 불길이 번짐 */
  wildfire: { title: '방화선 점화', source: 'entrances' },
  /** 4 호숫가: 수문이 열려 호수에서 물이 넘침 */
  sluice: { title: '수문 개방', source: 'water' },
  /** 5 설원: 발전기가 한꺼번에 열파를 내뿜음 */
  heatwave: { title: '발전기 과부하', source: 'warmth' },
  /** 8 산악: 길목에 묻은 폭약이 터져 산길이 무너짐 */
  rockslide: { title: '길목 폭파', source: 'entrances' },
  /** 9 빙하: 결정 공명 장치가 보라 파동을 냄 */
  resonance: { title: '결정 공명', source: 'crystals' },
  /** 12 폐광: 수직갱과 굴을 폭파해 무너뜨림 */
  cavein: { title: '갱도 폭파', source: 'entrances' },
  /** 침략 모드 (12/27): 적의 정화 장치가 완성되어 정화 물결이 내 괴물을 쓸어 냄 (생존형 끝 연출을 거꾸로) */
  purge: { title: '정화 장치 완성', source: 'purifier', defeat: true },
};

export const FINALE = {
  /** 장치가 켜지고 물결이 퍼지기 시작하기까지 (초) */
  chargeSeconds: 2,
  /** 물결이 퍼지는 빠르기 (칸/초) */
  speed: 14,
  /** 물결이 지도를 다 덮은 뒤 결과 창까지 (초) */
  afterSeconds: 1.5,
  /** 물결 앞머리의 두께 (칸, 화면) */
  band: 2.5,
} as const;
