import { isAirUnit, isSoldier, isVehicle, UNITS } from '../../data/units.ts';
import { MIN_DAMAGE, type UpgradeKind } from '../../data/upgrades.ts';
import {
  AUTO_ACQUIRE_EXTRA,
  BUILDING_ARMOR,
  BUILDING_ATTACK,
  CREATURE_ARMOR,
  LEASH_EXTRA,
  RANGE_SLACK,
  UNIT_ARMOR,
  attackOf,
  damageMultiplier,
  hitsTarget,
  type ArmorType,
  type AttackSpec,
} from '../../data/combat.ts';
import { goIdle, unitTile, weaponOf, type Building, type Creature, type Owner, type Unit } from '../entities.ts';
import type { Point } from '../grid.ts';
import { routeFor } from '../navigation.ts';
import { countsAsBase, findCreature, findUnit, isPrey, removeBuilding, stockOf, type World } from '../world.ts';
import { costOf, refund } from '../cost.ts';
import { forgetProvoker, provoke, provoker } from './provoke.ts';
import { refundResearch } from '../research.ts';
import { healInPlace, stepMedic } from './heal.ts';
import { spillGarrison } from './bunker.ts';
import { isVisibleAt } from '../vision.ts';
import { TICK_SECONDS } from '../../data/constants.ts';
import { NIGHT } from '../../data/environment.ts';
import { CREATURES } from '../../data/monsters.ts';
import { ENEMY_HIT_MEMORY } from '../../data/enemy.ts';
import { isUnderpowered, LOW_POWER_SPEED } from '../power.ts';
import { isShielded, onEnemyBuildingLost, onEnemyUnitLost } from '../invader.ts';
import { leaveCarcass } from './hunt.ts';

/**
 * 전투 (기획.md 3·5·6장 수치, data/combat.ts).
 * - 내 유닛: 공격 명령 / 공격하며 이동 / 가만히 있다가 사거리 안 괴물을 알아채고 싸움 (일꾼은 알아서 싸우지 않음)
 * - 포탑: 사거리 안 가장 가까운 괴물을 쏨
 * - 죽음: 유닛·건물·괴물을 치운다. 내 건물이 하나도 안 남으면 패배
 */

/** 점에서 건물 사각형까지 거리 (칸) */
export function distanceToBuilding(b: Building, x: number, y: number): number {
  const dx = Math.max(b.x - x, 0, x - (b.x + b.width - 1));
  const dy = Math.max(b.y - y, 0, y - (b.y + b.height - 1));
  return Math.hypot(dx, dy);
}

export function withinRange(spec: AttackSpec, distance: number): boolean {
  return distance <= spec.range + RANGE_SLACK;
}

/** 공격 한 번: 피해를 주고 화면 효과를 남긴다 */
export function strike(world: World, from: Point, target: Unit | Building | Creature, spec: AttackSpec, isBuilding: boolean): void {
  // 침략 모드 보호막 (처음 몇 분): 안의 적은 밖에서 때려도 안 다친다
  if (isUnit(from) && from.owner === 'player' && 'owner' in target && target.owner === 'enemy' && shieldCovers(world, target)) return;
  hit(world, from, target, spec, isBuilding);
  // 침략 모드 자폭형: 한 번 치면 터져 죽는다
  if (isUnit(from) && UNITS[from.kind].explodes) from.hp = 0;
  noteEnemyHit(world, from, target);
  if (!isBuilding && !('width' in target) && isFighter(from)) provoke(world, from, target);
  const to = 'width' in target ? { x: target.x + (target.width - 1) / 2, y: target.y + (target.height - 1) / 2 } : target;
  // 화염병·고정 전차의 범위 공격만 불덩이로 (괴물의 범위 공격은 보통 타격)
  const flame = spec.splash !== undefined && spec.projectile === undefined && isUnit(from);
  const kind = flame ? 'flame' : spec.projectile;
  world.shots.push({ fromX: from.x, fromY: from.y, toX: to.x, toY: to.y, tick: world.tick, melee: spec.range <= 1 && !flame, ...(kind ? { kind } : {}) });
  if (spec.splash !== undefined && isUnit(from)) splash(world, from, to, target, spec);
  // 괴물 범위 공격은 맞은 자리에서: 건물이면 때린 괴물 쪽 가장자리 (큰 건물 한가운데서 터지면 곁의 유닛이 안 다침)
  else if (spec.splash !== undefined && isCreatureAttacker(from)) creatureSplash(world, from, 'width' in target ? nearestPointOfRect(target, from) : to, target, spec);
}

