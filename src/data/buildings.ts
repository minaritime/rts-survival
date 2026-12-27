import type { TrainableKind } from './units.ts';

/** 건물 수치 (기획.md 6장). 크기(칸)는 시제품에서 정함 */
export type BuildingKind =
  | 'barricade'
  | 'scrapTurret'
  | 'commandCenter'
  | 'supplyDepot'
  | 'barracks'
  | 'turret'
  | 'infantryLab'
  | 'refinery'
  | 'factory'
  | 'vehicleLab'
  | 'reinforcedWall'
  | 'bunker'
  | 'scoutTower'
  | 'generator'
  | 'aaGun'
  | 'airfield'
  | 'crystalExtractor'
  | 'advancedLab'
  // 침략 모드 (12/27): 내 괴물 건물 넷 + 적의 정화 장치·중계탑
  | 'nest'
  | 'den'
  | 'roost'
  | 'sac'
  | 'purifier'
  | 'relay';

export interface BuildingSpec {
  readonly name: string;
  /** 차지하는 칸 (가로 x 세로) */
  readonly width: number;
  readonly height: number;
  readonly mineral: number;
  /** 가스 값 (2맵부터) */
  readonly gas?: number;
  readonly buildSeconds: number;
  readonly maxHp: number;
  /** 다 지으면 보급(인구 상한)이 이만큼 는다 */
  readonly supply?: number;
  /**
   * 미네랄과 이 칸 거리(체비셰프) 미만으로 붙여 지을 수 없다 (스타처럼 본진 건물은 자원과 떨어져야 함).
   * 3 이면 사이에 두 칸이 비어 일꾼이 오갈 길이 생긴다.
   */
  readonly minResourceDistance?: number;
  /** 이 건물들이 다 지어져 있어야 지을 수 있다 */
  readonly requires?: readonly BuildingKind[];
  /** 가스 분출구 위에만 지을 수 있다 (정제소) */
  readonly onGeyser?: boolean;
  /** 결정 광맥 위에만 (결정 채굴기, 9맵부터) */
  readonly onCrystal?: boolean;
  /** 이 건물에서 뽑는 유닛 */
  readonly trains?: readonly TrainableKind[];
  /** 길을 막는 벽: 괴물은 돌아갈 수 있으면 돌아가고, 막혔을 때만 부순다 */
  readonly wall?: boolean;
  /** 이 건물이 서 있는 자리 위에 바로 올릴 수 있다 (강화벽 ← 간이벽) */
  readonly over?: BuildingKind;
  /** 보병을 이만큼 태운다 (벙커) */
  readonly holds?: number;
  /** 다 지으면 전력을 이만큼 준다 (발전기, 기획.md 4-1) */
  readonly power?: number;
  /** 다 지은 뒤 전력을 이만큼 쓴다. 모자라면 쓰는 건물이 절반 빠르기 (기획.md 4-1) */
  readonly powerUse?: number;
  /** 일꾼·사냥꾼이 캔 것을 내려놓는 곳 (사령부, 둥지) */
  readonly depot?: boolean;
}

