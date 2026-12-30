import { BUILDINGS, SUPPLY_MAX, type BuildingKind } from '../data/buildings.ts';
import type { FinaleState } from './finale.ts';
import { TICKS_PER_SECOND, TICK_SECONDS } from '../data/constants.ts';
import { batchSupply, UNITS, type TrainableKind } from '../data/units.ts';
import { START } from '../data/resources.ts';
import { STAGE1_WAVES, type WavePlan } from '../data/monsters.ts';
import { ENEMY } from '../data/enemy.ts';
import {
  createNode,
  type Building,
  type Creature,
  type NodeKind,
  type Owner,
  type ResourceNode,
  type Unit,
} from './entities.ts';
import { stepCreatures } from './systems/creatures.ts';
import { removeDead, stepTurrets } from './systems/combat.ts';
import { pickDirections, stepWaves } from './systems/waves.ts';
import { inBounds, isPassable, tileIndex, type Point } from './grid.ts';
import type { MapDef } from './mapLoader.ts';
import { stepProduction } from './systems/production.ts';
import { stepResearch } from './research.ts';
import { UPGRADE_KINDS, type UpgradeKind } from '../data/upgrades.ts';
import { stepNight, type NightState } from './night.ts';
import { stepFlood, type FloodState } from './flood.ts';
import { stepCold, type ColdState } from './cold.ts';
import { stepStorm, type StormState } from './storm.ts';
import { stepDrought, type DroughtState } from './drought.ts';
import { stepMeteors, type MeteorState } from './meteor.ts';
import { stepCrystal } from './crystal.ts';
import { stepVision, type Vision } from './vision.ts';
import { stepUnits } from './systems/units.ts';
import { stepBunkers } from './systems/bunker.ts';
import { setupEnemy, stepEnemyAi } from './ai/enemyAi.ts';
import { setupPlayerBase } from './startBase.ts';
import type { EnemyPlan } from '../maps/map3.ts';
import type { InvaderPlan } from '../data/invader.ts';
import { createInvaderState, setupInvader, stepInvader, type InvaderState } from './invader.ts';

export type Outcome = 'playing' | 'defeat' | 'victory';

export interface Stock {
  mineral: number;
  /** 가스 (2맵부터, 정제소) */
  gas: number;
  /** 결정 (9맵부터, 결정 채굴기) */
  crystal: number;
}

/** 한 판 동안 쌓이는 기록. 튜토리얼 목표·추가 목표 판정에 쓴다 */
export interface Stats {
  /** 미네랄 덩어리에서 캔 양 (잔해에서 얻은 것은 빼고) */
  mineralMined: number;
  /** 뒤진 잔해 수 */
  debrisLooted: number;
  /** 다 지은 건물 수 */
  buildingsCompleted: number;
  /** 일꾼이 사령부에 날라 온 미네랄 */
  workerMineral: number;
  /** 건물에서 뽑은 유닛 수 */
  unitsTrained: number;
  /** 잡은 괴물 수 */
  monstersKilled: number;
  /** 잃은 내 유닛 수 */
  unitsLost: number;
  /** 부서진 내 건물 수 */
  buildingsLost: number;
  /** 잡은 적 유닛 수 (섬멸형) */
  enemyUnitsKilled: number;
  /** 부순 적 건물 수 (섬멸형) */
  enemyBuildingsDestroyed: number;
}