/** 내 쪽이 적 유닛·건물을 때렸으면 적 머리가 알게 적어 둔다 (enemyArmy.defend 가 반응) */
function noteEnemyHit(world: World, from: Point, target: Unit | Building | Creature): void {
  if (!world.enemy || !('owner' in target) || target.owner !== 'enemy') return;
  // 내 유닛, 혼합형이면 괴물에게 맞은 것도 (집 병력이 괴물도 막으러 나옴)
  const byMonster = 'spent' in from;
  if (!byMonster && (!isUnit(from) || from.owner !== 'player')) return;
  const second = world.tick * TICK_SECONDS;
  // 괴물에게 맞은 일은 아직 기억 중인 내 공격 기록을 덮지 않는다 (내가 관문벽을 치는 동안 다른 곳에서 괴물이 물어도 집 병력이 나에게 감)
  const last = world.enemy.lastHit;
  if (byMonster && last && !last.byMonster && second - last.second <= ENEMY_HIT_MEMORY) return;
  const at = 'width' in target ? { x: target.x + (target.width - 1) / 2, y: target.y + (target.height - 1) / 2 } : target;
  world.enemy.lastHit = { x: at.x, y: at.y, attackerId: (from as Unit | Creature).id, second, byMonster };
}

/** 때린 쪽이 유닛·포탑인지 (괴물·테스트용 빈 점은 아님). 누구를 화나게 하는지는 provoke 가 편을 보고 정한다 */
function isFighter(from: Point | Unit | Building): from is Unit | Building {
  return 'id' in from && 'owner' in from;
}

/** 길을 막은 자기 관문벽을 친다 (적이 고원 밖으로 나갈 때, 12/03). 공격이 없는 유닛(치료병)은 무너질 때까지 기다린다 */
export function breakGate(world: World, unit: Unit, gate: Building): void {
  const spec = weaponOf(unit);
  if (!spec || unit.cooldown > 0) return;
  strike(world, unit, gate, spec, true);
  unit.cooldown = spec.cooldown;
}

/** 한 대: 공격 유형·업그레이드를 셈해 체력을 깎는다 */
function hit(world: World, from: Point, target: Unit | Building | Creature, spec: AttackSpec, isBuilding: boolean): void {
  const factor = isBuilding ? (spec.buildingFactor ?? 1) : 1;
  const raw = (spec.damage + attackBonus(world, from)) * factor * damageMultiplier(spec.type ?? 'normal', armorOf(target)) * monsterFury(world, from);
  const armor = armorBonus(world, target);
  // 방어 업그레이드로 깎일 때만 최소 피해를 둔다
  target.hp -= armor > 0 ? Math.max(MIN_DAMAGE, raw - armor) : raw;
}

/** 범위 공격 (화염병, 고정 전차): 맞은 곳 spec.splash 칸 안의 다른 적(괴물·다른 편 유닛)도 같은 피해. 같은 편은 안 다침 */
function splash(world: World, attacker: Unit, at: Point, main: Unit | Building | Creature, spec: AttackSpec): void {
  const radius = spec.splash ?? 0;
  for (const m of hostileMobiles(world, attacker.owner, spec)) {
    if (m === main || Math.hypot(m.x - at.x, m.y - at.y) > radius) continue;
    hit(world, attacker, m, spec, false);
  }
}

/**
 * 괴물의 범위 공격 (자폭형·우두머리, 9맵): 맞은 곳 spec.splash 칸 안의 다른 먹잇감 유닛(땅만 맞히면 나는 것은 빼고)과 건물도 같은 피해.
 * 건물은 자리 안 가장 가까운 점까지 거리로 잰다. 괴물끼리는 안 다침
 */
