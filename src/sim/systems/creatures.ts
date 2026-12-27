import { BUILDINGS } from '../../data/buildings.ts';
import { CREATURES, GUARDIAN } from '../../data/monsters.ts';
import { isAirUnit } from '../../data/units.ts';
import { createCreature, isHarvesting, type Building, type Creature, type Unit } from '../entities.ts';
import { isPassable, tileIndex, type Point } from '../grid.ts';
import { findPath, findPathNextTo, findPathNextToRect, type EnterCost, type Walkable } from '../path.ts';
import { buildingAt, findUnit, isPrey, isWalkable, type World } from '../world.ts';
import { canStrike, distanceToBuilding, isArmedBuilding, strike, withinRange } from './combat.ts';
import { forgetProvoker, provoker } from './provoke.ts';
import { collideCrowd, collideUnitsWithMonsters, spreadAirborne, trackBlocked } from './spacing.ts';
import { canStepToward, skipPassedWaypoints } from '../steering.ts';
import { stormSpeed } from '../storm.ts';

/**
 * 괴물의 움직임 (기획.md 8-1). 생존형에서는 내 것만 노린다.
 * 혼합형(거울 적 + 괴물 공격, 7맵)에서는 나와 적 가운데 가까운 쪽을 친다 (2026-12-26 사용자 결정, isPrey). 거울 적 유닛·포탑도 괴물을 친다 (combat.ts).
 * 괴물: 맞으면 때린 유닛·포탑에게 간다 (provoke.ts). 아니면 가까이(aggroRange) 있는 노릴 유닛·건물, 없으면 가장 가까운 노릴 건물(없으면 유닛)로.
 *       벽은 노리지 않고, 길이 막혔을 때만 부수며 간다. 괴물끼리·유닛과는 겹쳐 지나간다.
 * 비행형(spec.flying): 길을 찾지 않고 목표로 곧장 난다. 벽·바위·물 위로 지나가고 유닛과 부딪히지 않는다.
 */

/** 막힌 칸을 부수며 지나가는 값 (칸 수로 셈): 이만큼 넘게 돌아가야 하면 부순다 */
const BREAK_COST = { wall: 15, building: 30 } as const;

/** 길을 다시 찾는 간격 (초). 괴물마다 조금씩 어긋나게 해서 한 틱에 몰리지 않게 */
const REPATH_SECONDS = 0.5;

type Target = { readonly unit: Unit } | { readonly building: Building };

