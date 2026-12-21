import { BUILD_CANCEL_REFUND, BUILDINGS, type BuildingKind } from '../data/buildings.ts';
import { isVehicle, PRODUCTION_QUEUE_MAX, UNITS, type TrainableKind } from '../data/units.ts';
import { canBuild, canGather, createBuilding, isHarvesting, isRooted, unitTile, type Building, type Owner, type Rally, type Unit } from './entities.ts';
import { findTarget } from './systems/combat.ts';
import { attackOf } from '../data/combat.ts';
import { canTrain } from './systems/production.ts';
import { canBoard, commandBoard } from './systems/bunker.ts';
import { clearSite } from './systems/construction.ts';
import { inBounds, type Point } from './grid.ts';
import { gateBreaker, pathToward, walkableFrom } from './navigation.ts';
import { findPathNextToRect, inRect, type TileRect } from './path.ts';
import { addBuilding, buildingAt, removeBuilding, creatureAt, findUnit, geyserAt, geyserTiles, isWalkable, nodeAt, stockOf, unitAt, type World } from './world.ts';
import { canAfford, costOf, pay, refund } from './cost.ts';

/**
 * 플레이어 명령. 화면은 마우스·키보드를 이 함수들로만 sim 에 전한다.
 * 명령은 다음 틱부터 반영된다.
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
export function commandMove(world: World, unitIds: readonly number[], target: Point): boolean {
  const units = movableUnits(world, unitIds);
  if (units.length > 1) {
    let any = false;
    // 나눠 준 칸이 벽 너머라 못 가면 찍은 곳으로
    for (const [u, spot] of assignSpots(world, units, target)) if ((spot && moveOne(world, u, spot)) || moveOne(world, u, target)) any = true;
    return any;
  }
  return units[0] ? moveOne(world, units[0], target) : false;
}

/** 여러 기에게 목적지 둘레 칸을 하나씩 나눠 준다. 목적지에서 가까운 유닛부터 가까운 칸으로 (서로 길을 덜 가로지르게) */
function assignSpots(world: World, units: readonly Unit[], target: Point): [Unit, Point | undefined][] {
  const spots = spreadTargets(world, target, units.length);
  const byDistance = [...units].sort((a, b) => Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y));
  return byDistance.map((u, i) => [u, spots[i]]);
}

function moveOne(world: World, unit: Unit, target: Point): boolean {
  const path = pathToward(world, unitTile(unit), target, gateBreaker(unit));
  if (path === null) return false;
  unit.order = { type: 'move', target };
  unit.path = path;
  unit.buildQueue = [];
  unit.workSeconds = 0;
  return true;
}

/** 자원 채집. 실제 다가가는 것은 다음 틱의 채집 처리가 한다 */
export function commandGather(world: World, unitIds: readonly number[], nodeId: number): boolean {
  const node = world.nodes.find((n) => n.id === nodeId);
  if (!node) return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || !canGather(unit, node.kind)) continue;
    unit.order = { type: 'gather', nodeId };
    unit.path = [];
    unit.buildQueue = [];
    unit.workSeconds = 0;
    any = true;
  }
  return any;
}

/** 위치 지키기: 그 자리에 바로 서고, 그 뒤로는 명령 없이 움직이지 않는다 (공격은 사거리 안만) */
export function commandHold(world: World, unitIds: readonly number[]): boolean {
  if (world.outcome !== 'playing') return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || unit.owner !== 'player') continue;
    unit.order = { type: 'hold' };
    unit.path = [];
    unit.buildQueue = [];
    unit.workSeconds = 0;
    unit.engageId = null;
    any = true;
  }
  return any;
}

/** 가스 채집: 다 지은 자기 편 정제소로 일꾼을 보낸다 (지휘관·병사는 안 감) */
export function commandGatherGas(world: World, unitIds: readonly number[], refineryId: number): boolean {
  const refinery = world.buildings.find((b) => b.id === refineryId);
  if (!refinery || !refinery.complete || !BUILDINGS[refinery.kind].onGeyser) return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || unit.kind !== 'worker' || unit.owner !== refinery.owner) continue;
    unit.order = { type: 'gatherGas', buildingId: refinery.id };
    unit.path = [];
    unit.buildQueue = [];
    unit.workSeconds = 0;
    any = true;
  }
  return any;
}