function creatureSplash(world: World, attacker: Creature, at: Point, main: Unit | Building | Creature, spec: AttackSpec): void {
  const radius = spec.splash ?? 0;
  // 신전 우두머리(13맵)는 나든 적이든 둘레를 함께 다치게 한다
  const prey = (owner: Owner): boolean => attacker.home !== null || isPrey(world, owner);
  for (const u of world.units) {
    if (u === main || u.hp <= 0 || !prey(u.owner) || !canStrike(spec, u)) continue;
    if (Math.hypot(u.x - at.x, u.y - at.y) <= radius) hit(world, attacker, u, spec, false);
  }
  for (const b of world.buildings) {
    if (b === main || b.hp <= 0 || !prey(b.owner)) continue;
    const p = nearestPointOfRect(b, at);
    if (Math.hypot(p.x - at.x, p.y - at.y) <= radius) hit(world, attacker, b, spec, true);
  }
}

/** 건물 자리(칸 가장자리까지) 안에서 그 점에 가장 가까운 점 */
function nearestPointOfRect(b: Building, at: Point): Point {
  return { x: Math.max(b.x - 0.5, Math.min(at.x, b.x + b.width - 0.5)), y: Math.max(b.y - 0.5, Math.min(at.y, b.y + b.height - 0.5)) };
}

/** 괴물 공격 배율: 뒤 공격일수록 강해진 만큼(power), 밤에는 +25% (기획.md 9장) */
function monsterFury(world: World, from: Point): number {
  if (!isCreatureAttacker(from)) return 1;
  return from.power * (world.night?.active ? NIGHT.monsterDamage : 1);
}

function isCreatureAttacker(from: Point): from is Creature {
  return 'spent' in from;
}

/** 공격 업그레이드: 때리는 쪽이 보병·차량이면 그 편의 단계만큼 (포탑·괴물은 0) */
function attackBonus(world: World, from: Point): number {
  return isUnit(from) ? upgradeOf(world, from, 'infantryAttack', 'vehicleAttack') : 0;
}

/** 방어 업그레이드: 맞는 쪽이 보병·차량이면 그 편의 단계만큼 피해를 줄인다 */
function armorBonus(world: World, target: Unit | Building | Creature): number {
  return isUnit(target) ? upgradeOf(world, target, 'infantryArmor', 'vehicleArmor') : 0;
}

/** 이 유닛이 받는 업그레이드 단계 (일꾼은 0) */
function upgradeOf(world: World, unit: Unit, infantry: UpgradeKind, vehicle: UpgradeKind): number {
  const done = world.upgrades[unit.owner];
  if (isSoldier(unit.kind)) return done[infantry];
  return isVehicle(unit.kind) ? done[vehicle] : 0;
}

function isUnit(x: Point | Unit | Building | Creature): x is Unit {
  return 'owner' in x && 'order' in x;
}

/** 맞는 쪽 장갑 */
export function armorOf(target: Unit | Building | Creature): ArmorType {
  if ('width' in target) return BUILDING_ARMOR;
  if ('owner' in target) return UNIT_ARMOR[target.kind];
  return CREATURE_ARMOR[target.kind];
}

/** 살아 있는 괴물 (들짐승은 빼고: 아무도 스스로 노리지 않음. 사냥·공격 명령으로만 친다) */
function liveMonsters(world: World): Creature[] {
  return world.creatures.filter((c) => c.hp > 0 && CREATURES[c.kind].wild !== true);
}

/** 보호막이 이 적 유닛·건물을 덮는지 (건물은 한가운데로) */
function shieldCovers(world: World, target: Unit | Building | Creature): boolean {
  if (!world.invader) return false;
  return 'width' in target ? isShielded(world, target.x + (target.width - 1) / 2, target.y + (target.height - 1) / 2) : isShielded(world, target.x, target.y);
}

/** 움직이는 싸움 상대: 괴물 또는 다른 편 유닛 */
type Mobile = Creature | Unit;

/** 나는 괴물인지 (비행형) */
export function isFlying(m: Mobile): boolean {
  if ('spent' in m) return CREATURES[m.kind].flying === true;
  // 비행 유닛도 폭풍에 내려앉아 있으면 땅에 있는 것 (storm.ts)
  return isAirUnit(m.kind) && !m.landed;
}

/** 이 공격이 맞힐 수 있는 상대인지: 나는 괴물은 대공 공격만, 대공 전용은 나는 괴물만 */
export function canStrike(spec: AttackSpec, target: Mobile | Building): boolean {
  return hitsTarget(spec, !isBuilding(target) && isFlying(target));
}