/** 거울 적 (섬멸형). 머리(ai/enemyAi.ts)가 쓰는 상태 */
export interface EnemyState {
  readonly plan: EnemyPlan;
  readonly stock: Stock;
  /** 다음에 생각하는 시각 (초) */
  nextThinkAt: number;
  /** 건설 순서에서 다음 차례 */
  buildIndex: number;
  /** 지금 차례를 짓기 시작하려고 기다린 시각 (오래 못 지으면 건너뜀) */
  stepWaitSince: number | null;
  /** 다음 공격 규모: 집 병력 힘이 이만큼 모이면 간다 (data/enemy.ts ENEMY_ATTACK) */
  waveSize: number;
  /** 수비 병력: 공격에 안 보내고 집에 남겨 두는 힘 (남는 미네랄로 는다, data/enemy.ts ENEMY_SURPLUS) */
  guardSize: number;
  /** 공격대가 찾아갈 곳(지도에서 아는 곳) 차례 */
  scoutIndex: number;
  /** 내 비행 유닛을 자기 시야에서 본 적이 있는지 (보면 발전기·대공포를 짓는다, enemyAi.planAntiAir) */
  sawAir: boolean;
  /** 이 시각이 지나면 최소 병력만 돼도 간다 */
  patienceUntil: number;
  /** 공격 중이면 출발할 때 병력 수, 아니면 0 */
  attackSize: number;
  /** 지금 공격에 나간 유닛 id (비었으면 모으는 중) */
  attackers: number[];
  /** 이 시각부터 공격을 보낼 수 있다 (첫 공격 시각, 물러난 뒤에는 다시 모으는 시간) */
  nextAttackAt: number;
  /** 보낸 공격 수 */
  attacksLaunched: number;
  /** 이 시각부터 확장을 시도한다 */
  nextExpandAt: number;
  /** 마지막으로 내 쪽에게 맞은 일 (맞으면 늘 반응한다, 2026-12-03 사용자 요청). 맞은 것의 자리 */
  lastHit: EnemyHit | null;
}

/** 적이 맞은 일: 맞은 자리, 때린 내 유닛·건물 id, 맞은 시각(초) */
export interface EnemyHit {
  readonly x: number;
  readonly y: number;
  readonly attackerId: number;
  readonly second: number;
  /** 괴물에게 맞은 것인지 (혼합형) */
  readonly byMonster: boolean;
}

/** 판의 목표: 생존형(시간 버티기) / 섬멸형(적 건물 전부 부수기) / 침략(적 정화 장치 부수기, sim/invader.ts) */
export type Objective = 'survive' | 'annihilate' | 'invade';

/** 괴물 입구 방향 (map.features.entrances 의 키) */
export type Direction = 'north' | 'east' | 'west';

/** 생존형 괴물 공격 일정 (data/monsters.ts WAVES) */
export interface WaveState {
  /** 꺼져 있으면 공격이 오지 않는다 (튜토리얼·테스트). 화면 쪽이 1스테이지에서 켠다 */
  enabled: boolean;
  /** 다음 공격이 몇 번째인지 (1부터) */
  number: number;
  /** 다음 공격 시각 (초) */
  nextAt: number;
  /** 지난 공격 시각 (아직 없으면 0 = 판 시작). 다음 공격까지 막대에 씀 */
  lastAt: number;
  /** 다음 공격이 오는 방향 (30초 전에 알린다) */
  /** 다음 공격이 올 방향들 (뒤로 갈수록 여러 방향에서 한꺼번에) */
  directions: readonly Direction[];
  /** 생존형: 이 시각(초)까지 버티면 그 판의 장치가 완성되어 승리 (sim/finale.ts). null 이면 끝없음 */
  surviveSeconds: number | null;
  /** 이 스테이지의 공격 일정 (waves.startWaves 가 맞춤) */
  plan: WavePlan;
}

/** 화면에 잠깐 그리는 공격 (총알 선·근접 타격). 규칙에는 영향 없음 */
export interface Shot {
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly tick: number;
  /** 근접 공격(괴물·일꾼)이면 true */
  readonly melee: boolean;
  /** 화염(화염병) / 치료(치료병) / 침(침 뱉기) / 포탄(고정 전차). 없으면 총알·근접 */
  readonly kind?: 'flame' | 'heal' | 'spit' | 'shell';
}

/** 공격 표시를 남기는 틱: 보통 0.2초, 포탄 폭발은 0.5초 (3초에 한 번이라 짧으면 놓침) */
export function shotTicks(s: Shot): number {
  return s.kind === 'shell' ? 10 : 4;
}

/** 내 유닛·건물·연구가 끝남 (화면이 미니맵에 잠깐 알림) */
export type Notice = NoticeSubject & {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly tick: number;
};

/** 무엇이 끝났는지 */
export type NoticeSubject =
  | { readonly kind: 'unit'; readonly what: TrainableKind }
  | { readonly kind: 'building'; readonly what: BuildingKind }
  | { readonly kind: 'research'; readonly what: UpgradeKind };

/** 알림을 들고 있는 틱 수 (화면이 읽어 갈 때까지만) */
const NOTICE_TICKS = TICKS_PER_SECOND * 5;