/** 정지: 하던 일을 멈추고 그 자리에 선다 */
export function commandStop(world: World, unitIds: readonly number[]): boolean {
  if (world.outcome !== 'playing') return false;
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.owner !== 'player') continue; // 살펴보려고 고른 적 유닛은 멈추지 않는다
    unit.order = { type: 'idle' };
    unit.path = [];
    unit.buildQueue = [];
    unit.workSeconds = 0;
    unit.engageId = null;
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
  return world.nodes.some((n) => n.kind === 'mineral' && near(n)) || geyserTiles(world.map).some(near);
}

/** 이 칸이 비었거나, 그 건물을 바로 올릴 수 있는 다 지은 내 건물이 있는지 (강화벽 ← 간이벽) */
export function isBuildableTile(world: World, kind: BuildingKind, x: number, y: number): boolean {
  return isWalkable(world, x, y) || replaceable(world, kind, { x, y }) !== undefined;
}

function replaceable(world: World, kind: BuildingKind, at: Point): Building | undefined {
  const under = BUILDINGS[kind].over;
  const b = under === undefined ? undefined : buildingAt(world, at.x, at.y);
  return b && b.kind === under && b.complete && b.owner === 'player' ? b : undefined;
}

/**
 * 이 자리(왼쪽 위 칸)에 건물을 놓을 수 있는지.
 * 모든 칸이 밟을 수 있는 땅이어야 하고, builderIds 가 아닌 유닛이 그 안에 서 있으면 안 된다.
 */
export function canPlace(world: World, kind: BuildingKind, at: Point, builderIds: readonly number[] = []): boolean {
  const spec = BUILDINGS[kind];
  const rect = { x: at.x, y: at.y, width: spec.width, height: spec.height };
  // 정제소는 빈 분출구 위에만 (분출구 칸은 늘 막혀 있어 아래 땅 검사를 건너뜀)
  if (spec.onGeyser) return geyserAt(world, at) !== undefined && buildingAt(world, at.x, at.y) === undefined;
  for (let y = at.y; y < at.y + spec.height; y++) {
    for (let x = at.x; x < at.x + spec.width; x++) {
      if (!isBuildableTile(world, kind, x, y) || tooCloseToResource(world, kind, x, y)) return false;
    }
  }
  if (world.creatures.some((c) => c.hp > 0 && inRect(rect, Math.round(c.x), Math.round(c.y)))) return false;
  return !world.units.some(
    (u) => u.hp > 0 && !builderIds.includes(u.id) && inRect(rect, Math.round(u.x), Math.round(u.y)),
  );
}

/**
 * 짓기 명령: 일꾼이 건물 곁으로 가서 짓는다.
 * queue(Shift) 면 지금 짓는 것을 마친 뒤 하도록 줄 뒤에 세운다.
 */