/** 이 편이 싸울 움직이는 상대: 괴물(물러가는 것 빼고) + 다른 편 유닛. spec 을 주면 그 공격이 맞힐 수 있는 것만 */
function hostileMobiles(world: World, owner: Owner, spec?: AttackSpec): Mobile[] {
  const foes: Mobile[] = liveMonsters(world);
  for (const u of world.units) if (u.hp > 0 && u.owner !== owner) foes.push(u);
  return spec ? foes.filter((m) => canStrike(spec, m)) : foes;
}

/** 길이 없던 상대를 다시 노려 보기까지 (초) */
const UNREACHABLE_SECONDS = 3;

/**
 * 이 거리 안에서 가장 가까운 상대 (skipId 와 sees 가 못 본다는 것은 뺌). 움직이는 상대 → 쏘는 건물(포탑) → 나머지 건물 차례 (스타처럼 싸우는 것부터).
 */
function nearestFoe(
  world: World,
  owner: Owner,
  spec: AttackSpec,
  x: number,
  y: number,
  within: number,
  skipId: number | null = null,
  sees: (t: Mobile | Building) => boolean = () => true,
): Mobile | Building | undefined {
  let best: Mobile | Building | undefined;
  let bestD = within;
  for (const c of hostileMobiles(world, owner, spec)) {
    if (c.id === skipId) continue;
    const d = Math.hypot(c.x - x, c.y - y);
    // 신전 우두머리(13맵)는 스스로 노리지 않는다: 서로 사거리 곁까지 왔을 때만 (곁길을 지나다 끌려 들어가지 않게, 근접 병사도 맞으면 받아치게). 공격 명령은 그대로
    const isGuardian = 'home' in c && c.home !== null;
    if (isGuardian && d > Math.max(spec.range, CREATURES.guardian.attack?.range ?? 0) + 1) continue;
    if ((d <= bestD || (isGuardian && !best)) && sees(c)) {
      best = c;
      bestD = d;
    }
  }
  if (best || spec.air === 'only') return best;
  let bestArmed = false;
  for (const b of world.buildings) {
    if (b.owner === owner || b.hp <= 0 || b.id === skipId) continue;
    const d = distanceToBuilding(b, x, y);
    const armed = isArmedBuilding(b);
    if (d > within || (bestArmed && !armed) || !sees(b)) continue;
    if ((armed && !bestArmed) || d <= bestD) {
      best = b;
      bestD = d;
      bestArmed = armed;
    }
  }
  return best;
}

/** id 로 싸움 상대 찾기: 괴물, 유닛, 건물 (id 는 판 전체에서 하나뿐) */
export function findTarget(world: World, id: number): Mobile | Building | undefined {
  return findCreature(world, id) ?? findUnit(world, id) ?? world.buildings.find((b) => b.id === id);
}

/** 다 지은 포탑이나 쏘는 보병이 탄 벙커 */
export function isArmedBuilding(b: Building): boolean {
  return b.complete && (BUILDING_ATTACK[b.kind] !== undefined || b.garrison.some((u) => attackOf(u.kind) !== undefined));
}

function isBuilding(t: Mobile | Building): t is Building {
  return 'width' in t;
}

/**
 * 상대에게 다가가 사거리 안이면 쏜다.
 * 쫓아갈 길이 없으면 false (상대를 놓아 줌). 사냥꾼의 사냥도 쓴다 (hunt.ts)
 */
export function engage(world: World, unit: Unit, target: Mobile): boolean {
  const spec = weaponOf(unit);
  if (!spec || !canStrike(spec, target)) return false;
  const d = Math.hypot(target.x - unit.x, target.y - unit.y);
  if (withinRange(spec, d)) {
    unit.path = []; // 그 자리에 선다
    if (unit.cooldown <= 0) {
      strike(world, unit, target, spec, false);
      unit.cooldown = spec.cooldown;
    }
    return true;
  }
  const goal = { x: Math.round(target.x), y: Math.round(target.y) };
  const end = unit.path.at(-1);
  if (end && Math.hypot(end.x - goal.x, end.y - goal.y) <= 1.5) return true; // 길이 아직 쓸 만함
  const path = routeFor(world, unit, goal);
  if (path === null) {
    // 벽 너머 등 갈 수 없는 상대: 잠시 잊는다 (안 그러면 다음 틱에 또 알아채서 길찾기를 되풀이)
    unit.unreachableId = target.id;
    unit.unreachableUntil = world.tick + UNREACHABLE_SECONDS * 20;
    return false;
  }
  unit.path = path;
  return true;
}

