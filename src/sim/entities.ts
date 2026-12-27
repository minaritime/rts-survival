import { BUILDINGS, type BuildingKind } from '../data/buildings.ts';
import { attackOf, SIEGE_ATTACK, type AttackSpec } from '../data/combat.ts';
import { CREATURES, type CreatureKind } from '../data/monsters.ts';
import { DEBRIS } from '../data/resources.ts';
import { HUNT } from '../data/invader.ts';
import { UNITS, type TrainableKind, type UnitKind } from '../data/units.ts';
import type { Point } from './grid.ts';

/** 누구 것인지: 나 / 거울 적 (섬멸형, 기획.md 8-2) */
export type Owner = 'player' | 'enemy';

/** 유닛이 지금 하라고 받은 일 */
export type Order =
  | { readonly type: 'idle' }
  | { readonly type: 'move'; readonly target: Point }
  | { readonly type: 'gather'; readonly nodeId: number }
  /** 다 지은 내 정제소에서 가스를 떠 나른다 (일꾼만) */
  | { readonly type: 'gatherGas'; readonly buildingId: number }
  | { readonly type: 'build'; readonly buildingId: number }
  /** 괴물 하나를 쫓아가 공격 */
  | { readonly type: 'attack'; readonly targetId: number }
  /** 공격하며 이동: 가는 길에 괴물을 만나면 싸우고, 다 잡으면 다시 간다 */
  | { readonly type: 'attackMove'; readonly target: Point }
  /** 위치 지키기 (스타의 Hold): 제자리에서 사거리 안 상대만 친다. 쫓아가지 않고 밀려나지도 않음 */
  | { readonly type: 'hold' }
  /** 다 지은 내 건물을 미네랄을 써서 고친다 */
  | { readonly type: 'repair'; readonly buildingId: number }
  /** 다친 내 차량을 미네랄을 써서 고친다 */
  | { readonly type: 'repairUnit'; readonly unitId: number }
  /** 벙커에 타러 간다 (보병만) */
  | { readonly type: 'board'; readonly buildingId: number }
  /** 사냥 (침략 모드 사냥꾼): 그 무리의 들짐승을 잡아 고기를 둥지로 나르기를 되풀이 (systems/hunt.ts) */
  | { readonly type: 'hunt'; readonly herd: number };

/**
 * 건물. (x, y) 는 왼쪽 위 칸, width x height 칸을 차지한다.
 * 놓는 순간 생기고(progress 0) 일꾼이 곁에서 지으면 progress 가 1 까지 오른다.
 */
export interface Building {
  readonly id: number;
  readonly kind: BuildingKind;
  readonly owner: Owner;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  hp: number;
  readonly maxHp: number;
  /** 0 ~ 1 */
  progress: number;
  complete: boolean;
  /** 생산 줄 (맨 앞이 지금 만드는 것) */
  trainQueue: TrainableKind[];
  /** 맨 앞 유닛을 얼마나 만들었는지 (0 ~ 1) */
  trainProgress: number;
  /** 맨 앞 유닛이 보급을 차지하고 만들기 시작했는지 (보급이 모자라면 시작 못 함) */
  trainStarted: boolean;
  /** 집결 지점: 나온 유닛이 갈 곳 (땅) 또는 캘 자원 */
  rally: Rally | null;
  /** 공격하는 건물(포탑)이 다시 쏘기까지 남은 초 */
  cooldown: number;
  /** 연구 중인 업그레이드 (한 건물에 하나씩). seconds = 지금까지 한 시간 */
  research: { readonly kind: UpgradeKind; readonly level: number; seconds: number } | null;
  /** 벙커에 탄 유닛 (world.units 에서는 빠져 있다. systems/bunker.ts) */
  readonly garrison: Unit[];
  /** 결정 채굴기가 다음 결정을 내기까지 쌓은 초 (sim/crystal.ts) */
  mineSeconds: number;
  /** 이 건물이 올라앉은 간이벽의 체력 (강화벽). 짓다 취소하면 되돌려 놓는다. 아니면 null */
  replacedHp: number | null;
}

export type Rally = { readonly kind: 'point'; readonly x: number; readonly y: number } | { readonly kind: 'node'; readonly nodeId: number };

/** 지을 때 체력은 10% 에서 시작해 진행률만큼 찬다 (스타식) */
export const BUILD_START_HP_RATIO = 0.1;

