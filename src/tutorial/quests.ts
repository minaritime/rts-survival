import type { BuildingKind } from '../data/buildings.ts';
import { TUTORIAL_RULES } from '../data/tutorial.ts';
import type { UnitKind } from '../data/units.ts';
import type { NodeKind, ResourceNode } from '../sim/entities.ts';
import type { Stats, World } from '../sim/world.ts';

/**
 * 1맵 튜토리얼: 왼쪽 위 "목표" 칸에 할 일을 하나씩 보여 주고, 대상에 화살표를 띄운다.
 * Phaser 를 모르는 순수 함수라 테스트로 확인한다. 화면은 viewTutorial 결과를 그리기만 한다.
 * 2026-12-23 스타식으로 바뀜: 사령부와 일꾼 4기로 시작해 일꾼 다루기부터 배운다.
 */

/** 튜토리얼이 판정에 쓰는 것. 화면 쪽 상태(선택, 카메라 이동)도 함께 받는다 */
export interface TutorialInput {
  world: World;
  selectedIds: ReadonlySet<number>;
  /** 게임 시작부터 카메라가 움직인 거리 합 (칸) */
  cameraTravelTiles: number;
}

export type QuestTarget =
  | { readonly kind: 'unit'; readonly id: number }
  | { readonly kind: 'tile'; readonly x: number; readonly y: number }
  | { readonly kind: 'minimap' }
  | null;

/** 목표가 시작될 때의 기록. "목표가 시작된 뒤에 해낸 것"만 세려고 둔다 */
interface Baseline {
  readonly stats: Readonly<Stats>;
  readonly cameraTravelTiles: number;
}

interface Quest {
  readonly id: string;
  readonly title: string;
  /** 설명. 진행률처럼 바뀌는 값을 넣을 때는 함수 */
  readonly detail: string | ((input: TutorialInput) => string);
  /** 이 목표가 시작될 때 한 번 (튜토리얼 보급 등) */
  readonly onStart?: (input: TutorialInput) => void;
  isDone(input: TutorialInput, base: Baseline): boolean;
  target(input: TutorialInput): QuestTarget;
}

const commandCenters = (world: World) => world.buildings.filter((b) => b.kind === 'commandCenter' && b.owner === 'player');

const unitsOf = (world: World, kind: UnitKind) => world.units.filter((u) => u.kind === kind && u.hp > 0 && u.owner === 'player').length;

/** 그 건물(첫 번째) 한가운데 칸 */
function buildingTarget(world: World, kind: BuildingKind): QuestTarget {
  const b = world.buildings.find((x) => x.kind === kind && x.owner === 'player');
  return b ? { kind: 'tile', x: b.x + Math.floor(b.width / 2), y: b.y + Math.floor(b.height / 2) } : null;
}

/** 지도 둘러보기 목표: 카메라가 이만큼(칸) 움직이면 완료 */
const CAMERA_TRAVEL_GOAL = 12;
/** 목표를 해낸 뒤 "완료" 를 보여 주는 시간 */
export const COMPLETE_SHOW_MS = 1500;
/** 마지막 안내를 보여 주는 시간 */
export const FINAL_SHOW_MS = 6000;

/** 첫 사령부 한가운데에서 가장 가까운 그 자원 */
function nearestNode(world: World, kind: NodeKind): QuestTarget {
  const cc = commandCenters(world)[0];
  if (!cc) return null;
  const c = { x: cc.x + 1, y: cc.y + 1 };
  let best: ResourceNode | undefined;
  let bestDist = Infinity;
  for (const n of world.nodes) {
    if (n.kind !== kind || n.amount <= 0) continue;
    const d = Math.hypot(n.x - c.x, n.y - c.y);
    if (d < bestDist) {
      best = n;
      bestDist = d;
    }
  }
  return best ? { kind: 'tile', x: best.x, y: best.y } : null;
}

const myWorkers = (world: World) => world.units.filter((u) => u.kind === 'worker' && u.hp > 0 && u.owner === 'player');