/** 상대가 건물이면 곁으로, 움직이는 것이면 쫓아가 친다. 갈 길이 없으면 false */
function engageAny(world: World, unit: Unit, target: Mobile | Building): boolean {
  return isBuilding(target) ? engageBuilding(world, unit, target) : engage(world, unit, target);
}

/**
 * 공격 명령: 정한 상대가 죽거나 사라지면 선다.
 * 내 건물도 될 수 있다 (강제 공격: 스타처럼 A 다음 내 건물을 누르면 부순다. 길을 트거나 자리를 비울 때)
 */
export function stepAttackOrder(world: World, unit: Unit, targetId: number): void {
  const target = findTarget(world, targetId);
  if (!target || target.hp <= 0 || target === unit || !engageAny(world, unit, target)) goIdle(unit);
}

/** 건물 곁(사거리 안)으로 가서 친다. 갈 길이 없으면 false */
function engageBuilding(world: World, unit: Unit, b: Building): boolean {
  const spec = weaponOf(unit);
  if (!spec) return false;
  if (withinRange(spec, distanceToBuilding(b, unit.x, unit.y))) {
    unit.path = [];
    if (unit.cooldown <= 0) {
      strike(world, unit, b, spec, true);
      unit.cooldown = spec.cooldown;
    }
    return true;
  }
  if (unit.path.length > 0) return true;
  const path = routeFor(world, unit, { x: b.x, y: b.y });
  if (path === null || path.length === 0) return false;
  unit.path = path;
  return true;
}

function distanceTo(unit: Unit, target: Mobile | Building): number {
  return isBuilding(target) ? distanceToBuilding(target, unit.x, unit.y) : Math.hypot(target.x - unit.x, target.y - unit.y);
}

/** 스스로 붙은 싸움: 상대가 사라졌거나 너무 멀어지면 놓아 준다. 계속 싸우면 true */
function keepEngaged(world: World, unit: Unit): boolean {
  if (unit.engageId === null) return false;
  const target = findTarget(world, unit.engageId);
  const spec = weaponOf(unit);
  if (!spec) return false;
  // 나를 때린 것은 사거리가 나보다 길어도 끝까지 쫓아간다 (포탑)
  const angry = unit.provokedBy === unit.engageId && provoker(world, unit) !== undefined;
  const tooFar = !target || (!angry && distanceTo(unit, target) > spec.range + LEASH_EXTRA);
  if (!target || target.hp <= 0 || tooFar || !engageAny(world, unit, target)) {
    if (angry) forgetProvoker(unit); // 갈 길이 없으면 다시 맞을 때까지 잊는다
    unit.engageId = null;
    unit.path = [];
    return false;
  }
  return true;
}

/**
 * 적 병사가 맞았다 (12/21): 싸우던 상대가 반격하지 않는 건물이거나 없으면 때린 것으로 바꾼다.
 * 유닛·포탑과 싸우는 중이면 그대로 (둘 다 위협이라 왔다 갔다 하지 않게)
 */
function turnOnProvoker(world: World, unit: Unit): void {
  if (unit.owner !== 'enemy') return;
  const attacker = provoker(world, unit);
  if (!attacker || attacker.id === unit.engageId) return;
  const now = unit.engageId === null ? undefined : findTarget(world, unit.engageId);
  if (now && now.hp > 0 && (!isBuilding(now) || isArmedBuilding(now))) return;
  unit.engageId = attacker.id;
  unit.path = [];
}

/** 사거리 + 2 안의 상대(괴물·다른 편)를 알아챈다 */
function acquire(world: World, unit: Unit): boolean {
  const spec = weaponOf(unit);
  if (!spec) return false;
  const skip = world.tick < unit.unreachableUntil ? unit.unreachableId : null;
  const found = nearestFoe(world, unit.owner, spec, unit.x, unit.y, spec.range + AUTO_ACQUIRE_EXTRA, skip);
  if (!found) return false;
  unit.engageId = found.id;
  return keepEngaged(world, unit);
}

