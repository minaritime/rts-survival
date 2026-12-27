import { BUILD_CANCEL_REFUND, BUILDINGS, type BuildingKind } from '../data/buildings.ts';
import { isMechanical, PRODUCTION_QUEUE_MAX, UNITS, type TrainableKind } from '../data/units.ts';
import { canBuild, canGather, createBuilding, isHarvesting, isRooted, unitTile, type Building, type Owner, type Rally, type Unit } from './entities.ts';
import { findTarget } from './systems/combat.ts';
import { attackOf } from '../data/combat.ts';
import { CREATURES } from '../data/monsters.ts';
import { canTrain } from './systems/production.ts';
import { canBoard, commandBoard } from './systems/bunker.ts';
import { clearSite } from './systems/construction.ts';
import { inBounds, type Point } from './grid.ts';
import { gateBreaker, routeFor, walkableFrom } from './navigation.ts';
import { findPathNextToRect, inRect, type TileRect } from './path.ts';
import { addBuilding, buildingAt, isFord, removeBuilding, creatureAt, findUnit, isWalkable, siteTiles, nodeAt, stockOf, unitAt, type World } from './world.ts';
import { canAfford, costOf, pay, refund } from './cost.ts';
import { enqueue, issue, reorder, willQueue } from './orderQueue.ts';
import { commandHunt } from './systems/hunt.ts';
import { nearestHerd } from './invader.ts';

/**
 * 플레이어 명령. 화면은 마우스·키보드를 이 함수들로만 sim 에 전한다.
 * 명령은 다음 틱부터 반영된다. queue(Shift) 를 받는 명령은 지금 일 뒤에 예약한다 (orderQueue.ts, 10개까지).
 */

/**
 * 여러 유닛을 한 곳으로 보낼 때 나눠 설 칸들: 목적지에서 가까운 밟을 수 있는 칸부터 count 개 (한 점에 겹치지 않게).
 * 목적지가 막혀 있으면 그 둘레부터.
 */
function spreadTargets(world: World, target: Point, count: number): Point[] {
  const out: Point[] = [];
  const seen = new Set<string>([`${target.x},${target.y}`]);
  const queue: Point[] = [target];
  for (let head = 0; head < queue.length && out.length < count && head < 4000; head++) {
    const p = queue[head]!;
    if (isWalkable(world, p.x, p.y)) out.push(p);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
      const n = { x: p.x + dx, y: p.y + dy };
      const k = `${n.x},${n.y}`;
      if (seen.has(k) || !inBounds(world.map.grid, n.x, n.y)) continue;
      seen.add(k);
      // 막힌 칸은 넘어가지 않는다 (벽 너머로 퍼지지 않게). 단 목적지 자체가 막혀 있으면 그 둘레로는 퍼진다
      if (isWalkable(world, n.x, n.y) || !isWalkable(world, p.x, p.y)) queue.push(n);
    }
  }
  return out;
}

/** 이 칸에서 가장 가까운 걸을 수 있는 칸 (미니맵처럼 정확히 찍기 어려운 곳에서 씀). 지도 밖을 찍었으면 안쪽으로 당긴다 */
export function nearestWalkable(world: World, at: Point): Point | undefined {
  const { width, height } = world.map.grid;
  const inside = { x: Math.min(width - 1, Math.max(0, at.x)), y: Math.min(height - 1, Math.max(0, at.y)) };
  return spreadTargets(world, inside, 1)[0];
}

/** 땅으로 이동. 막힌 칸을 찍으면 그 옆까지 간다. 여러 기면 목적지 둘레로 나눠 선다. 갈 수 없으면 false */
export function commandMove(world: World, unitIds: readonly number[], target: Point, queue = false): boolean {
  const units = movableUnits(world, unitIds);
  if (units.length > 1) {
    let any = false;
    // 나눠 준 칸이 벽 너머라 못 가면 찍은 곳으로
    for (const [u, spot] of assignSpots(world, units, target)) if ((spot && moveOne(world, u, spot, queue)) || moveOne(world, u, target, queue)) any = true;
    return any;
  }
  return units[0] ? moveOne(world, units[0], target, queue) : false;
}

/** 여러 기에게 목적지 둘레 칸을 하나씩 나눠 준다. 목적지에서 가까운 유닛부터 가까운 칸으로 (서로 길을 덜 가로지르게) */
function assignSpots(world: World, units: readonly Unit[], target: Point): [Unit, Point | undefined][] {
  const spots = spreadTargets(world, target, units.length);
  const byDistance = [...units].sort((a, b) => Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y));
  return byDistance.map((u, i) => [u, spots[i]]);
}