function tileOf(p: { readonly x: number; readonly y: number }): Point {
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

function resolve(world: World, id: number | null): Target | null {
  if (id === null) return null;
  const unit = findUnit(world, id);
  if (unit && unit.hp > 0) return { unit };
  const building = world.buildings.find((b) => b.id === id);
  if (building && building.hp > 0) return { building };
  return null;
}

function targetId(t: Target): number {
  return 'unit' in t ? t.unit.id : t.building.id;
}

function distanceTo(c: Creature, t: Target): number {
  return 'unit' in t ? Math.hypot(t.unit.x - c.x, t.unit.y - c.y) : distanceToBuilding(t.building, c.x, c.y);
}

function isWall(b: Building): boolean {
  return BUILDINGS[b.kind].wall === true;
}

/** 나를 때릴 수 있는 것: 유닛, 다 지은 포탑 */
function fightsBack(t: Target): boolean {
  return 'unit' in t || isArmedBuilding(t.building);
}

/**
 * within 안의 가장 가까운 내 유닛·건물. 벽은 세지 않는다: 벽은 길이 막혔을 때만 부순다 (pathTo).
 * 싸우는 것(유닛·포탑)이 있으면 그것부터
 */
function nearestPlayerThing(world: World, c: Creature, within: number): Target | null {
  let best: Target | null = null;
  let bestD = within;
  for (const unit of world.units) {
    const d = Math.hypot(unit.x - c.x, unit.y - c.y);
    if (unit.hp > 0 && isPrey(world, unit.owner) && d <= bestD && canStrike(CREATURES[c.kind].attack!, unit)) {
      best = { unit };
      bestD = d;
    }
  }
  for (const building of world.buildings) {
    if (!isPrey(world, building.owner) || !isArmedBuilding(building)) continue;
    const d = distanceToBuilding(building, c.x, c.y);
    if (d <= bestD) {
      best = { building };
      bestD = d;
    }
  }
  return best ?? nearestBuilding(world, c, within);
}

/** within 안의 가장 가까운 내 건물 (벽 빼고) */
function nearestBuilding(world: World, c: Creature, within: number, walls = false): Target | null {
  let best: Target | null = null;
  let bestD = within;
  for (const building of world.buildings) {
    if (!isPrey(world, building.owner) || isWall(building) !== walls) continue;
    const d = distanceToBuilding(building, c.x, c.y);
    if (d <= bestD) {
      best = { building };
      bestD = d;
    }
  }
  return best;
}

/** 공격 목표: 가장 가까운 내 건물 → 가장 가까운 내 유닛 → 벽 */
function mainTarget(world: World, c: Creature): Target | null {
  return nearestBuilding(world, c, Infinity) ?? nearestPlayerThing(world, c, Infinity) ?? nearestBuilding(world, c, Infinity, true);
}

/** 건물 칸도 지나갈 수 있다고 보는 땅 (막히면 벽을 부수며 가는 길) */
function walkableThroughBuildings(world: World): Walkable {
  return (x, y) => isWalkable(world, x, y) || (isPassable(world.map.grid, x, y) && buildingAt(world, x, y) !== undefined);
}

/**
 * 목표까지의 길. 건물이 막은 칸도 지나갈 수 있되 값이 비싸다 (BREAK_COST): 조금 돌아 들어갈 틈이 있으면 돌고,
 * 꽉 막혔으면 그 길 위의 벽만 부순다 (walkCreature)
 */
function pathTo(world: World, from: Point, t: Target): Point[] | null {
  const through = walkableThroughBuildings(world);
  const cost: EnterCost = (x, y) => {
    const b = buildingAt(world, x, y);
    if (!b) return 0;
    return isWall(b) ? BREAK_COST.wall : BREAK_COST.building;
  };
  return 'building' in t ? findPathNextToRect(through, from, t.building, cost) : findPathNextTo(through, from, tileOf(t.unit), cost);
}

/**
 * 경로를 따라 걷는다. 다음 칸에 건물이 있으면 멈추고 그 건물을 목표로 삼는다 (벽 부수기).
 * 자원 등으로 막혔으면 길을 버리고 다음에 다시 찾는다.
 */
function walkCreature(world: World, c: Creature, distance: number): void {
  let left = distance;
  if (c.path.length > 0 && !c.retreating) {
    skipPassedWaypoints(world, c);
    const next = c.path[0]!;
    if (isWalkable(world, next.x, next.y) && !canStepToward(world, c, next)) {
      // 밀려나 모서리 뒤로 갔다: 길을 버리고 다음 틱에 다시 찾는다
      c.path = [];
      c.repathAt = 0;
      return;
    }
  }
  while (left > 0 && c.path.length > 0) {
    const next = c.path[0]!;
    if (!isWalkable(world, next.x, next.y)) {
      const wall = buildingAt(world, next.x, next.y);
      if (wall && !c.retreating) c.targetId = wall.id;
      if (c.retreating && wall) {
        // 물러가는 길에 건물이 있으면 그냥 지나간다 (막아 둔 벽에 갇혀 승리가 늦어지지 않게)
        c.x = next.x;
        c.y = next.y;
        c.path.shift();
        continue;
      }
      c.path = [];
      return;
    }
    const dx = next.x - c.x;
    const dy = next.y - c.y;
    const gap = Math.hypot(dx, dy);
    if (gap <= left) {
      c.x = next.x;
      c.y = next.y;
      c.path.shift();
      left -= gap;
    } else {
      c.x += (dx / gap) * left;
      c.y += (dy / gap) * left;
      left = 0;
    }
  }
}

/** 가장 가까운 괴물 입구 칸 */
function nearestExit(world: World, c: Creature): Point | undefined {
  const e = world.map.features.entrances;
  return [...e.north, ...e.east, ...e.west].sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
}

/** 날아서 그 점 쪽으로 distance 만큼 (비행형) */
function flyToward(c: Creature, to: Point, distance: number): void {
  const dx = to.x - c.x;
  const dy = to.y - c.y;
  const gap = Math.hypot(dx, dy);
  if (gap <= distance) {
    c.x = to.x;
    c.y = to.y;
    return;
  }
  c.x += (dx / gap) * distance;
  c.y += (dy / gap) * distance;
}

/** 목표의 가장 가까운 점 (건물이면 사각형 위) */
function nearestPointOf(c: Creature, t: Target): Point {
  if ('unit' in t) return { x: t.unit.x, y: t.unit.y };
  const b = t.building;
  return { x: Math.max(b.x, Math.min(c.x, b.x + b.width - 1)), y: Math.max(b.y, Math.min(c.y, b.y + b.height - 1)) };
}

function isFlyer(c: Creature): boolean {
  return CREATURES[c.kind].flying === true;
}

/** 물러가기: 입구로 걸어가 맵 밖으로. 도착하면 true (치운다) */
function stepRetreating(world: World, c: Creature, dt: number): boolean {
  const exit = nearestExit(world, c);
  if (!exit) return true;
  if (Math.hypot(exit.x - c.x, exit.y - c.y) < 0.6) return true;
  if (isFlyer(c)) {
    flyToward(c, exit, CREATURES[c.kind].speed * stormSpeed(world) * 1.2 * dt);
    return false;
  }
  if (c.path.length === 0) {
    const through = walkableThroughBuildings(world);
    c.path = findPath((x, y) => isWalkable(world, x, y), tileOf(c), exit) ?? findPath(through, tileOf(c), exit) ?? [];
    if (c.path.length === 0) return true; // 갈 길이 없으면 그냥 사라진다
  }
  walkCreature(world, c, CREATURES[c.kind].speed * stormSpeed(world) * 1.2 * dt);
  return false;
}

function canHit(c: Creature, t: Target): boolean {
  return canStrike(CREATURES[c.kind].attack!, 'unit' in t ? t.unit : t.building);
}

/**
 * 무엇을 칠지 (12/21 사용자 요청: 맞으면 때린 것에게).
 * 1. 지금 유닛·포탑을 때리는 중이면 계속
 * 2. 나나 둘레의 무리를 때린 것
 * 3. 때리던 건물·벽을 계속
 * 4. 가까이 있는 것 → 가던 것 → 본진
 */
function chooseTarget(world: World, c: Creature, given: Target | null): Target | null {
  const spec = CREATURES[c.kind];
  // 떠 있는 비행 유닛은 대공 공격이 없는 괴물이 못 맞힌다 (가던 중 날아오르면 놓는다)
  const current = given && canHit(c, given) ? given : null;
  const hitting = current !== null && withinRange(spec.attack!, distanceTo(c, current));
  if (hitting && fightsBack(current)) return current;
  // 침 뱉기: 사거리 안에 벽 말고 다른 것이 있으면 벽 너머로 쏜다
  const beyond = spec.overWalls ? nearestPlayerThing(world, c, spec.attack!.range) : null;
  if (beyond && fightsBack(beyond)) return beyond;
  const attacker = provoker(world, c);
  const provoked: Target | null = attacker ? ('width' in attacker ? { building: attacker } : { unit: attacker }) : null;
  if (provoked && canHit(c, provoked)) return provoked;
  if (beyond) return beyond;
  if (hitting) return current;
  return nearestPlayerThing(world, c, spec.aggroRange) ?? current ?? mainTarget(world, c);
}

function stepMonster(world: World, c: Creature, dt: number, now: number): void {
  const spec = CREATURES[c.kind];
  const attack = spec.attack!;
  let target = resolve(world, c.targetId);
  if (now >= c.repathAt || !target) {
    c.repathAt = now + REPATH_SECONDS + (c.id % 5) * 0.05;
    target = chooseTarget(world, c, target);
    if (target && !spec.flying && !withinRange(attack, distanceTo(c, target))) {
      let path = pathTo(world, tileOf(c), target);
      // 목표가 절벽 너머라 닿을 수 없으면 본진 목표로 (때린 것이면 다시 맞을 때까지 잊는다)
      if (path === null) {
        if (targetId(target) === c.provokedBy) forgetProvoker(c);
        const fallback = mainTarget(world, c);
        if (fallback && targetId(fallback) !== targetId(target)) {
          target = fallback;
          path = pathTo(world, tileOf(c), target);
        }
      }
      c.path = path ?? [];
    }
    c.targetId = target ? targetId(target) : null;
  }
  if (!target) return;
  if (withinRange(attack, distanceTo(c, target))) {
    c.path = [];
    if (c.cooldown <= 0) {
      strike(world, c, 'unit' in target ? target.unit : target.building, attack, 'building' in target);
      c.cooldown = attack.cooldown;
      // 자폭형: 한 번 터지면 끝
      if (spec.explodes) {
        c.hp = 0;
        c.spent = true;
      }
    }
    return;
  }
  const speed = spec.speed * stormSpeed(world);
  if (spec.flying) flyToward(c, nearestPointOf(c, target), speed * dt);
  else walkCreature(world, c, speed * dt);
}

/**
 * 신전 우두머리 (13맵, 12/27): 나든 적이든 집(신전) leash 칸 안에 들어온 것을 친다. 때린 것은 조금 더 멀리까지 쫓는다.
 * 할 일이 없으면 집으로 돌아가 낫는다 (멀리서 조금씩 깎아 잡지 못하게)
 */
function guardianTarget(world: World, c: Creature, home: Point): Target | null {
  const spec = CREATURES[c.kind];
  const attacker = provoker(world, c);
  if (attacker) {
    const t: Target = 'width' in attacker ? { building: attacker } : { unit: attacker };
    const far = 'width' in attacker ? distanceToBuilding(attacker, home.x, home.y) : Math.hypot(attacker.x - home.x, attacker.y - home.y);
    if (far <= GUARDIAN.leash + GUARDIAN.chaseExtra && canHit(c, t)) return t;
    forgetProvoker(c);
  }
  let best: Target | null = null;
  let bestD = spec.aggroRange;
  for (const unit of world.units) {
    const d = Math.hypot(unit.x - c.x, unit.y - c.y);
    if (unit.hp > 0 && d <= bestD && Math.hypot(unit.x - home.x, unit.y - home.y) <= GUARDIAN.leash && canStrike(spec.attack!, unit)) {
      best = { unit };
      bestD = d;
    }
  }
  for (const building of world.buildings) {
    const d = distanceToBuilding(building, c.x, c.y);
    if (d <= bestD && distanceToBuilding(building, home.x, home.y) <= GUARDIAN.leash) {
      best = { building };
      bestD = d;
    }
  }
  return best;
}

function stepGuardian(world: World, c: Creature, home: Point, dt: number, now: number): void {
  const attack = CREATURES[c.kind].attack!;
  let target = resolve(world, c.targetId);
  if (now >= c.repathAt || !target) {
    c.repathAt = now + REPATH_SECONDS;
    target = guardianTarget(world, c, home);
    c.targetId = target ? targetId(target) : null;
    if (target && !withinRange(attack, distanceTo(c, target))) c.path = pathTo(world, tileOf(c), target) ?? [];
    else if (!target) c.path = Math.hypot(home.x - c.x, home.y - c.y) > 0.5 ? (findPath((x, y) => isWalkable(world, x, y), tileOf(c), tileOf(home)) ?? []) : [];
  }
  if (target && withinRange(attack, distanceTo(c, target))) {
    c.path = [];
    if (c.cooldown <= 0) {
      strike(world, c, 'unit' in target ? target.unit : target.building, attack, 'building' in target);
      c.cooldown = attack.cooldown;
    }
    return;
  }
  if (!target && c.path.length === 0) {
    c.hp = Math.min(c.maxHp, c.hp + GUARDIAN.regenPerSecond * dt);
    return;
  }
  walkCreature(world, c, CREATURES[c.kind].speed * stormSpeed(world) * dt);
}

/** 신전 우두머리를 그 자리에 세운다 (13맵) */
export function spawnGuardian(world: World, at: Point): void {
  world.creatures.push(createCreature(world.nextId++, 'guardian', at, 1, at));
}

export function stepCreatures(world: World, dt: number, now: number): void {
  const gone: Creature[] = [];
  for (const c of world.creatures) {
    c.prevX = c.x;
    c.prevY = c.y;
    c.cooldown = Math.max(0, c.cooldown - dt);
    if (c.hp <= 0) continue;
    if (c.home) {
      stepGuardian(world, c, c.home, dt, now);
      continue;
    }
    if (c.retreating) {
      if (stepRetreating(world, c, dt)) gone.push(c);
    } else stepMonster(world, c, dt, now);
  }
  for (const c of gone) world.creatures.splice(world.creatures.indexOf(c), 1);
  spreadMonsters(world, dt);
}

/** 괴물끼리 부딪히기, 그리고 유닛과 부딪히기 (spacing.ts). 물러가는 괴물·자원 캐는 일꾼은 빠진다 (11/28 사용자) */
function spreadMonsters(world: World, dt: number): void {
  const all = world.creatures.filter((c) => c.hp > 0);
  spreadAirborne(all.filter(isFlyer), dt);
  const monsters = all.filter((c) => !isFlyer(c));
  // 때리느라 서 있는 괴물은 밀리지 않고, 뒤에 온 괴물이 옆으로 돌아 에워싼다
  collideCrowd(world, monsters.filter((c) => !c.retreating), dt, (c) => c.path.length === 0);
  collideUnitsWithMonsters(
    world,
    world.units.filter((u) => u.hp > 0 && !isHarvesting(u) && !isAirUnit(u.kind)), // 나는 유닛은 괴물과 부딪히지 않음
    monsters.filter((c) => !c.retreating),
  );
  for (const c of monsters) trackBlocked(c, CREATURES[c.kind].speed * dt, dt);
}

/** 칸 번호 (테스트·화면용) */
export function creatureTileIndex(world: World, c: Creature): number {
  const t = tileOf(c);
  return tileIndex(world.map.grid, t.x, t.y);
}