/** 가만히 있는 유닛: 가까이 온 괴물과 싸운다 (일꾼은 일하는 유닛이라 알아서 싸우지 않음) */
export function stepIdleGuard(world: World, unit: Unit): void {
  if (unit.kind === 'worker' || unit.kind === 'hunter') return;
  if (unit.kind === 'medic') {
    stepMedic(world, unit, TICK_SECONDS);
    return;
  }
  turnOnProvoker(world, unit);
  if (!keepEngaged(world, unit)) acquire(world, unit);
}

/**
 * 위치 지키기: 움직이지 않고 사거리 안 상대만 친다 (쫓아가지 않음). 치료병은 사거리 안 아군만 고친다.
 * 명령을 받은 그 자리에 선다 (겹쳐 있었으면 벌어진 뒤, spacing.ts)
 */
export function stepHold(world: World, unit: Unit): void {
  if (unit.kind === 'medic') {
    healInPlace(world, unit, TICK_SECONDS);
    return;
  }
  const spec = weaponOf(unit);
  if (!spec) return;
  const kept = unit.engageId === null ? undefined : findTarget(world, unit.engageId);
  const target = kept && kept !== unit && canHit(world, unit, kept, spec)
    ? kept
    : nearestFoe(world, unit.owner, spec, unit.x, unit.y, spec.range + RANGE_SLACK, null, (t) => sees(world, unit, t));
  unit.engageId = target?.id ?? null;
  if (!target || unit.cooldown > 0) return;
  strike(world, unit, target, spec, isBuilding(target));
  unit.cooldown = spec.cooldown;
}

/** 사거리 안의 살아 있는, 보이는 상대인지 */
function canHit(world: World, unit: Unit, t: Mobile | Building, spec: AttackSpec): boolean {
  return t.hp > 0 && canStrike(spec, t) && withinRange(spec, distanceTo(unit, t)) && sees(world, unit, t);
}

/** 고정 모드 전차는 사거리가 시야보다 길어서 안개 속은 못 쏜다. 나머지는 늘 true */
function sees(world: World, unit: Unit, t: Mobile | Building): boolean {
  if (!unit.sieged || unit.owner !== 'player') return true;
  return isBuilding(t) ? isVisibleAt(world, t.x + (t.width - 1) / 2, t.y + (t.height - 1) / 2) : isVisibleAt(world, t.x, t.y);
}

/** 움직일 수 없는 유닛(고정 모드)의 공격 명령: 닿으면 쏘고, 안 닿으면 명령을 버리고 제자리에서 지킨다 */
export function stepRootedAttack(world: World, unit: Unit, targetId: number): void {
  const spec = weaponOf(unit);
  const target = findTarget(world, targetId);
  if (!spec || !target || target === unit || !canHit(world, unit, target, spec)) {
    goIdle(unit);
    return;
  }
  if (unit.cooldown > 0) return;
  strike(world, unit, target, spec, isBuilding(target));
  unit.cooldown = spec.cooldown;
}

/** 공격하며 이동: 괴물을 만나면 싸우고, 다 잡으면 다시 목적지로. 도착하면 선다 */
export function stepAttackMove(world: World, unit: Unit, target: Point): void {
  if (unit.kind !== 'medic') turnOnProvoker(world, unit);
  // 치료병: 가는 길에 다친 아군을 고치고, 없으면 목적지로
  if (unit.kind === 'medic' ? stepMedic(world, unit, TICK_SECONDS) : keepEngaged(world, unit) || acquire(world, unit)) return;
  if (unit.path.length > 0) return;
  const here = unitTile(unit);
  if (here.x === target.x && here.y === target.y) {
    goIdle(unit);
    return;
  }
  const path = routeFor(world, unit, target);
  if (path === null || path.length === 0) goIdle(unit);
  else unit.path = path;
}

/** 포탑: 사거리 안 가장 가까운 상대(괴물·다른 편 유닛)를 쏜다 */
export function stepTurrets(world: World, dt: number): void {
  for (const b of world.buildings) {
    const spec = BUILDING_ATTACK[b.kind];
    if (!spec || !b.complete) continue;
    b.cooldown = Math.max(0, b.cooldown - dt);
    // 전력이 모자라면 절반 빠르기로 쏜다 (대공포, 기획.md 4-1)
    const speed = isUnderpowered(world, b) ? LOW_POWER_SPEED : 1;
    if (b.cooldown <= 0 && fireFrom(world, b, b, spec)) b.cooldown = spec.cooldown / speed;
  }
}