/** 예약한 이동은 길을 시작할 때 찾는다 (orderQueue.startQueued) */
function moveOne(world: World, unit: Unit, target: Point, queue: boolean): boolean {
  if (willQueue(unit, queue)) return enqueue(unit, { type: 'move', target });
  const path = routeFor(world, unit, target);
  if (path === null) return false;
  reorder(unit, { type: 'move', target });
  unit.path = path;
  return true;
}

/** 자원 채집. 실제 다가가는 것은 다음 틱의 채집 처리가 한다 */
export function commandGather(world: World, unitIds: readonly number[], nodeId: number, queue = false): boolean {
  const node = world.nodes.find((n) => n.id === nodeId);
  if (!node) return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || !canGather(unit, node.kind)) continue;
    if (issue(unit, { type: 'gather', nodeId }, queue)) any = true;
  }
  return any;
}

/** 위치 지키기: 그 자리에 바로 서고, 그 뒤로는 명령 없이 움직이지 않는다 (공격은 사거리 안만) */
export function commandHold(world: World, unitIds: readonly number[], queue = false): boolean {
  if (world.outcome !== 'playing') return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || unit.owner !== 'player') continue;
    if (issue(unit, { type: 'hold' }, queue)) any = true;
  }
  return any;
}

/** 가스 채집: 다 지은 자기 편 정제소로 일꾼을 보낸다 (병사는 안 감) */
export function commandGatherGas(world: World, unitIds: readonly number[], refineryId: number, queue = false): boolean {
  const refinery = world.buildings.find((b) => b.id === refineryId);
  if (!refinery || !refinery.complete || !BUILDINGS[refinery.kind].onGeyser) return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || unit.kind !== 'worker' || unit.owner !== refinery.owner) continue;
    if (issue(unit, { type: 'gatherGas', buildingId: refinery.id }, queue)) any = true;
  }
  return any;
}

/** 정지: 하던 일과 예약을 모두 버리고 그 자리에 선다 */
export function commandStop(world: World, unitIds: readonly number[]): boolean {
  if (world.outcome !== 'playing') return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.owner !== 'player') continue; // 살펴보려고 고른 적 유닛은 멈추지 않는다
    reorder(unit, { type: 'idle' });
    any = true;
  }
  return any;
}

/** 짓기 조건 중 아직 없는 건물 (그 편의 다 지은 것만 셈). 다 갖췄으면 null */
export function missingRequirement(world: World, kind: BuildingKind, owner: Owner = 'player'): BuildingKind | null {
  return firstMissing(world, BUILDINGS[kind].requires ?? [], owner);
}

/** 뽑기 조건(테크 건물) 중 아직 없는 건물. 다 갖췄으면 null */
export function missingUnitRequirement(world: World, kind: TrainableKind, owner: Owner = 'player'): BuildingKind | null {
  return firstMissing(world, UNITS[kind].requires ?? [], owner);
}

/** 한 번에 한 기만 두는 유닛(최종 유닛)이 그 편에 이미 있거나 생산 줄에 있는지 */
export function uniqueTaken(world: World, kind: TrainableKind, owner: Owner = 'player'): boolean {
  if (!UNITS[kind].unique) return false;
  return (
    world.units.some((u) => u.kind === kind && u.owner === owner && u.hp > 0) ||
    world.buildings.some((b) => b.owner === owner && b.trainQueue.includes(kind))
  );
}

function firstMissing(world: World, need: readonly BuildingKind[], owner: Owner): BuildingKind | null {
  return need.find((k) => !world.buildings.some((b) => b.kind === k && b.complete && b.owner === owner)) ?? null;
}

/**
 * 이 칸이 미네랄에 너무 가까워 그 건물을 놓을 수 없는지 (BuildingSpec.minResourceDistance).
 * 건물 자리 미리보기에서 칸마다 빨갛게 보일 때도 쓴다.
 */
export function tooCloseToResource(world: World, kind: BuildingKind, x: number, y: number): boolean {
  const min = BUILDINGS[kind].minResourceDistance;
  if (min === undefined) return false;
  const near = (p: Point): boolean => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) < min;
  return world.nodes.some((n) => n.kind === 'mineral' && near(n)) || siteTiles(world.map).some(near);
}