/** 끝났다고 알린다. 내 것만 (적이 무엇을 만드는지는 모른다) */
export function notify(world: World, b: Building, subject: NoticeSubject): void {
  if (b.owner !== 'player') return;
  world.noticeCount += 1;
  world.notices.push({ ...subject, id: world.noticeCount, x: b.x + (b.width - 1) / 2, y: b.y + (b.height - 1) / 2, tick: world.tick });
}

/**
 * 한 판의 전체 상태.
 * 규칙은 틱마다 이 객체를 직접 고친다 (유닛 수백 기를 매 틱 복사하지 않기 위해).
 * 화면(view)은 읽기만 한다.
 */
export interface World {
  tick: number;
  readonly map: MapDef;
  readonly units: Unit[];
  /** 괴물 */
  readonly creatures: Creature[];
  readonly nodes: ResourceNode[];
  readonly buildings: Building[];
  readonly stock: Stock;
  readonly stats: Stats;
  outcome: Outcome;
  /** 튜토리얼 동안 켜짐: 짓기·채집이 빨라진다 (data/tutorial.ts). 튜토리얼이 끝나면 화면 쪽이 끈다 */
  tutorialRules: boolean;
  /** 이 판에서 아직 못 짓는 건물 (data/buildings STAGE_UNLOCKS 중 스테이지가 안 연 것). 화면 쪽이 정한다 */
  lockedBuildings: ReadonlySet<BuildingKind>;
  /** 이 판에서 못 하는 연구 (스테이지 전용 연구 중 이 판이 안 연 것). 화면 쪽이 정한다. 나와 거울 적 모두 */
  lockedUpgrades: ReadonlySet<UpgradeKind>;
  /** 이 판에서 내가 못 뽑는 유닛 (최종 유닛 등, 화면 쪽이 정한다). 적은 상관없음 */
  lockedUnits: ReadonlySet<TrainableKind>;
  /** 내 시야·안개 (vision.ts). 꺼져 있으면 null = 다 보임 (튜토리얼·테스트) */
  vision: Vision | null;
  /** 밤 위협 (night.ts). 없는 스테이지는 null */
  night: NightState | null;
  /** 물 차오름 위협 (flood.ts). 없는 스테이지는 null */
  flood: FloodState | null;
  /** 혹한 위협 (cold.ts). 없는 스테이지는 null */
  cold: ColdState | null;
  /** 폭풍 위협 (storm.ts). 없는 스테이지는 null */
  storm: StormState | null;
  /** 가뭄 위협 (drought.ts). 없는 스테이지는 null */
  drought: DroughtState | null;
  /** 운석 위협 (meteor.ts). 없는 스테이지는 null */
  meteor: MeteorState | null;
  /** 생존형 끝 연출 (버텼을 때 그 판의 장치, sim/finale.ts). 아직이면 null */
  finale: FinaleState | null;
  /** 침략 모드 상태 (sim/invader.ts). 다른 판은 null */
  readonly invader: InvaderState | null;
  /** 여울 칸 (tileIndex). 물이 차면 막히고, 늘 짓지 못한다 */
  readonly fords: ReadonlySet<number>;
  readonly waves: WaveState;
  readonly objective: Objective;
  /** 거울 적. 생존형 맵에서는 null */
  readonly enemy: EnemyState | null;
  /** 시드 고정 난수 상태 (random.ts) */
  rngState: number;
  /** 최근 몇 틱의 공격 (화면 효과용) */
  shots: Shot[];
  /** 최근에 끝난 것 (화면 알림용)과 지금까지 알린 수 */
  notices: Notice[];
  noticeCount: number;
  /** 자원·건물이 막고 있는 칸 (tileIndex). 지형 절벽은 map.grid 가 따로 막음 */
  readonly occupied: Set<number>;
  /** 편마다 다 마친 업그레이드 단계 (0 = 안 함) */
  readonly upgrades: Record<Owner, Record<UpgradeKind, number>>;
  nextId: number;
}

function addNodes(world: World, kind: NodeKind, points: readonly Point[]): void {
  for (const p of points) {
    world.nodes.push(createNode(world.nextId++, kind, p));
    world.occupied.add(tileIndex(world.map.grid, p.x, p.y));
  }
}

function noUpgrades(): Record<UpgradeKind, number> {
  return Object.fromEntries(UPGRADE_KINDS.map((k) => [k, 0])) as Record<UpgradeKind, number>;
}