export function orderBuild(world: World, unitIds: readonly number[], building: Building, queue = false): boolean {
  let any = false;
  for (const id of unitIds) {
    const unit = findUnit(world, id);
    if (!unit || unit.hp <= 0 || !canBuild(unit)) continue;
    if (queue && unit.order.type === 'build') {
      unit.buildQueue.push(building.id);
      any = true;
      continue;
    }
    unit.buildQueue = [];
    unit.order = { type: 'build', buildingId: building.id };
    unit.path = [];
    unit.workSeconds = 0;
    any = true;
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
  // 지을 수 있는 유닛(지휘관·일꾼)만 짓는다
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
  // 첫 사령부 혼자 짓기는 나만 (적은 처음부터 기지가 있다)
  const selfBuild = owner === 'player' && isFirstCommandCenter(world, kind);
  if (kind === 'commandCenter' && owner === 'player') world.commandCenterPlaced = true;
  const building = createBuilding(world.nextId++, kind, at, selfBuild, owner);
  const under = replaceable(world, kind, at);
  if (under) {
    // 벽을 올리는 동안에도 간이벽만큼은 버틴다
    removeBuilding(world, under);
    building.replacedHp = under.hp;
    building.hp = Math.max(building.hp, under.hp);
  }
  addBuilding(world, building);
  if (selfBuild) {
    // 혼자 지어지므로 짓는 유닛은 필요 없다. 자리 안에 서 있던 유닛만 둘레로 걸어 나온다 (stepBuild 가 바로 놓아 줌)
    const inside = unitIds.filter((id) => {
      const u = findUnit(world, id);
      return u !== undefined && inRect(building, unitTile(u).x, unitTile(u).y);
    });
    orderBuild(world, inside, building, queue);
  } else {
    orderBuild(world, unitIds, building, queue);
  }
  return building;
}

/**
 * 짓는 중인 내 건물을 취소: 자리를 비우고 미네랄의 75% 를 돌려준다. 짓던 유닛은 줄의 다음 건물로 (stepBuild 가 처리).
 * 판의 첫 사령부를 취소하면 다음 사령부도 다시 첫 사령부처럼 혼자 빨리 지어진다
 */
export function commandCancelBuild(world: World, buildingId: number): boolean {
  if (world.outcome !== 'playing') return false;
  const b = world.buildings.find((x) => x.id === buildingId);
  if (!b || b.complete || b.owner !== 'player') return false;
  clearSite(world, b);
  refund(stockOf(world, b.owner), costOf(BUILDINGS[b.kind]), BUILD_CANCEL_REFUND);
  if (b.selfBuild && !world.buildings.some((x) => x.kind === 'commandCenter' && x.owner === 'player')) world.commandCenterPlaced = false;
  return true;
}

/** 이번에 놓을 건물이 판의 첫 사령부인지 (혼자 빨리 지어짐, data/buildings.ts FIRST_COMMAND_CENTER) */
export function isFirstCommandCenter(world: World, kind: BuildingKind): boolean {
  return kind === 'commandCenter' && !world.commandCenterPlaced;
}

/** 생산: 건물 줄 뒤에 유닛을 세운다 (미네랄은 바로 냄). 못 하면 false */
export function commandTrain(world: World, buildingId: number, kind: TrainableKind): boolean {
  if (world.outcome !== 'playing') return false;
  const b = world.buildings.find((x) => x.id === buildingId);
  if (!b || !b.complete || !canTrain(b, kind) || b.trainQueue.length >= PRODUCTION_QUEUE_MAX) return false;
  if (missingUnitRequirement(world, kind, b.owner) !== null) return false;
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
export function commandSmart(world: World, unitIds: readonly number[], tile: Point): boolean {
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
  // 괴물·사냥감·적 유닛·적 건물이면 모두 공격
  const foeId = creatureAt(world, tile.x, tile.y)?.id ?? unitAt(world, tile.x, tile.y, 'enemy')?.id ?? enemyBuildingAt(world, tile);
  if (foeId !== undefined) return commandAttack(world, units.map((u) => u.id), foeId) || buildings.length > 0;
  // 자원이면 캘 수 있는 유닛만 캐고, 짓다 만 건물이면 짓고, 다친 건물이면 고친다 (지을 수 있는 유닛만). 나머지는 그쪽으로 걸어감
  const node = nodeAt(world, tile.x, tile.y);
  const there = node ? undefined : buildingAt(world, tile.x, tile.y);
  const site = there && !there.complete ? there : undefined;
  const damaged = there && there.complete && there.hp < there.maxHp ? there : undefined;
  // 다 지은 성한 내 정제소: 일꾼은 가스를 뜬다 (다쳤으면 먼저 고치고, 다 고치면 가스로: construction.stepRepair)
  const refinery = !damaged && there && there.complete && there.owner === 'player' && BUILDINGS[there.kind].onGeyser ? there : undefined;
  // 다친 내 차량: 지휘관·일꾼이 고친다
  const onTile = node || there ? undefined : unitAt(world, tile.x, tile.y, 'player');
  const hurtVehicle = onTile && isVehicle(onTile.kind) && onTile.hp < onTile.maxHp ? onTile : undefined;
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
    if (commandBoard(world, boarders, there.id)) {
      const rest = units.map((u) => u.id).filter((id) => !boarders.includes(id));
      if (rest.length > 0) commandSmart(world, rest, tile);
      return true;
    }
  }
  const walkers = units.filter((u) => !doers.includes(u)).map((u) => u.id);
  const doerIds = doers.map((u) => u.id);
  let any = walkers.length > 0 && commandMove(world, walkers, tile);
  if (node && doerIds.length > 0) any = commandGather(world, doerIds, node.id) || any;
  if (site && doerIds.length > 0) any = orderBuild(world, doerIds, site) || any;
  if (refinery && doerIds.length > 0) any = commandGatherGas(world, doerIds, refinery.id) || any;
  if (damaged && doerIds.length > 0) any = commandRepair(world, doerIds, damaged.id) || any;
  if (hurtVehicle && doerIds.length > 0) any = commandRepair(world, doerIds, hurtVehicle.id) || any;
  return any || buildings.length > 0;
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

/** 하던 일을 비우고 새 명령 */
function reorder(unit: Unit, order: Unit['order']): void {
  unit.order = order;
  unit.path = [];
  unit.buildQueue = [];
  unit.workSeconds = 0;
  unit.engageId = null;
}

/** 공격: 괴물·사냥감·다른 편 유닛·건물 하나를 쫓아가 친다. 같은 편 건물이면 강제 공격 (A 다음 건물 클릭) */
export function commandAttack(world: World, unitIds: readonly number[], targetId: number): boolean {
  if (world.outcome !== 'playing') return false;
  const target = findTarget(world, targetId);
  if (!target || target.hp <= 0) return false;
  const units = liveUnits(world, unitIds).filter((u) => u.id !== targetId);
  // 공격이 없는 치료병은 그쪽으로 공격하며 이동 (따라가며 아군을 고침)
  const at = 'width' in target ? { x: target.x, y: target.y } : { x: Math.round(target.x), y: Math.round(target.y) };
  for (const u of units) reorder(u, attackOf(u.kind) ? { type: 'attack', targetId } : { type: 'attackMove', target: at });
  return units.length > 0;
}

/** 공격하며 이동: 가는 길에 만나는 괴물과 싸운다 */
export function commandAttackMove(world: World, unitIds: readonly number[], target: Point): boolean {
  if (world.outcome !== 'playing' || !inBounds(world.map.grid, target.x, target.y)) return false;
  const units = movableUnits(world, unitIds);
  // 이동처럼 도착 칸을 나눠 준다 (한 점에 몰리지 않게, 11/26 사용자 제보). 나눠 준 칸에 못 가면 찍은 곳으로
  for (const [u, spot] of assignSpots(world, units, target)) {
    const reachable = spot !== undefined && pathToward(world, unitTile(u), spot, gateBreaker(u)) !== null;
    reorder(u, { type: 'attackMove', target: reachable ? spot : target });
  }
  return units.length > 0;
}

/** 수리: 다 지은 내 건물이나 다친 내 차량을 고친다 (지휘관·일꾼만, 미네랄이 듦) */
export function commandRepair(world: World, unitIds: readonly number[], targetId: number): boolean {
  if (world.outcome !== 'playing') return false;
  const units = liveUnits(world, unitIds).filter(canBuild);
  const vehicle = findUnit(world, targetId);
  if (vehicle) {
    if (!isVehicle(vehicle.kind) || vehicle.hp <= 0 || vehicle.hp >= vehicle.maxHp) return false;
    for (const u of units) reorder(u, { type: 'repairUnit', unitId: targetId });
    return units.length > 0;
  }
  const b = world.buildings.find((x) => x.id === targetId);
  if (!b || !b.complete || b.hp >= b.maxHp) return false;
  for (const u of units) reorder(u, { type: 'repair', buildingId: targetId });
  return units.length > 0;
}