export function createBuilding(id: number, kind: BuildingKind, at: Point, owner: Owner = 'player'): Building {
  const spec = BUILDINGS[kind];
  return {
    id,
    kind,
    owner,
    x: at.x,
    y: at.y,
    width: spec.width,
    height: spec.height,
    hp: Math.round(spec.maxHp * BUILD_START_HP_RATIO),
    maxHp: spec.maxHp,
    progress: 0,
    complete: false,
    trainQueue: [],
    trainProgress: 0,
    trainStarted: false,
    rally: null,
    cooldown: 0,
    research: null,
    garrison: [],
    mineSeconds: 0,
    replacedHp: null,
  };
}

export type { UnitKind } from '../data/units.ts';
import type { UpgradeKind } from '../data/upgrades.ts';

/**
 * 움직이는 것. 위치는 칸 좌표(정수 = 칸 한가운데)를 소수로 가진다.
 * prevX/prevY 는 직전 틱 위치 (화면이 틱 사이를 부드럽게 그리는 데 씀).
 */
export interface Unit {
  readonly id: number;
  readonly kind: UnitKind;
  readonly owner: Owner;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  hp: number;
  readonly maxHp: number;
  order: Order;
  /** 남은 경로 (다음에 밟을 칸부터) */
  path: Point[];
  /** 채집 같은 작업이 얼마나 진행됐는지 (초) */
  workSeconds: number;
  /** Shift 로 예약한 명령 (최대 ORDER_QUEUE_MAX). 지금 일이 끝나면 차례로 (orderQueue.ts) */
  orderQueue: Order[];
  /** 일꾼이 들고 있는 양 (사령부에 내려놓으면 0) */
  carry: number;
  /** 들고 있는 것: 미네랄(침략 모드 사냥꾼이면 고기) 또는 가스 */
  carryKind: 'mineral' | 'gas';
  /** 다시 쏘기까지 남은 초 */
  cooldown: number;
  /**
   * 스스로 붙은 싸움 상대 (가만히 있다가 알아챈 괴물, 공격하며 이동 중 만난 괴물).
   * 명령으로 정한 상대는 order.attack 에 있다
   */
  engageId: number | null;
  /** 쫓아갈 길이 없던 상대와 그 상대를 다시 노려 볼 틱 (그전까지는 알아채지 않음) */
  unreachableId: number | null;
  unreachableUntil: number;
  /** 걷는데 못 나아간 시간·잠깐 겹쳐 지나가는 시간 (초, spacing.ts) */
  blockedSeconds: number;
  ghostSeconds: number;
  /** 나를(또는 둘레의 무리를) 때린 내 유닛·포탑과 그것을 잊을 틱 (provoke.ts, 적 쪽만 씀) */
  provokedBy: number | null;
  provokedUntil: number;
  /** 포격 전차: 고정 모드인지, 모드를 바꾸는 중이면 남은 초 (아니면 0) (systems/siege.ts) */
  sieged: boolean;
  shiftSeconds: number;
  /** 비행 유닛이 폭풍에 내려앉아 있는지 (sim/storm.ts) */
  landed: boolean;
}

/** debris = 잔해 (일꾼이 뒤지면 미네랄이 한 번에 들어옴), carcass = 들짐승 고기 (침략 모드 사냥꾼이 뜯어 나름) */
export type NodeKind = 'mineral' | 'debris' | 'carcass';

/** 채집할 수 있는 것. 칸 하나를 차지하고 그 칸은 지나갈 수 없다. */
export interface ResourceNode {
  readonly id: number;
  readonly kind: NodeKind;
  readonly x: number;
  readonly y: number;
  /** 남은 양. 미네랄은 고갈이 없어서 Infinity */
  amount: number;
}

function createUnitWith(id: number, kind: UnitKind, at: Point, maxHp: number, owner: Owner = 'player'): Unit {
  return {
    id,
    kind,
    owner,
    x: at.x,
    y: at.y,
    prevX: at.x,
    prevY: at.y,
    hp: maxHp,
    maxHp,
    order: { type: 'idle' },
    path: [],
    workSeconds: 0,
    orderQueue: [],
    carry: 0,
    carryKind: 'mineral',
    cooldown: 0,
    engageId: null,
    unreachableId: null,
    unreachableUntil: 0,
    blockedSeconds: 0,
    ghostSeconds: 0,
    provokedBy: null,
    provokedUntil: 0,
    sieged: false,
    shiftSeconds: 0,
    landed: false,
  };
}

/** 건물에서 뽑은 유닛 */
export function createTrainedUnit(id: number, kind: TrainableKind, at: Point, owner: Owner = 'player'): Unit {
  return createUnitWith(id, kind, at, UNITS[kind].maxHp, owner);
}