/** 이 칸이 비었거나, 그 건물을 바로 올릴 수 있는 다 지은 내 건물이 있는지 (강화벽 ← 간이벽) */
export function isBuildableTile(world: World, kind: BuildingKind, x: number, y: number): boolean {
  if (isFord(world, x, y)) return false; // 여울은 물이 마른 동안에도 못 짓는다
  return isWalkable(world, x, y) || replaceable(world, kind, { x, y }) !== undefined;
}

function replaceable(world: World, kind: BuildingKind, at: Point): Building | undefined {
  const under = BUILDINGS[kind].over;
  const b = under === undefined ? undefined : buildingAt(world, at.x, at.y);
  return b && b.kind === under && b.complete && b.owner === 'player' ? b : undefined;
}

/** 자원 자리 위에만 짓는 건물이면 그 자리 목록 (정제소 = 분출구, 결정 채굴기 = 결정 광맥), 아니면 null */
export function buildSites(world: World, kind: BuildingKind): readonly Point[] | null {
  const spec = BUILDINGS[kind];
  if (spec.onGeyser) return world.map.features.geysers;
  if (spec.onCrystal) return world.map.features.crystals;
  return null;
}

/**
 * 이 자리(왼쪽 위 칸)에 건물을 놓을 수 있는지.
 * 모든 칸이 밟을 수 있는 땅이어야 하고, builderIds 가 아닌 유닛이 그 안에 서 있으면 안 된다.
 */
export function canPlace(world: World, kind: BuildingKind, at: Point, builderIds: readonly number[] = []): boolean {
  const spec = BUILDINGS[kind];
  const rect = { x: at.x, y: at.y, width: spec.width, height: spec.height };
  // 정제소·결정 채굴기는 빈 분출구·광맥 위에만 (그 칸은 늘 막혀 있어 아래 땅 검사를 건너뜀)
  const sites = buildSites(world, kind);
  if (sites) return sites.some((g) => g.x === at.x && g.y === at.y) && buildingAt(world, at.x, at.y) === undefined;
  for (let y = at.y; y < at.y + spec.height; y++) {
    for (let x = at.x; x < at.x + spec.width; x++) {
      if (!isBuildableTile(world, kind, x, y) || tooCloseToResource(world, kind, x, y)) return false;
    }
  }
  // 떠 있는 비행형은 땅을 막지 않는다
  if (world.creatures.some((c) => c.hp > 0 && !CREATURES[c.kind].flying && inRect(rect, Math.round(c.x), Math.round(c.y)))) return false;
  return !world.units.some(
    (u) => u.hp > 0 && !builderIds.includes(u.id) && inRect(rect, Math.round(u.x), Math.round(u.y)),
  );
}

/**
 * 짓기 명령: 일꾼이 건물 곁으로 가서 짓는다.
 * queue(Shift) 면 지금 하는 일을 마친 뒤 하도록 예약한다.
 */
export function orderBuild(world: World, unitIds: readonly number[], building: Building, queue = false): boolean {
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || !canBuild(unit)) continue;
    if (issue(unit, { type: 'build', buildingId: building.id }, queue)) any = true;
  }
  return any;
}

/**
 * 짓는 일꾼 중 하나라도 그 자리 둘레까지 걸어갈 수 있는지.
 * 놓기 전이라 자리 칸은 아직 안 막혀 있으므로, 막힌 것으로 치고 찾는다 (일꾼이 그 안에 서 있으면 그 칸들로 걸어 나올 수 있음).
 */
function canReachFootprint(world: World, builderIds: readonly number[], rect: TileRect): boolean {
  return builderIds.some((id) => {
    const unit = findUnit(world, id);
    if (!unit) return false;
    const here = unitTile(unit);
    const base = walkableFrom(world, here, gateBreaker(unit));
    const startsInside = inRect(rect, here.x, here.y);
    const walkable = (x: number, y: number): boolean => (inRect(rect, x, y) ? startsInside : base(x, y));
    return findPathNextToRect(walkable, here, rect) !== null;
  });
}

/**
 * 건물 놓기 (스타 테란식): 놓는 순간 미네랄을 내고 자리를 차지한다. 일꾼이 곁에서 지어야 올라간다.
 * 놓을 수 없거나 미네랄이 모자라면 null.
 */