/**
 * startBase = false 면 시작 사령부·일꾼 없이 (규칙 테스트가 필요한 것만 직접 놓을 때).
 * invader 를 주면 침략 모드: 사령부 대신 둥지와 사냥꾼으로 시작하고 적의 정화 장치·들짐승을 둔다
 */
export function createWorld(map: MapDef, seed = 1, enemyPlan: EnemyPlan | null = null, startBase = true, invader: InvaderPlan | null = null): World {
  const world: World = {
    tick: 0,
    map,
    units: [],
    creatures: [],
    nodes: [],
    buildings: [],
    stock: { mineral: START.mineral, gas: 0, crystal: 0 },
    stats: {
      mineralMined: 0,
      debrisLooted: 0,
      buildingsCompleted: 0,
      workerMineral: 0,
      unitsTrained: 0,
      monstersKilled: 0,
      unitsLost: 0,
      buildingsLost: 0,
      enemyUnitsKilled: 0,
      enemyBuildingsDestroyed: 0,
    },
    outcome: 'playing',
    tutorialRules: false,
    lockedBuildings: new Set(),
    lockedUpgrades: new Set(),
    lockedUnits: new Set(),
    vision: null,
    night: null,
    flood: null,
    cold: null,
    storm: null,
    drought: null,
    meteor: null,
    fords: new Set(map.features.fords.map((p) => tileIndex(map.grid, p.x, p.y))),
    waves: { enabled: false, number: 1, nextAt: STAGE1_WAVES.firstSeconds, lastAt: 0, directions: ['north'], surviveSeconds: null, plan: STAGE1_WAVES },
    finale: null,
    invader: invader ? createInvaderState(invader) : null,
    objective: invader ? 'invade' : enemyPlan ? 'annihilate' : 'survive',
    enemy: enemyPlan ? createEnemyState(enemyPlan) : null,
    rngState: seed,
    shots: [],
    notices: [],
    noticeCount: 0,
    occupied: new Set(siteTiles(map).map((p) => tileIndex(map.grid, p.x, p.y))),
    upgrades: { player: noUpgrades(), enemy: noUpgrades() },
    nextId: 1,
  };
  addNodes(world, 'mineral', map.features.minerals);
  addNodes(world, 'debris', map.features.debris);
  if (entranceDirections(world).length > 0) world.waves.directions = pickDirections(world, 1);
  if (enemyPlan) setupEnemy(world, enemyPlan);
  if (invader) setupInvader(world, startBase);
  else if (startBase) setupPlayerBase(world);
  return world;
}

function createEnemyState(plan: EnemyPlan): EnemyState {
  return {
    plan,
    stock: { mineral: ENEMY.startMineral, gas: 0, crystal: 0 },
    nextThinkAt: 0,
    buildIndex: 0,
    stepWaitSince: null,
    // 공격·확장 시각과 공격 규모는 setupEnemy 가 시드 난수로 정한다
    waveSize: Infinity,
    guardSize: 0,
    scoutIndex: 0,
    sawAir: false,
    patienceUntil: Infinity,
    attackSize: 0,
    attackers: [],
    nextAttackAt: Infinity,
    attacksLaunched: 0,
    nextExpandAt: Infinity,
    lastHit: null,
  };
}

/** 그 편의 자원 (내 것은 world.stock) */
export function stockOf(world: World, owner: Owner): Stock {
  if (owner === 'player') return world.stock;
  if (!world.enemy) throw new Error('적이 없는 판');
  return world.enemy.stock;
}

/** 이 지도에 괴물 입구가 있는 방향 */
export function entranceDirections(world: World): Direction[] {
  const e = world.map.features.entrances;
  return (['north', 'east', 'west'] as const).filter((d) => e[d].length > 0);
}

/** 유닛이 이 칸을 밟을 수 있는지 (지형 + 자원·건물) */
export function isWalkable(world: World, x: number, y: number): boolean {
  if (!isPassable(world.map.grid, x, y)) return false;
  const i = tileIndex(world.map.grid, x, y);
  return !world.occupied.has(i) && !(world.flood?.active === true && world.fords.has(i));
}

/** 여울 칸인지 (물이 찼든 말랐든) */
export function isFord(world: World, x: number, y: number): boolean {
  return inBounds(world.map.grid, x, y) && world.fords.has(tileIndex(world.map.grid, x, y));
}

