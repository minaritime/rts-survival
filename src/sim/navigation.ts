import { isAirUnit, isGroundArmy } from '../data/units.ts';
import { unitTile, type Owner, type Unit } from './entities.ts';
import { inBounds, type Point } from './grid.ts';
import { findPath, findPathNextTo, findPathNextToRect, inRect, type Walkable } from './path.ts';
import { buildingAt, isWalkable, isWalkableFor, type World } from './world.ts';
import { isShielded } from './invader.ts';

/** 이 유닛이 부수고 지나갈 관문벽의 편. 적 병사·전차만 (일꾼은 못 나감: 진출은 병력이 한다, 12/03). 없으면 null */
export function gateBreaker(unit: Pick<Unit, 'owner' | 'kind'>): Owner | null {
  return unit.owner === 'enemy' && isGroundArmy(unit.kind) ? 'enemy' : null;
}

/**
 * from 칸에서 출발하는 유닛이 밟을 수 있는 칸.
 * 건물 자리 안에 서 있으면(자기 자리에 건물을 놓은 경우) 그 건물 칸은 걸어 나갈 수 있게 열어 준다.
 * breaker 가 있으면 그 편의 관문벽도 지나갈 칸으로 본다 (닿으면 부수고 지나감, units.walk)
 */
export function walkableFrom(world: World, from: Point, breaker: Owner | null = null, owner: Owner | null = null): Walkable {
  // 침략 모드 보호막: 내 유닛은 그 안을 못 지나간다
  const shielded = owner === 'player' && world.invader !== null;
  const base: Walkable = shielded ? (x, y) => isWalkableFor(world, x, y, breaker) && !isShielded(world, x, y) : (x, y) => isWalkableFor(world, x, y, breaker);
  const trappedIn = isWalkable(world, from.x, from.y) ? undefined : buildingAt(world, from.x, from.y);
  if (!trappedIn) return base;
  return (x, y) => base(x, y) || inRect(trappedIn, x, y);
}

/**
 * from 에서 target 쪽으로 가는 길.
 * target 이 밟을 수 있으면 그 칸까지, 막혀 있으면(자원·건물) 그 옆 칸까지. 갈 수 없으면 null.
 */
export function pathToward(world: World, from: Point, target: Point, breaker: Owner | null = null, owner: Owner | null = null): Point[] | null {
  const walkable = walkableFrom(world, from, breaker, owner);
  if (isWalkable(world, target.x, target.y)) return findPath(walkable, from, target);
  // 건물을 찍었으면 그 건물 둘레까지 (가운데 칸 옆은 전부 건물이라 길이 없음)
  const building = buildingAt(world, target.x, target.y);
  if (building) return findPathNextToRect(walkable, from, building);
  return findPathNextTo(walkable, from, target);
}

/**
 * 유닛이 goal 쪽으로 갈 길. 비행 유닛은 길을 찾지 않고 곧장 난다 (지도 안이면 그 점 하나, 12/24).
 * 땅 유닛은 pathToward (적 병사는 자기 관문벽을 부수고 지나가는 길). 갈 수 없으면 null
 */
export function routeFor(world: World, unit: Unit, goal: Point): Point[] | null {
  if (isAirUnit(unit.kind)) return inBounds(world.map.grid, goal.x, goal.y) ? [{ x: goal.x, y: goal.y }] : null;
  return pathToward(world, unitTile(unit), goal, gateBreaker(unit), unit.owner);
}
