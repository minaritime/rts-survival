import { DEBRIS } from '../../data/resources.ts';
import { TUTORIAL_RULES } from '../../data/tutorial.ts';
import { isAirUnit, UNITS } from '../../data/units.ts';
import { mineSeconds, pathToFreeSide, stepHarvest } from './harvest.ts';
import { canGather, goIdle, isHarvesting, isRooted, isTouching, unitTile, type NodeKind, type Unit } from '../entities.ts';
import { stepGasHarvest } from './gasHarvest.ts';
import { gateBreaker, routeFor, walkableFrom } from '../navigation.ts';
import { findPath } from '../path.ts';
import { isWalkable, ownGateAt, removeNode, stockOf, type World } from '../world.ts';
import { stepBuild, stepRepair, stepRepairUnit } from './construction.ts';
import { boardArrived, stepBoard } from './bunker.ts';
import { stepSiege } from './siege.ts';
import { stepHunt } from './hunt.ts';
import { startQueued } from '../orderQueue.ts';
import { stormSpeed } from '../storm.ts';
import { breakGate, stepAttackMove, stepAttackOrder, stepHold, stepIdleGuard } from './combat.ts';
import { collideCrowd, spreadAirborne, trackBlocked } from './spacing.ts';
import { canStepToward, skipPassedWaypoints } from '../steering.ts';

/** 유닛 하나의 이동 속도 (칸/초). 폭풍 중에는 느려진다 */
function speedOf(world: World, unit: Unit): number {
  return UNITS[unit.kind].speed * stormSpeed(world);
}

/**
 * 다음 칸이 그사이 막혔으면(건물이 지어지는 등) 뚫고 가지 않는다.
 * 이동 명령이면 목적지까지 길을 다시 찾고, 못 찾으면 멈춘다.
 * 채집 명령이면 길만 비운다 (채집 처리가 다음에 다시 찾음).
 */
function handleBlockedPath(world: World, unit: Unit): void {
  unit.path = [];
  if (unit.order.type !== 'move') return; // 공격하며 이동은 다음 틱에 전투 처리가 다시 찾음
  const repath = routeFor(world, unit, unit.order.target);
  if (repath === null || repath.length === 0) goIdle(unit);
  else unit.path = repath;
}

/** 밀려나서 다음 칸이 모서리 뒤로 가려졌으면, 서 있는 칸부터 같은 목적지까지 길을 다시 찾는다 */
function rejoinPath(world: World, unit: Unit): void {
  const next = unit.path[0]!;
  const here = unitTile(unit);
  if (!isWalkable(world, here.x, here.y) || !isWalkable(world, next.x, next.y) || canStepToward(world, unit, next)) return;
  const path = findPath(walkableFrom(world, here, gateBreaker(unit), unit.owner), here, unit.path[unit.path.length - 1]!);
  if (path !== null && path.length > 0) unit.path = path;
  else handleBlockedPath(world, unit); // 목적지가 그사이 막혔다: 옛 길을 두면 틱마다 다시 찾게 된다
}

/** 비행 유닛: 길의 점들을 곧장 날아간다 (벽·절벽·건물을 넘음) */
function fly(unit: Unit, distance: number): void {
  let left = distance;
  while (left > 0 && unit.path.length > 0) {
    const next = unit.path[0]!;
    const gap = Math.hypot(next.x - unit.x, next.y - unit.y);
    if (gap <= left) {
      unit.x = next.x;
      unit.y = next.y;
      unit.path.shift();
      left -= gap;
    } else {
      unit.x += ((next.x - unit.x) / gap) * left;
      unit.y += ((next.y - unit.y) / gap) * left;
      left = 0;
    }
  }
}

/** 경로를 따라 distance 만큼 걷는다 */
function walk(world: World, unit: Unit, distance: number): void {
  if (isAirUnit(unit.kind)) {
    fly(unit, distance);
    return;
  }
  let left = distance;
  if (unit.path.length > 0) {
    skipPassedWaypoints(world, unit);
    rejoinPath(world, unit);
  }
  while (left > 0 && unit.path.length > 0) {
    const next = unit.path[0]!;
    // 건물 자리 안에 갇혀 있으면(자기 자리에 건물을 놓은 경우) 막힌 칸을 지나 걸어 나오게 둔다
    const here = unitTile(unit);
    const escaping = !isWalkable(world, here.x, here.y);
    const canStep = escaping ? walkableFrom(world, here)(next.x, next.y) : isWalkable(world, next.x, next.y);
    const gate = canStep ? undefined : ownGateAt(world, next.x, next.y, gateBreaker(unit));
    if (gate) {
      // 적이 나갈 때: 길을 막은 자기 관문벽을 부순다 (길은 그대로 두고, 무너지면 이어서 걷는다)
      breakGate(world, unit, gate);
      return;
    }
    if (!canStep) {
      handleBlockedPath(world, unit);
      if (unit.path.length === 0 || !isWalkable(world, unit.path[0]!.x, unit.path[0]!.y)) return;
      continue;
    }
    const dx = next.x - unit.x;
    const dy = next.y - unit.y;
    const gap = Math.hypot(dx, dy);
    if (gap <= left) {
      unit.x = next.x;
      unit.y = next.y;
      unit.path.shift();
      left -= gap;
    } else {
      unit.x += (dx / gap) * left;
      unit.y += (dy / gap) * left;
      left = 0;
    }
  }
}