/**
 * breaker 편이 부수고 지나갈 수 있는 자기 관문벽 (2026-12-03 사용자 요청: 적 고원 입구는 벽으로 막혀 있고, 적은 나갈 때 부수고 나온다).
 * 적의 간이벽만 해당 (내 벽은 내 유닛도 막는다). breaker 는 navigation.gateBreaker 로 정한다 (적 병사만)
 */
export function ownGateAt(world: World, x: number, y: number, breaker: Owner | null): Building | undefined {
  if (breaker !== 'enemy') return undefined;
  const b = buildingAt(world, x, y);
  return b && b.owner === breaker && b.kind === 'barricade' && b.hp > 0 ? b : undefined;
}

/** 길 찾기용: 밟을 수 있거나, breaker 편이 부수고 지나갈 자기 관문벽 */
export function isWalkableFor(world: World, x: number, y: number, breaker: Owner | null): boolean {
  return isWalkable(world, x, y) || ownGateAt(world, x, y, breaker) !== undefined;
}

/** 섬멸 승리·남은 적 건물 수에 세는 건물 (관문벽은 빼고 셈: 길목 벽까지 다 부숴야 이기면 번거로움) */
export function countsAsBase(b: Building): boolean {
  return b.kind !== 'barricade';
}

export function findUnit(world: World, id: number): Unit | undefined {
  return world.units.find((u) => u.id === id);
}

export function findCreature(world: World, id: number): Creature | undefined {
  return world.creatures.find((c) => c.id === id);
}