export function commandBuild(
  world: World,
  unitIds: readonly number[],
  kind: BuildingKind,
  at: Point,
  queue = false,
): Building | null {
  // 지을 수 있는 유닛(일꾼)만 짓는다
  unitIds = unitIds.filter((id) => {
    const u = findUnit(world, id);
    return u !== undefined && canBuild(u);
  });
  const owner = findUnit(world, unitIds[0] ?? -1)?.owner ?? 'player';
  unitIds = unitIds.filter((id) => findUnit(world, id)?.owner === owner);
  if (world.outcome !== 'playing' || unitIds.length === 0 || missingRequirement(world, kind, owner) !== null) return null;
  if (owner === 'player' && world.lockedBuildings.has(kind)) return null;
  const spec = BUILDINGS[kind];
  const stock = stockOf(world, owner);
  // 적은 채굴 길목에도 짓는다: 지나가던 자기 일꾼은 알아서 걸어 나온다 (비키게 하면 매초 채집이 끊김)
  const passing = owner === 'enemy' ? world.units.filter((u) => u.owner === 'enemy' && isHarvesting(u)).map((u) => u.id) : [];
  if (!canAfford(stock, costOf(spec)) || !canPlace(world, kind, at, [...unitIds, ...passing])) return null;
  // 둘레까지 갈 길이 없으면 미네랄만 나가고 영영 못 짓는다
  if (!canReachFootprint(world, unitIds, { x: at.x, y: at.y, width: spec.width, height: spec.height })) return null;
  pay(stock, costOf(spec));
  const building = createBuilding(world.nextId++, kind, at, owner);
  const under = replaceable(world, kind, at);
  if (under) {
    // 벽을 올리는 동안에도 간이벽만큼은 버틴다
    removeBuilding(world, under);
    building.replacedHp = under.hp;
    building.hp = Math.max(building.hp, under.hp);
  }
  addBuilding(world, building);
  orderBuild(world, unitIds, building, queue);
  return building;
}

/** 짓는 중인 내 건물을 취소: 자리를 비우고 미네랄의 75% 를 돌려준다. 짓던 유닛은 줄의 다음 건물로 (stepBuild 가 처리) */
export function commandCancelBuild(world: World, buildingId: number): boolean {
  if (world.outcome !== 'playing') return false;
  const b = world.buildings.find((x) => x.id === buildingId);
  if (!b || b.complete || b.owner !== 'player') return false;
  clearSite(world, b);
  refund(stockOf(world, b.owner), costOf(BUILDINGS[b.kind]), BUILD_CANCEL_REFUND);
  return true;
}

/** 생산: 건물 줄 뒤에 유닛을 세운다 (미네랄은 바로 냄). 못 하면 false */
export function commandTrain(world: World, buildingId: number, kind: TrainableKind): boolean {
  if (world.outcome !== 'playing') return false;
  const b = world.buildings.find((x) => x.id === buildingId);
  if (!b || !b.complete || !canTrain(b, kind) || b.trainQueue.length >= PRODUCTION_QUEUE_MAX) return false;
  if (missingUnitRequirement(world, kind, b.owner) !== null) return false;
  if (b.owner === 'player' && world.lockedUnits.has(kind)) return false;
  if (uniqueTaken(world, kind, b.owner)) return false;
  if (!pay(stockOf(world, b.owner), costOf(UNITS[kind]))) return false;
  b.trainQueue.push(kind);
  return true;
}

/** 생산 줄의 마지막 예약을 취소하고 미네랄을 돌려준다 (만들던 것이면 진행도 버림) */
export function commandCancelTrain(world: World, buildingId: number, index?: number): boolean {
  const b = world.buildings.find((x) => x.id === buildingId);
  if (!b || b.owner !== 'player') return false;
  const at = index ?? b.trainQueue.length - 1;
  const kind = b.trainQueue[at];
  if (kind === undefined) return false;
  b.trainQueue.splice(at, 1);
  refund(stockOf(world, b.owner), costOf(UNITS[kind]));
  // 만들던 맨 앞을 취소하면 진행을 버리고 다음 것을 처음부터
  if (at === 0) {
    b.trainProgress = 0;
    b.trainStarted = false;
  }
  return true;
}