export const QUESTS: readonly Quest[] = [
  {
    id: 'select',
    title: '일꾼을 선택하세요',
    detail: '일꾼을 왼쪽 클릭합니다.\n왼쪽 버튼을 누른 채 끌면 여럿을 한꺼번에 고릅니다',
    isDone: (input) => myWorkers(input.world).some((u) => input.selectedIds.has(u.id)),
    target: (input) => {
      const w = myWorkers(input.world)[0];
      return w ? { kind: 'unit', id: w.id } : null;
    },
  },
  {
    id: 'mineral',
    title: '미네랄을 나르세요',
    detail: '일꾼을 고른 채 빛나는 결정을 오른쪽 클릭합니다.\n일꾼은 캔 미네랄을 사령부까지 들고 와야 들어옵니다',
    isDone: (input, base) => input.world.stats.workerMineral > base.stats.workerMineral,
    target: (input) => nearestNode(input.world, 'mineral'),
  },
  {
    id: 'debris',
    title: '잔해를 뒤지세요',
    detail: '일꾼으로 잔해를 오른쪽 클릭하면 미네랄이 한 번에 들어옵니다',
    isDone: (input, base) => input.world.stats.debrisLooted > base.stats.debrisLooted,
    target: (input) => nearestNode(input.world, 'debris'),
  },
  {
    id: 'camera',
    title: '지도를 둘러보세요',
    detail: '마우스를 화면 끝에 대거나 방향키를 누릅니다.\n왼쪽 아래 작은 지도를 클릭해도 됩니다',
    isDone: (input, base) => input.cameraTravelTiles - base.cameraTravelTiles >= CAMERA_TRAVEL_GOAL,
    target: () => ({ kind: 'minimap' }),
  },
  {
    id: 'train-worker',
    title: '일꾼을 뽑으세요',
    detail: '사령부를 클릭하고 아래 명령 칸의 일꾼(S)을 누릅니다.\n튜토리얼 보급으로 미네랄을 받았습니다',
    // 미네랄을 모으느라 기다리지 않게 넉넉히 준다 (튜토리얼은 빠르게)
    onStart: (input) => {
      input.world.stock.mineral += TUTORIAL_RULES.chapterTwoMineral;
    },
    isDone: (input, base) => input.world.stats.unitsTrained > base.stats.unitsTrained,
    target: (input) => buildingTarget(input.world, 'commandCenter'),
  },
  {
    id: 'build-barracks',
    title: '병영을 지으세요',
    detail: '일꾼을 고르고 명령 칸의 병영(B)을 누른 뒤\n화살표가 가리키는 빈 땅을 클릭합니다',
    isDone: (input) => input.world.buildings.some((b) => b.kind === 'barracks' && b.complete && b.owner === 'player'),
    target: (input) => {
      const b = input.world.buildings.find((x) => x.kind === 'barracks' && x.owner === 'player');
      if (b) return { kind: 'tile', x: b.x + 1, y: b.y + 1 };
      const cc = commandCenters(input.world)[0];
      return cc ? { kind: 'tile', x: cc.x + 5, y: cc.y + 1 } : null;
    },
  },
  {
    id: 'train-rifleman',
    title: '소총병을 뽑으세요',
    detail: '병영을 클릭하고 명령 칸의 소총병(A)을 누릅니다.\n여럿을 뽑으면 끌어서 한꺼번에 고를 수 있습니다',
    isDone: (input) => unitsOf(input.world, 'rifleman') > 0,
    target: (input) => buildingTarget(input.world, 'barracks'),
  },
];

const FINAL = {
  title: '튜토리얼 완료',
  detail: '이제 1스테이지를 시작할 수 있습니다',
} as const;

export interface TutorialState {
  readonly index: number;
  readonly baseline: Baseline;
  /** 지금 목표를 해낸 시각. 아직이면 null */
  readonly doneAtMs: number | null;
  /** 모든 목표를 마친 시각. 아직이면 null */
  readonly finishedAtMs: number | null;
}

function snapshot(input: TutorialInput): Baseline {
  return {
    stats: { ...input.world.stats },
    cameraTravelTiles: input.cameraTravelTiles,
  };
}

export function startTutorial(input: TutorialInput): TutorialState {
  return { index: 0, baseline: snapshot(input), doneAtMs: null, finishedAtMs: null };
}

/** 매 프레임: 지금 목표를 해냈는지 보고, 완료 표시가 끝나면 다음 목표로. 새 상태를 돌려준다 */
export function stepTutorial(state: TutorialState, input: TutorialInput, nowMs: number): TutorialState {
  if (state.finishedAtMs !== null) return state;
  const quest = QUESTS[state.index];
  if (!quest) return { ...state, finishedAtMs: nowMs };

  if (state.doneAtMs === null) {
    return quest.isDone(input, state.baseline) ? { ...state, doneAtMs: nowMs } : state;
  }
  if (nowMs - state.doneAtMs < COMPLETE_SHOW_MS) return state;

  const next = state.index + 1;
  if (next >= QUESTS.length) return { ...state, index: next, doneAtMs: null, finishedAtMs: nowMs };
  QUESTS[next]!.onStart?.(input);
  return { index: next, baseline: snapshot(input), doneAtMs: null, finishedAtMs: null };
}

export interface QuestView {
  readonly index: number;
  readonly total: number;
  readonly title: string;
  readonly detail: string;
  readonly done: boolean;
  readonly target: QuestTarget;
}

/** 목표 칸에 보여 줄 것. 튜토리얼이 끝나고 마지막 안내도 지나면 null */
export function viewTutorial(state: TutorialState, input: TutorialInput, nowMs: number): QuestView | null {
  if (state.finishedAtMs !== null) {
    if (nowMs - state.finishedAtMs >= FINAL_SHOW_MS) return null;
    return { index: QUESTS.length, total: QUESTS.length, ...FINAL, done: true, target: null };
  }
  const quest = QUESTS[state.index]!;
  const done = state.doneAtMs !== null;
  return {
    index: state.index,
    total: QUESTS.length,
    title: quest.title,
    detail: typeof quest.detail === 'function' ? quest.detail(input) : quest.detail,
    done,
    target: done ? null : quest.target(input),
  };
}