/** 이 칸 위(반 칸 안)에 있는 괴물 중 가장 가까운 것 */
export function creatureAt(world: World, x: number, y: number): Creature | undefined {
  let best: Creature | undefined;
  let bestD = 0.75;
  for (const c of world.creatures) {
    const d = Math.hypot(c.x - x, c.y - y);
    if (c.hp > 0 && d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/** 이 칸 위(반 칸 안)에 있는 그 편 유닛 중 가장 가까운 것 */
export function unitAt(world: World, x: number, y: number, owner: Owner): Unit | undefined {
  let best: Unit | undefined;
  let bestD = 0.75;
  for (const u of world.units) {
    const d = Math.hypot(u.x - x, u.y - y);
    if (u.hp > 0 && u.owner === owner && d < bestD) {
      best = u;
      bestD = d;
    }
  }
  return best;
}

export function nodeAt(world: World, x: number, y: number): ResourceNode | undefined {
  if (!inBounds(world.map.grid, x, y)) return undefined;
  return world.nodes.find((n) => n.x === x && n.y === y);
}

/** 보급(인구 상한): 다 지은 건물이 주는 보급의 합, 최대 200 */
export function supplyCap(world: World, owner: Owner = 'player'): number {
  const total = world.buildings.reduce(
    (sum, b) => sum + (b.complete && b.owner === owner ? (BUILDINGS[b.kind].supply ?? 0) : 0),
    0,
  );
  return Math.min(SUPPLY_MAX, total);
}

/**
 * 쓰는 보급: 살아 있는 유닛(벙커에 탄 것 포함) + 건물에서 만들기 시작한 유닛 (스타처럼 시작할 때 보급을 차지)
 */
export function supplyUsed(world: World, owner: Owner = 'player'): number {
  const units = world.units.reduce(
    (sum, u) => sum + (u.hp > 0 && u.owner === owner ? UNITS[u.kind].supply : 0),
    0,
  );
  const training = world.buildings.reduce(
    (sum, b) => sum + (b.owner === owner && b.trainStarted && b.trainQueue[0] ? batchSupply(b.trainQueue[0]) : 0),
    0,
  );
  const inside = world.buildings.reduce(
    (sum, b) => sum + (b.owner === owner ? b.garrison.reduce((s, u) => s + UNITS[u.kind].supply, 0) : 0),
    0,
  );
  return units + training + inside;
}

/** 이 칸을 차지한 건물 */
export function buildingAt(world: World, x: number, y: number): Building | undefined {
  return world.buildings.find((b) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height);
}

/** 건물을 세우고 그 칸들을 막는다 */
export function addBuilding(world: World, building: Building): void {
  world.buildings.push(building);
  for (let y = building.y; y < building.y + building.height; y++) {
    for (let x = building.x; x < building.x + building.width; x++) world.occupied.add(tileIndex(world.map.grid, x, y));
  }
}

/** 건물을 없애고 그 칸들을 다시 연다 (정제소 밑 분출구는 그대로 막힘) */
export function removeBuilding(world: World, building: Building): void {
  const i = world.buildings.indexOf(building);
  if (i >= 0) world.buildings.splice(i, 1);
  const geysers = new Set(siteTiles(world.map).map((p) => tileIndex(world.map.grid, p.x, p.y)));
  for (let y = building.y; y < building.y + building.height; y++) {
    for (let x = building.x; x < building.x + building.width; x++) {
      const tile = tileIndex(world.map.grid, x, y);
      if (!geysers.has(tile)) world.occupied.delete(tile);
    }
  }
}

/** 가스 분출구가 차지한 칸 전부 (2x2 씩) */
export function geyserTiles(map: MapDef): Point[] {
  return map.features.geysers.flatMap(blockTiles);
}

/** 결정 광맥 칸 (늘 막힘, 채굴기가 부서져도) */
export function crystalTiles(map: MapDef): Point[] {
  return map.features.crystals.flatMap(blockTiles);
}

/** 늘 막힌 2x2 자원 자리 칸 (분출구 + 결정 광맥) */
export function siteTiles(map: MapDef): Point[] {
  return [...geyserTiles(map), ...crystalTiles(map)];
}

function blockTiles(g: Point): Point[] {
  return [g, { x: g.x + 1, y: g.y }, { x: g.x, y: g.y + 1 }, { x: g.x + 1, y: g.y + 1 }];
}

/** 이 칸이 결정 광맥의 왼쪽 위인지 */
export function crystalAt(world: World, at: Point): Point | undefined {
  return world.map.features.crystals.find((g) => g.x === at.x && g.y === at.y);
}

/** 이 자리(왼쪽 위)의 가스 분출구 */
export function geyserAt(world: World, at: Point): Point | undefined {
  return world.map.features.geysers.find((g) => g.x === at.x && g.y === at.y);
}

export function removeNode(world: World, node: ResourceNode): void {
  const i = world.nodes.indexOf(node);
  if (i >= 0) world.nodes.splice(i, 1);
  world.occupied.delete(tileIndex(world.map.grid, node.x, node.y));
}

/** 한 틱 진행 */
/** 괴물이 노리는 편: 나, 혼합형(거울 적 + 괴물 공격, 7맵)이면 거울 적도 (2026-12-26 사용자 결정) */
export function isPrey(world: World, owner: Owner): boolean {
  return owner === 'player' || (world.enemy !== null && world.waves.enabled);
}

export function stepWorld(world: World): void {
  if (world.outcome !== 'playing') return;
  world.tick += 1;
  const now = elapsedSeconds(world);
  // 낮·밤을 먼저 정해야 이 틱의 공격·시야가 맞는다
  stepNight(world, now);
  stepFlood(world, now);
  stepCold(world, now, TICK_SECONDS);
  stepStorm(world, now);
  stepDrought(world, now);
  if (!world.finale) stepMeteors(world, now); // 버틴 뒤에는 운석도 그친다
  if (world.enemy) stepEnemyAi(world, now);
  stepProduction(world, TICK_SECONDS);
  stepResearch(world, TICK_SECONDS);
  stepCrystal(world, TICK_SECONDS);
  stepUnits(world, TICK_SECONDS);
  stepTurrets(world, TICK_SECONDS);
  stepBunkers(world, TICK_SECONDS);
  if (world.invader) stepInvader(world, now);
  // 공격 일정 먼저: 시간이 다 된 틱에는 괴물이 때리기 전에 끝 연출이 시작되게 (괴물이 얼어붙음)
  stepWaves(world, now);
  stepCreatures(world, TICK_SECONDS, now);
  removeDead(world);
  if (world.outcome !== 'playing') return;
  stepVision(world, now);
  if (world.shots.length > 0) world.shots = world.shots.filter((s) => world.tick - s.tick < shotTicks(s));
  if (world.notices.length > 0) world.notices = world.notices.filter((n) => world.tick - n.tick < NOTICE_TICKS);
}

export function elapsedSeconds(world: World): number {
  return world.tick / TICKS_PER_SECOND;
}

/** 0:00 꼴 */
export function formatClock(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