/** 오른쪽 클릭: 자원이면 채집, 짓다 만 건물이면 이어서 짓기, 아니면 이동 (시제품.md 3장) */
export function commandSmart(world: World, unitIds: readonly number[], tile: Point, queue = false): boolean {
  if (world.outcome !== 'playing') return false;
  // 유닛을 뽑는 건물(사령부·병영)만 집결 지점을 정한다 (자원을 찍으면 일꾼이 나오자마자 캐러 감).
  // 보급고·포탑·연구소처럼 뽑지 않는 건물은 우클릭해도 아무 일 없음 (11/29 사용자 제보)
  const buildings = world.buildings.filter(
    (b) => unitIds.includes(b.id) && b.owner === 'player' && (BUILDINGS[b.kind].trains?.length ?? 0) > 0,
  );
  if (buildings.length > 0) {
    const n = nodeAt(world, tile.x, tile.y);
    const rally: Rally = n ? { kind: 'node', nodeId: n.id } : { kind: 'point', x: tile.x, y: tile.y };
    for (const b of buildings) b.rally = rally;
  }
  const units = unitIds
    .map((id) => findUnit(world, id))
    .filter((u): u is Unit => u !== undefined && u.hp > 0 && u.owner === 'player');
  if (units.length === 0) return buildings.length > 0;
  // 침략 모드: 들짐승이나 고기를 찍으면 사냥꾼은 그 무리를 사냥하고, 나머지는 들짐승을 공격하거나 그쪽으로 걸어감
  const herd = herdAt(world, tile);
  if (herd !== null) {
    const hunters = units.filter((u) => u.kind === 'hunter').map((u) => u.id);
    const rest = units.filter((u) => u.kind !== 'hunter').map((u) => u.id);
    let any = hunters.length > 0 && commandHunt(world, hunters, herd, queue);
    if (rest.length > 0) {
      const prey = creatureAt(world, tile.x, tile.y);
      any = (prey ? commandAttack(world, rest, prey.id, queue) : commandMove(world, rest, tile, queue)) || any;
    }
    return any || buildings.length > 0;
  }
  // 괴물·적 유닛·적 건물이면 모두 공격
  const foeId = creatureAt(world, tile.x, tile.y)?.id ?? unitAt(world, tile.x, tile.y, 'enemy')?.id ?? enemyBuildingAt(world, tile);
  if (foeId !== undefined) return commandAttack(world, units.map((u) => u.id), foeId, queue) || buildings.length > 0;
  // 자원이면 캘 수 있는 유닛만 캐고, 짓다 만 건물이면 짓고, 다친 건물이면 고친다 (지을 수 있는 유닛만). 나머지는 그쪽으로 걸어감
  const node = nodeAt(world, tile.x, tile.y);
  const there = node ? undefined : buildingAt(world, tile.x, tile.y);
  const site = there && !there.complete ? there : undefined;
  const damaged = there && there.complete && there.hp < there.maxHp ? there : undefined;
  // 다 지은 성한 내 정제소: 일꾼은 가스를 뜬다 (다쳤으면 먼저 고치고, 다 고치면 가스로: construction.stepRepair)
  const refinery = !damaged && there && there.complete && there.owner === 'player' && BUILDINGS[there.kind].onGeyser ? there : undefined;
  // 다친 내 기계 유닛(차량·비행): 일꾼이 고친다
  const onTile = node || there ? undefined : unitAt(world, tile.x, tile.y, 'player');
  const hurtVehicle = onTile && isMechanical(onTile.kind) && onTile.hp < onTile.maxHp ? onTile : undefined;
  const doers = node
    ? units.filter((u) => canGather(u, node.kind))
    : refinery
      ? units.filter((u) => u.kind === 'worker')
      : site || damaged
        ? units.filter(canBuild)
        : hurtVehicle
          ? units.filter((u) => canBuild(u) && u !== hurtVehicle)
          : [];
  // 내 벙커를 찍으면 쏠 수 있는 보병은 탄다 (자리가 없으면 곁으로 걸어감)
  if (there && !site && there.owner === 'player' && BUILDINGS[there.kind].holds) {
    const boarders = units.filter(canBoard).map((u) => u.id);
    if (commandBoard(world, boarders, there.id, queue)) {
      const rest = units.map((u) => u.id).filter((id) => !boarders.includes(id));
      if (rest.length > 0) commandSmart(world, rest, tile, queue);
      return true;
    }
  }
  const walkers = units.filter((u) => !doers.includes(u)).map((u) => u.id);
  const doerIds = doers.map((u) => u.id);
  let any = walkers.length > 0 && commandMove(world, walkers, tile, queue);
  if (node && doerIds.length > 0) any = commandGather(world, doerIds, node.id, queue) || any;
  if (site && doerIds.length > 0) any = orderBuild(world, doerIds, site, queue) || any;
  if (refinery && doerIds.length > 0) any = commandGatherGas(world, doerIds, refinery.id, queue) || any;
  if (damaged && doerIds.length > 0) any = commandRepair(world, doerIds, damaged.id, queue) || any;
  if (hurtVehicle && doerIds.length > 0) any = commandRepair(world, doerIds, hurtVehicle.id, queue) || any;
  return any || buildings.length > 0;
}