/** 건물(포탑·벙커) 한가운데에서 shooter 가 쏜다. 쏠 상대가 없으면 false */
export function fireFrom(world: World, b: Building, shooter: Building | Unit, spec: AttackSpec): boolean {
  let best: Mobile | undefined;
  let bestD = Infinity;
  for (const c of hostileMobiles(world, b.owner, spec)) {
    const d = distanceToBuilding(b, c.x, c.y);
    if (withinRange(spec, d) && d < bestD) {
      best = c;
      bestD = d;
    }
  }
  const from = { ...shooter, x: b.x + (b.width - 1) / 2, y: b.y + (b.height - 1) / 2 };
  // 움직이는 상대가 없으면 사거리 안 다른 편 건물을 쏜다 (11/29 사용자 요청)
  const target = best ?? (spec.air === 'only' ? undefined : nearestFoeBuilding(world, b, spec));
  if (!target) return false;
  strike(world, from, target, spec, isBuilding(target));
  return true;
}

/** 포탑 사거리 안(칸 사이 거리)의 다른 편 건물 중 가장 가까운 것 */
function nearestFoeBuilding(world: World, turret: Building, spec: AttackSpec): Building | undefined {
  let best: Building | undefined;
  let bestD = Infinity;
  for (const o of world.buildings) {
    if (o.owner === turret.owner || o.hp <= 0) continue;
    const d = rectGap(turret, o);
    if (withinRange(spec, d) && d < bestD) {
      best = o;
      bestD = d;
    }
  }
  return best;
}

/** 두 건물 자리 사이 거리 (칸 한가운데 기준, 붙어 있으면 1) */
function rectGap(a: Building, b: Building): number {
  const dx = Math.max(0, a.x - (b.x + b.width - 1), b.x - (a.x + a.width - 1));
  const dy = Math.max(0, a.y - (b.y + b.height - 1), b.y - (a.y + a.height - 1));
  return Math.hypot(dx, dy);
}

/** 체력이 0 이 된 것을 치운다. 내 건물이 하나도 안 남으면 패배 (스타식, 2026-12-23) */
export function removeDead(world: World): void {
  for (let i = world.units.length - 1; i >= 0; i--) {
    const u = world.units[i]!;
    if (u.hp > 0) continue;
    world.units.splice(i, 1);
    if (u.owner === 'player') world.stats.unitsLost += 1;
    else {
      world.stats.enemyUnitsKilled += 1;
      onEnemyUnitLost(world, u.kind);
    }
  }
  let lostBuilding = false;
  for (const b of [...world.buildings]) {
    if (b.hp > 0) continue;
    for (const kind of b.trainQueue) refund(stockOf(world, b.owner), costOf(UNITS[kind]));
    refundResearch(world, b);
    removeBuilding(world, b);
    spillGarrison(world, b);
    if (b.owner === 'player') {
      world.stats.buildingsLost += 1;
      lostBuilding = true;
    } else {
      world.stats.enemyBuildingsDestroyed += 1;
      onEnemyBuildingLost(world, b);
    }
  }
  if (lostBuilding && world.outcome === 'playing' && !world.buildings.some((b) => b.owner === 'player')) world.outcome = 'defeat';
  // 13맵: 신전 우두머리도 잡아야 이긴다
  const guardianAlive = world.creatures.some((c) => c.home !== null && c.hp > 0);
  if (world.objective === 'annihilate' && world.outcome === 'playing' && !guardianAlive && !world.buildings.some((b) => b.owner === 'enemy' && countsAsBase(b))) {
    world.outcome = 'victory';
  }
  for (let i = world.creatures.length - 1; i >= 0; i--) {
    const c = world.creatures[i]!;
    if (c.hp > 0) continue;
    world.creatures.splice(i, 1);
    // 들짐승은 고기를 남긴다 (침략 모드 사냥, systems/hunt.ts). 잡은 괴물 수에는 안 셈
    if (CREATURES[c.kind].wild) leaveCarcass(world, c);
    else if (!c.spent) world.stats.monstersKilled += 1;
  }
}