export const BUILDINGS: Readonly<Record<BuildingKind, BuildingSpec>> = {
  barricade: { name: '간이벽', width: 1, height: 1, mineral: 10, buildSeconds: 4, maxHp: 150, wall: true },
  scrapTurret: { name: '간이 포탑', width: 1, height: 1, mineral: 75, buildSeconds: 20, maxHp: 150 },
  commandCenter: {
    name: '사령부',
    width: 3,
    height: 3,
    mineral: 250,
    buildSeconds: 60,
    maxHp: 1000,
    supply: 10,
    minResourceDistance: 3,
    trains: ['worker'],
    depot: true,
  },
  supplyDepot: {
    name: '보급고',
    width: 2,
    height: 2,
    mineral: 100,
    buildSeconds: 25,
    maxHp: 300,
    supply: 8,
    requires: ['commandCenter'],
  },
  barracks: {
    name: '병영',
    width: 3,
    height: 3,
    mineral: 150,
    buildSeconds: 45,
    maxHp: 800,
    requires: ['commandCenter'],
    trains: ['rifleman', 'assault', 'flamer', 'medic'],
  },
  turret: { name: '포탑', width: 2, height: 2, mineral: 100, buildSeconds: 25, maxHp: 300, requires: ['commandCenter'] },
  /** 테크 건물 (기획.md 6장). 다 지어야 병영에서 돌격병이 나온다 (2026-11-28 사용자 확정) */
  /** 가스 분출구 위에만 (기획.md 6장, 2맵부터) */
  refinery: { name: '정제소', width: 2, height: 2, mineral: 75, buildSeconds: 25, maxHp: 300, requires: ['commandCenter'], onGeyser: true },
  infantryLab: { name: '보병 연구소', width: 2, height: 2, mineral: 125, buildSeconds: 40, maxHp: 600, requires: ['barracks'] },
  /** 차량 단계 (기획.md 5-1·6장, 2026-12-21). 크기는 병영·연구소와 맞춤 */
  factory: {
    name: '공장',
    width: 3,
    height: 3,
    mineral: 200,
    gas: 100,
    buildSeconds: 60,
    maxHp: 1000,
    requires: ['barracks'],
    trains: ['scout', 'tank', 'walker', 'titan'],
  },
  vehicleLab: { name: '차량 연구소', width: 2, height: 2, mineral: 150, gas: 50, buildSeconds: 40, maxHp: 600, requires: ['factory'] },
  reinforcedWall: {
    name: '강화벽',
    width: 1,
    height: 1,
    mineral: 25,
    buildSeconds: 8,
    maxHp: 500,
    requires: ['barracks'],
    wall: true,
    over: 'barricade',
  },
  bunker: { name: '벙커', width: 2, height: 2, mineral: 100, buildSeconds: 30, maxHp: 400, requires: ['barracks'], holds: 4 },
  /**
   * 정찰탑 (12/24 사용자 요청: 넓은 시야를 가진 건물). 기획서 6장의 감지탑 값(75+가스 25, 체력 200, 20초, 시야 12칸, 밤에도 그대로).
   * 기획서는 발전기가 있어야 짓지만 전력은 5맵부터라 지금은 사령부만 있으면 된다. 크기 1칸은 임시
   */
  scoutTower: { name: '정찰탑', width: 1, height: 1, mineral: 75, gas: 25, buildSeconds: 20, maxHp: 200, requires: ['commandCenter'] },
  /** 전력 (기획.md 4-1·6장, 5맵부터). 크기 2x2 는 임시. 혹한 때 둘레가 따뜻하다 (12/24 사용자 확정, data/environment COLD) */
  generator: { name: '발전기', width: 2, height: 2, mineral: 100, gas: 25, buildSeconds: 30, maxHp: 300, requires: ['commandCenter'], power: 10 },
  /** 대공포 (기획.md 6장: 대공 12, 사거리 8, 전력 1). 크기는 포탑과 같은 2x2 */
  aaGun: { name: '대공포', width: 2, height: 2, mineral: 100, buildSeconds: 25, maxHp: 300, requires: ['generator'], powerUse: 1 },
  /** 비행장 (기획.md 6장: 150+100, 전력 2, 체력 900, 50초, 공장 필요, 12/24). 크기 3x3 은 임시. 전력이 모자라면 절반 빠르기로 뽑는다 */
  airfield: {
    name: '비행장',
    width: 3,
    height: 3,
    mineral: 150,
    gas: 100,
    buildSeconds: 50,
    maxHp: 900,
    requires: ['factory'],
    trains: ['fighter', 'bomber'],
    powerUse: 2,
  },
  /**
   * 결정 채굴기 (기획.md 4-1·6장, 9맵부터, 12/26): 결정 광맥 위에만, 일꾼 없이 30초마다 결정 5 (sim/crystal.ts). 150+100, 전력 3, 체력 400, 45초, 발전기 필요.
   * 크기는 광맥(2x2)에 맞춤. 전력이 모자라면 절반 빠르기
   */
  crystalExtractor: {
    name: '결정 채굴기',
    width: 2,
    height: 2,
    mineral: 150,
    gas: 100,
    buildSeconds: 45,
    maxHp: 400,
    requires: ['generator'],
    onCrystal: true,
    powerUse: 3,
  },
  /** 고등 연구소 (기획.md 6장: 150+150, 전력 3, 체력 700, 60초, 비행장 필요): 중장 보행기 조건 (12/26 사용자 결정으로 9맵에서 바로 엶). 크기는 다른 연구소와 같은 2x2 */
  advancedLab: { name: '고등 연구소', width: 2, height: 2, mineral: 150, gas: 150, buildSeconds: 60, maxHp: 700, requires: ['airfield'], powerUse: 3 },
  // ── 침략 모드 (2026-12-27, 값은 식량, 모두 임시) ──
  /** 둥지: 사령부 자리. 괴물을 낳고 사냥꾼이 나른 고기를 받는다 */
  nest: {
    name: '둥지',
    width: 3,
    height: 3,
    mineral: 300,
    buildSeconds: 60,
    maxHp: 1500,
    supply: 10,
    trains: ['brood', 'hunter', 'ram', 'spewer', 'burster', 'glider'],
    depot: true,
  },
  /** 진화 굴: 돌진형·침 뱉기·자폭형을 낳게 한다 */
  den: { name: '진화 굴', width: 2, height: 2, mineral: 150, buildSeconds: 40, maxHp: 600, requires: ['nest'] },
  /** 날개 굴: 비행형을 낳게 한다 */
  roost: { name: '날개 굴', width: 2, height: 2, mineral: 200, buildSeconds: 50, maxHp: 600, requires: ['den'] },
  /** 알주머니: 보급 자리 */
  sac: { name: '알주머니', width: 2, height: 2, mineral: 75, buildSeconds: 20, maxHp: 300, supply: 8, requires: ['nest'] },
  /** 적의 정화 장치: 처음부터 공사 중으로 서 있고, 다 되면 내가 진다 (sim/invader.ts). 부수면 이긴다 */
  purifier: { name: '정화 장치', width: 4, height: 4, mineral: 0, buildSeconds: 1, maxHp: 3000 },
  /** 적의 중계탑: 정화 장치에 힘을 보낸다. 부수면 완성이 늦어진다 */
  relay: { name: '중계탑', width: 2, height: 2, mineral: 100, buildSeconds: 25, maxHp: 500, requires: ['commandCenter'] },
};