/** 이 칸의 들짐승이나 고기가 속한 무리 (침략 모드). 아니면 null */
function herdAt(world: World, tile: Point): number | null {
  const prey = creatureAt(world, tile.x, tile.y);
  if (prey && prey.herd !== null) return prey.herd;
  const node = nodeAt(world, tile.x, tile.y);
  return node?.kind === 'carcass' ? nearestHerd(world, node) : null;
}

function enemyBuildingAt(world: World, tile: Point): number | undefined {
  const b = buildingAt(world, tile.x, tile.y);
  return b && b.owner === 'enemy' ? b.id : undefined;
}

/** 살아 있는 내 유닛만 (명령 공통) */
function liveUnits(world: World, unitIds: readonly number[]): Unit[] {
  return unitIds.map((id) => findUnit(world, id)).filter((u): u is Unit => u !== undefined && u.hp > 0);
}

/** 살아 있고 움직일 수 있는 유닛만 (고정 모드 전차는 스타처럼 이동 명령을 안 받는다) */
function movableUnits(world: World, unitIds: readonly number[]): Unit[] {
  return liveUnits(world, unitIds).filter((u) => !isRooted(u));
}

/** 공격: 괴물·다른 편 유닛·건물 하나를 쫓아가 친다. 같은 편 건물이면 강제 공격 (A 다음 건물 클릭) */
export function commandAttack(world: World, unitIds: readonly number[], targetId: number, queue = false): boolean {
  if (world.outcome !== 'playing') return false;
  const target = findTarget(world, targetId);
  if (!target || target.hp <= 0) return false;
  const units = liveUnits(world, unitIds).filter((u) => u.id !== targetId);
  // 공격이 없는 치료병은 그쪽으로 공격하며 이동 (따라가며 아군을 고침)
  const at = 'width' in target ? { x: target.x, y: target.y } : { x: Math.round(target.x), y: Math.round(target.y) };
  let any = false;
  for (const u of units) if (issue(u, attackOf(u.kind) ? { type: 'attack', targetId } : { type: 'attackMove', target: at }, queue)) any = true;
  return any;
}

/** 공격하며 이동: 가는 길에 만나는 괴물과 싸운다 */
export function commandAttackMove(world: World, unitIds: readonly number[], target: Point, queue = false): boolean {
  if (world.outcome !== 'playing' || !inBounds(world.map.grid, target.x, target.y)) return false;
  const units = movableUnits(world, unitIds);
  let any = false;
  // 이동처럼 도착 칸을 나눠 준다 (한 점에 몰리지 않게, 11/26 사용자 제보). 나눠 준 칸에 못 가면 찍은 곳으로
  for (const [u, spot] of assignSpots(world, units, target)) {
    const reachable = spot !== undefined && routeFor(world, u, spot) !== null;
    if (issue(u, { type: 'attackMove', target: reachable ? spot : target }, queue)) any = true;
  }
  return any;
}

/** 수리: 다 지은 내 건물이나 다친 내 차량을 고친다 (일꾼만, 미네랄이 듦) */
export function commandRepair(world: World, unitIds: readonly number[], targetId: number, queue = false): boolean {
  if (world.outcome !== 'playing') return false;
  const units = liveUnits(world, unitIds).filter(canBuild);
  const vehicle = findUnit(world, targetId);
  if (vehicle) {
    if (!isMechanical(vehicle.kind) || vehicle.hp <= 0 || vehicle.hp >= vehicle.maxHp) return false;
    return issueAll(units, { type: 'repairUnit', unitId: targetId }, queue);
  }
  const b = world.buildings.find((x) => x.id === targetId);
  if (!b || !b.complete || b.hp >= b.maxHp) return false;
  return issueAll(units, { type: 'repair', buildingId: targetId }, queue);
}

/** 여러 유닛에 같은 명령 (예약 포함). 하나라도 받았으면 true */
function issueAll(units: readonly Unit[], order: Unit['order'], queue: boolean): boolean {
  let any = false;
  for (const u of units) if (issue(u, order, queue)) any = true;
  return any;
}