/** 이 유닛이 지금 쓰는 공격 (고정 모드 전차는 다르다). 공격이 없으면 undefined */
export function weaponOf(unit: Unit): AttackSpec | undefined {
  return unit.sieged ? SIEGE_ATTACK : attackOf(unit.kind);
}

/** 땅에 박혀 움직일 수 없는지: 고정 모드이거나 모드를 바꾸는 중인 전차 */
export function isRooted(unit: Unit): boolean {
  return unit.sieged || unit.shiftSeconds > 0;
}

/** 건물을 지을 수 있는 유닛 */
export function canBuild(unit: Unit): boolean {
  return unit.kind === 'worker' || unit.kind === 'hunter';
}

/** 채집 중(미네랄·가스). 유닛끼리·괴물과 밀어내기에서 빠진다 (스타처럼, 채집이 느려지지 않게) */
export function isHarvesting(unit: Unit): boolean {
  return unit.order.type === 'gather' || unit.order.type === 'gatherGas' || (unit.order.type === 'hunt' && unit.carry > 0);
}

/** 이 자원을 캘 수 있는지: 일꾼만 (미네랄은 사령부로 나르고, 잔해는 뒤지면 바로 들어옴) */
export function canGather(unit: Unit, kind: NodeKind): boolean {
  return kind === 'carcass' ? unit.kind === 'hunter' : unit.kind === 'worker';
}

/**
 * 괴물. 내 유닛과 달리 칸을 막지 않고 서로 겹쳐 지나간다.
 * 위치는 칸 좌표(소수). targetId 는 지금 노리는 내 유닛·건물.
 */
export interface Creature {
  readonly id: number;
  readonly kind: CreatureKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  hp: number;
  readonly maxHp: number;
  /** 강해진 배율 (체력·공격). 뒤 공격일수록 크다 (waves.ts). 보통 1 */
  readonly power: number;
  path: Point[];
  targetId: number | null;
  cooldown: number;
  /** 다음에 길을 다시 찾는 시각 (초) */
  repathAt: number;
  /** 걷는데 못 나아간 시간·잠깐 겹쳐 지나가는 시간 (초, spacing.ts) */
  blockedSeconds: number;
  ghostSeconds: number;
  /** 나를(또는 둘레의 무리를) 때린 내 유닛·포탑과 그것을 잊을 틱 (provoke.ts, 적 쪽만 씀) */
  provokedBy: number | null;
  provokedUntil: number;
  /** 스스로 터져 죽었는지 (자폭형). 잡은 괴물 수에 안 센다 */
  spent: boolean;
  /** 지키는 자리 (13맵 신전 우두머리). 떠도는 괴물은 null */
  readonly home: Point | null;
  /** 들짐승이면 그 무리 번호 (침략 모드, world.invader.herds), 아니면 null */
  readonly herd: number | null;
}

export function createCreature(id: number, kind: CreatureKind, at: Point, power = 1, home: Point | null = null, herd: number | null = null): Creature {
  const spec = CREATURES[kind];
  return {
    id,
    kind,
    x: at.x,
    y: at.y,
    prevX: at.x,
    prevY: at.y,
    hp: Math.round(spec.maxHp * power),
    maxHp: Math.round(spec.maxHp * power),
    power,
    path: [],
    targetId: null,
    cooldown: 0,
    repathAt: 0,
    blockedSeconds: 0,
    ghostSeconds: 0,
    provokedBy: null,
    provokedUntil: 0,
    spent: false,
    home,
    herd,
  };
}

const START_AMOUNT: Readonly<Record<NodeKind, number>> = {
  mineral: Infinity,
  debris: DEBRIS.mineral,
  carcass: HUNT.meatPerCarcass,
};

export function createNode(id: number, kind: NodeKind, at: Point): ResourceNode {
  return { id, kind, x: at.x, y: at.y, amount: START_AMOUNT[kind] };
}

/** 하던 일을 그만두고 선다 */
export function goIdle(unit: Unit): void {
  unit.order = { type: 'idle' };
  unit.engageId = null;
  unit.path = [];
  unit.workSeconds = 0;
}

/** 유닛이 서 있는 칸 */
export function unitTile(unit: Unit): Point {
  return { x: Math.round(unit.x), y: Math.round(unit.y) };
}

/** 두 칸이 8방향으로 맞닿아 있는지 (같은 칸은 아님) */
export function isTouching(a: Point, b: Point): boolean {
  const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  return d === 1;
}