/** 잔해 뒤지기 시간. 튜토리얼 동안은 짧다 */
function searchSeconds(world: World): number {
  return DEBRIS.searchSeconds * (world.tutorialRules ? TUTORIAL_RULES.workTimeFactor : 1);
}

/** 한 번 일하는 데 걸리는 시간 (화면의 진행 막대) */
export function workSecondsFor(world: World, kind: NodeKind): number {
  return kind === 'debris' ? searchSeconds(world) : mineSeconds(world);
}

/** 채집 명령: 옆에 붙어 있으면 일하고, 아니면 다가간다 */
function stepGather(world: World, unit: Unit, nodeId: number, dt: number): void {
  const node = world.nodes.find((n) => n.id === nodeId);
  if (!node || node.amount <= 0 || !canGather(unit, node.kind)) {
    goIdle(unit);
    return;
  }
  // 미네랄은 들고 사령부까지 나른다 (harvest.ts)
  if (node.kind === 'mineral') {
    stepHarvest(world, unit, node, dt);
    return;
  }
  // 잔해는 곁에서 뒤지면 미네랄이 바로 들어온다
  if (unit.path.length > 0) return; // 아직 가는 중

  if (!isTouching(unitTile(unit), node)) {
    const path = pathToFreeSide(world, unit, node);
    if (path === null || path.length === 0) goIdle(unit);
    else unit.path = path;
    return;
  }
  unit.workSeconds += dt;
  if (unit.workSeconds + 1e-9 < searchSeconds(world)) return;
  stockOf(world, unit.owner).mineral += node.amount;
  if (unit.owner === 'player') world.stats.debrisLooted += 1;
  removeNode(world, node);
  goIdle(unit);
}

export function stepUnits(world: World, dt: number): void {
  for (const unit of world.units) {
    unit.prevX = unit.x;
    unit.prevY = unit.y;
    unit.cooldown = Math.max(0, unit.cooldown - dt);
    // 폭풍에 내려앉은 비행 유닛은 아무것도 못 한다 (명령과 길은 두었다가 그치면 이어 감, storm.ts)
    if (unit.hp <= 0 || unit.landed || stepSiege(world, unit, dt)) continue;
    if (unit.order.type === 'idle' && unit.orderQueue.length > 0) startQueued(world, unit);
    walk(world, unit, speedOf(world, unit) * dt);

    const order = unit.order;
    switch (order.type) {
      case 'idle':
        stepIdleGuard(world, unit);
        break;
      case 'move':
        if (unit.path.length === 0) goIdle(unit);
        break;
      case 'gather':
        stepGather(world, unit, order.nodeId, dt);
        break;
      case 'gatherGas':
        stepGasHarvest(world, unit, order.buildingId, dt);
        break;
      case 'build':
        stepBuild(world, unit, order.buildingId, dt);
        break;
      case 'repair':
        stepRepair(world, unit, order.buildingId, dt);
        break;
      case 'repairUnit':
        stepRepairUnit(world, unit, order.unitId, dt);
        break;
      case 'board':
        stepBoard(world, unit, order.buildingId);
        break;
      case 'attack':
        stepAttackOrder(world, unit, order.targetId);
        break;
      case 'attackMove':
        stepAttackMove(world, unit, order.target);
        break;
      case 'hold':
        stepHold(world, unit);
        break;
      case 'hunt':
        stepHunt(world, unit, order.herd, dt);
        break;
    }
  }
  boardArrived(world);
  // 유닛끼리 충돌 (spacing.ts). 미네랄을 캐는 유닛은 스타처럼 빠진다 (일꾼끼리 막혀 채집이 느려지지 않게)
  // 위치 지키는 유닛과 고정 모드 전차는 밀리지 않고 다른 유닛을 막는다 (12/03 사용자 요청)
  collideCrowd(world, world.units.filter((u) => u.hp > 0 && !isHarvesting(u) && !isAirUnit(u.kind)), dt, (u) => u.order.type === 'hold' || isRooted(u));
  // 나는 유닛은 땅과 부딪히지 않고 저희끼리만 살짝 벌어진다 (내려앉은 것은 그 자리에)
  spreadAirborne(world.units.filter((u) => u.hp > 0 && isAirUnit(u.kind) && !u.landed), dt);
  for (const u of world.units) trackBlocked(u, speedOf(world, u) * dt, dt);
}