/** 침략 모드에서 사냥꾼이 짓는 건물. 다른 판에서는 잠기고, 침략 모드에서는 이것 말고 모두 잠긴다 */
export const INVADER_BUILDINGS: readonly BuildingKind[] = ['nest', 'den', 'roost', 'sac'];
/** 아무 판에서도 내가 못 짓는 건물 (적 전용) */
export const ENEMY_ONLY_BUILDINGS: readonly BuildingKind[] = ['purifier', 'relay'];

/** 벙커에 탄 보병은 사거리가 이만큼 는다 (기획.md 6장) */
export const BUNKER_RANGE_BONUS = 1;

/**
 * 처음부터 열려 있지 않은 건물: 그 스테이지가 열어 줘야 짓는다.
 * 차량 단계는 기획서에서 2맵을 깬 보상·연구 포인트지만, 캠페인이 아직 없어 가스가 나오는 2맵부터 연다 (2026-12-21)
 */
export const STAGE_UNLOCKS: readonly BuildingKind[] = ['factory', 'vehicleLab', 'reinforcedWall', 'bunker', 'scoutTower'];

/** 5맵(전력 관문)이 여는 건물 (기획.md 7-2: 입장할 때 발전기·대공포) */
export const POWER_UNLOCKS: readonly BuildingKind[] = ['generator', 'aaGun'];

/** 6맵부터 여는 건물 (기획.md 7-2: 5맵을 깨면 비행장) */
export const AIR_UNLOCKS: readonly BuildingKind[] = ['airfield'];
/** 결정 단계: 9맵부터 (결정 채굴기, 고등 연구소) */
export const CRYSTAL_UNLOCKS: readonly BuildingKind[] = ['crystalExtractor', 'advancedLab'];

/** 보급 최대 (스타식) */
export const SUPPLY_MAX = 200;

/** 짓는 중 취소하면 낸 미네랄의 이만큼 돌려받는다 (스타처럼 75%, 2026-11-28) */
export const BUILD_CANCEL_REFUND = 0.75;

