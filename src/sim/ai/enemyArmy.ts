import { ENEMY, ENEMY_ATTACK, ENEMY_SURPLUS, POWER, ENEMY_HIT_MEMORY } from '../../data/enemy.ts';
import { isGroundArmy, UNITS, type TrainableKind } from '../../data/units.ts';
import { commandAttack, commandAttackMove, commandMove, commandTrain, missingUnitRequirement } from '../commands.ts';
import { goIdle, unitTile, type Unit } from '../entities.ts';
import { pathToward } from '../navigation.ts';
import { sightScale } from '../vision.ts';
import type { Point } from '../grid.ts';
import { between, nextRandom } from '../random.ts';
import { costOf } from '../cost.ts';
import { distanceToBuilding } from '../systems/combat.ts';
import { attackOf } from '../../data/combat.ts';
import { countsAsBase, findUnit, isPrey, isWalkable, type EnemyState, type World } from '../world.ts';
import { enemyBuildings } from './enemyQuery.ts';
import { guardPostOf, guardsRelays, recallStrays, relayThreat } from './relayGuard.ts';

/**
 * 거울 적의 병력 (기획.md 8-2). **적은 내 병력·건물 수를 모른다** (2026-11-26 사용자 확정: 완전히 따로 생각한다):
 * - 공격 규모(힘)를 스스로 정해(시드 난수) 그만큼 모이면 간다. 보낼 때마다 다음 규모가 는다
 * - 인내심 시각이 지나면 최소 병력만 돼도 간다
 * - 어디로: 공격대가 본(sightRadius 안) 내 것을 친다. 못 봤으면 지도에서 아는 곳(내 시작 자리, 확장 자리)을 차례로 찾아간다
 * - 생산: 다음 공격 규모 + 수비 병력까지. 병사 일부는 돌격병. 미네랄이 남으면 수비 병력, 그다음 공격 규모를 키운다
 * - 수비 병력(guardSize): 공격에 안 보내고 집에 남긴다
 * - 수비: 적 건물 곁에 온 내 유닛은 적이 볼 수 있으니 막으러 나온다. 맞으면 늘 반응한다(12/03), 병력이 없으면 일꾼이 맞선다
 */

/** 내 유닛이 적 건물에 이만큼 가까우면 수비하러 나온다 */
const DEFEND_RADIUS = 12;
const HIT_MEMORY = ENEMY_HIT_MEMORY;
/** 병력이 없을 때 일꾼 수비: 때린 유닛 radius 칸 안 일꾼이 맞서고, 때린 것이 사령부에서 leash 칸 넘게 멀어지면 돌아간다 */
const WORKER_DEFENSE = { radius: 8, leash: 10 } as const;
/** 길 열러 가는 병력의 목적지가 지을 자리에서 이만큼 안이면 이미 가는 중으로 본다 (도착 칸을 나눠 줘서 조금 어긋남) */
const OPEN_WAY_SLACK = 4;
/** 집결지에서 이보다 멀리 쉬고 있는 병력은 집결지로 부른다 */
const RALLY_SLACK = 4;

function powerOf(kind: string): number {
  return POWER[kind] ?? 0;
}

function armyPower(units: readonly Unit[]): number {
  return units.reduce((sum, u) => sum + powerOf(u.kind), 0);
}

/** 공격에 나가지 않은(집에 있는) 병사 */
export function homeArmy(world: World, enemy: EnemyState): Unit[] {
  return world.units.filter((u) => u.owner === 'enemy' && u.hp > 0 && isArmyKind(u.kind) && !enemy.attackers.includes(u.id));
}

/** 판 시작: 첫 공격 시각·규모·인내심을 시드 난수로 */
export function planFirstAttack(world: World, enemy: EnemyState): void {
  enemy.waveSize = between(world, ENEMY_ATTACK.firstWave);
  setAttackTime(world, enemy, between(world, ENEMY_ATTACK.firstEarliest));
  // 지키기만 하는 적 (침략 모드): 병력은 모으되 보내지 않는다
  if (enemy.plan.defendOnly) enemy.nextAttackAt = Infinity;
}

function setAttackTime(world: World, enemy: EnemyState, earliest: number): void {
  enemy.nextAttackAt = earliest;
  enemy.patienceUntil = earliest + between(world, ENEMY_ATTACK.patience);
}

/** 집 병력이 지금 공격하러 갈 만한가 (내 병력과 상관없이 스스로 정한 규모로만) */
export function readyToAttack(enemy: EnemyState, now: number, home: readonly Unit[]): boolean {
  if (now < enemy.nextAttackAt) return false;
  // 수비 병력만큼은 집에 남기므로 보낼 수 있는 힘에서 뺀다
  const power = armyPower(home) - enemy.guardSize;
  if (power < ENEMY_ATTACK.minArmy) return false;
  return power >= enemy.waveSize || now >= enemy.patienceUntil;
}

/** 병영마다 병사를 뽑는다 (집 병력 + 줄에 선 것이 다음 공격 규모에 닿을 때까지). spare = 쓸 수 있는 미네랄 */
export function trainSoldiers(world: World, enemy: EnemyState, spare: number): void {
  let power = armyPower(homeArmy(world, enemy));
  for (const b of enemyBuildings(world)) for (const k of b.trainQueue) power += powerOf(k);
  if (power >= soldierTarget(enemy) && spare - ENEMY_SURPLUS.reserve >= UNITS.rifleman.mineral) growTarget(enemy);
  const want = soldierTarget(enemy);
  // 공장 먼저: 가스는 전차에 쓴다 (병영만 돌면 가스가 쌓임)
  const producers = [...enemyBuildings(world)].sort((a, b) => Number(b.kind === 'factory') - Number(a.kind === 'factory'));
  for (const b of producers) {
    if (power >= want) return;
    if (!b.complete || b.trainQueue.length > 0) continue;
    if (b.kind === 'factory') {
      // 공장: 고등 연구소와 결정이 있으면 중장 보행기 (10맵부터, 12/26 사용자 확정), 아니면 차량 연구소를 다 지었고 값이 되면 포격 전차 (6맵부터)
      const kind = (['walker', 'tank'] as const).find((k) => canAffordUnit(world, enemy, k, spare));
      if (kind && commandTrain(world, b.id, kind)) {
        spare -= UNITS[kind].mineral;
        power += powerOf(kind);
      }
      continue;
    }
    if (b.kind !== 'barracks') continue;
    const kind = pickSoldier(world, enemy, spare);
    if (kind && commandTrain(world, b.id, kind)) {
      spare -= UNITS[kind].mineral;
      power += powerOf(kind);
    }
  }
}

/** 그 차량의 조건 건물이 있고 값(미네랄은 spare 안에서)이 되는지 */
function canAffordUnit(world: World, enemy: EnemyState, kind: TrainableKind, spare: number): boolean {
  const cost = costOf(UNITS[kind]);
  return spare >= cost.mineral && enemy.stock.gas >= cost.gas && enemy.stock.crystal >= (cost.crystal ?? 0) && missingUnitRequirement(world, kind, 'enemy') === null;
}

/** 적 병력으로 세는 유닛: 보병 + 포격 전차 + 중장 보행기 */
function isArmyKind(kind: TrainableKind): boolean {
  return isGroundArmy(kind);
}

/** 집에 모아 둘 힘: 다음 공격 규모 + 수비 병력 */
function soldierTarget(enemy: EnemyState): number {
  return Math.min(ENEMY_ATTACK.maxArmy, enemy.waveSize) + enemy.guardSize;
}

/** 다 모았는데 미네랄이 남았다: 수비 병력을 먼저 채우고, 그다음 공격 규모를 키운다 */
function growTarget(enemy: EnemyState): void {
  if (enemy.guardSize < ENEMY_SURPLUS.guardMax) enemy.guardSize += 1;
  else if (enemy.waveSize < ENEMY_ATTACK.maxArmy) enemy.waveSize += 1;
}

/**
 * 병사 고르기 (난수는 늘 한 번만 뽑는다: 같은 시드면 같은 판).
 * 보병 연구소가 있으면 돌격병·화염병을 섞고, 집 병력 soldiersPerMedic 마다 치료병 하나. 가스·미네랄이 모자라면 소총병
 */
function pickSoldier(world: World, enemy: EnemyState, spare: number): TrainableKind | null {
  const r = nextRandom(world);
  const teched = missingUnitRequirement(world, 'assault', 'enemy') === null;
  const hasGas = (k: TrainableKind): boolean => enemy.stock.gas >= costOf(UNITS[k]).gas;
  const kind: TrainableKind = !teched
    ? 'rifleman'
    : hasGas('medic') && wantsMedic(world, enemy)
      ? 'medic'
      : r < ENEMY_ATTACK.assaultChance
        ? 'assault'
        : r < ENEMY_ATTACK.assaultChance + ENEMY_ATTACK.flamerChance && hasGas('flamer')
          ? 'flamer'
          : 'rifleman';
  const cost = costOf(UNITS[kind]);
  if (spare >= cost.mineral && enemy.stock.gas >= cost.gas) return kind;
  return spare >= UNITS.rifleman.mineral ? 'rifleman' : null;
}

/** 치료병이 집 병력 soldiersPerMedic 마다 하나보다 적으면 true (뽑는 중인 것 포함) */
function wantsMedic(world: World, enemy: EnemyState): boolean {
  const home = homeArmy(world, enemy);
  let medics = home.filter((u) => u.kind === 'medic').length;
  for (const b of enemyBuildings(world)) medics += b.trainQueue.filter((k) => k === 'medic').length;
  return medics < Math.floor(home.length / ENEMY_ATTACK.soldiersPerMedic);
}

export function controlArmy(world: World, enemy: EnemyState, now: number): void {
  const army = homeArmy(world, enemy);
  // 침략 모드: 집에서 너무 멀리 나간 병사는 먼저 돌려보낸다
  if (guardsRelays(world, enemy)) recallStrays(world, enemy, army);
  // 맞거나 집에 들어오면 늘 반응한다 (공격대가 나가 있어도 집 병력이, 병력이 없으면 일꾼이. 12/03 사용자 요청)
  const defending = defend(world, enemy, army, now);
  workersFightBack(world, enemy, army, now);
  if (enemy.attackers.length > 0) {
    stepAttack(world, enemy, now);
    return;
  }
  if (defending) return;
  if (readyToAttack(enemy, now, army)) {
    launch(world, enemy, army);
    return;
  }
  if (guardsRelays(world, enemy)) {
    sendToPosts(world, enemy, army);
    return;
  }
  const stray = army.filter(
    (u) => u.order.type === 'idle' && u.engageId === null && Math.hypot(u.x - enemy.plan.rally.x, u.y - enemy.plan.rally.y) > RALLY_SLACK,
  );
  if (stray.length > 0) commandMove(world, stray.map((u) => u.id), enemy.plan.rally);
}

/** 침략 모드: 쉬는 병력을 저마다 지킬 자리(중계탑 곁·집결지)로 */
function sendToPosts(world: World, enemy: EnemyState, army: readonly Unit[]): void {
  const posts = guardPostOf(world, enemy, army);
  const groups = new Map<Point, number[]>();
  for (const u of army) {
    const post = posts.get(u.id);
    if (!post || u.order.type !== 'idle' || u.engageId !== null || Math.hypot(u.x - post.x, u.y - post.y) <= RALLY_SLACK) continue;
    groups.set(post, [...(groups.get(post) ?? []), u.id]);
  }
  for (const [post, ids] of groups) commandMove(world, ids, post);
}

/** 집 병력을 공격대로 보낸다. 다음 공격 규모는 이번보다 크게 */
function launch(world: World, enemy: EnemyState, army: readonly Unit[]): void {
  const squad = withoutGuards(enemy, army);
  enemy.attackers = squad.map((u) => u.id);
  enemy.attackSize = squad.length;
  enemy.attacksLaunched += 1;
  enemy.scoutIndex = 0;
  enemy.waveSize = Math.min(ENEMY_ATTACK.maxArmy, Math.max(enemy.waveSize, armyPower(squad)) + between(world, ENEMY_ATTACK.waveGrowth));
  commandAttackMove(world, enemy.attackers, scoutPoints(world)[0]!);
}

/**
 * 일꾼이 닿지 못하는(관문벽 밖) 자리로 쉬는 집 병력을 보내 길을 연다 (가는 길의 벽을 부숨, 12/03).
 * 보낼 병력이 있거나 이미 가는 중이면 true
 */
export function openWayTo(world: World, enemy: EnemyState, at: Point): boolean {
  const home = homeArmy(world, enemy).filter((u) => attackOf(u.kind) !== undefined);
  // 병사도 못 가는 자리(벽 말고 다른 것에 막힘)면 열 길이 없다 → 대본이 그 줄을 건너뛰게 false
  if (home.length === 0 || pathToward(world, unitTile(home[0]!), at, 'enemy') === null) return false;
  const going = home.some((u) => u.order.type === 'attackMove' && Math.hypot(u.order.target.x - at.x, u.order.target.y - at.y) <= OPEN_WAY_SLACK);
  if (going) return true;
  const idle = home.filter((u) => u.order.type === 'idle' && u.engageId === null);
  if (idle.length > 0) commandAttackMove(world, idle.map((u) => u.id), at);
  return true;
}

/** 집결지에 가까운 병사부터 수비 병력(guardSize 힘)만큼 남기고 나머지 */
function withoutGuards(enemy: EnemyState, army: readonly Unit[]): Unit[] {
  const { x, y } = enemy.plan.rally;
  const byRally = [...army].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  let kept = 0;
  return byRally.filter((u) => {
    if (kept >= enemy.guardSize) return true;
    kept += powerOf(u.kind);
    return false;
  });
}

/**
 * 공격 중: 절반 이하로 줄면 물러나고 쉬는 시간을 둔다.
 * 쉬게 된 공격대는 본 내 것 중 가장 가까운 곳으로, 본 것이 없으면 아는 곳을 차례로 찾아간다
 */
function stepAttack(world: World, enemy: EnemyState, now: number): void {
  const alive = new Set(world.units.filter((u) => u.hp > 0).map((u) => u.id));
  enemy.attackers = enemy.attackers.filter((id) => alive.has(id));
  const squad = world.units.filter((u) => enemy.attackers.includes(u.id));
  if (squad.length === 0 || squad.length <= enemy.attackSize * ENEMY.retreatRatio) {
    commandMove(world, enemy.attackers, enemy.plan.rally);
    enemy.attackers = [];
    enemy.attackSize = 0;
    setAttackTime(world, enemy, now + between(world, ENEMY_ATTACK.regroup));
    return;
  }
  const idle = squad.filter((u) => u.order.type === 'idle' && u.engageId === null);
  if (idle.length === 0) return;
  const lead = squad[0]!;
  const seen = seenTarget(world, squad, lead);
  if (seen) {
    commandAttackMove(world, idle.map((u) => u.id), seen);
    return;
  }
  const points = scoutPoints(world);
  const here = points[enemy.scoutIndex % points.length]!;
  if (Math.hypot(lead.x - here.x, lead.y - here.y) <= ENEMY_ATTACK.arriveRadius) enemy.scoutIndex += 1;
  commandAttackMove(world, idle.map((u) => u.id), points[enemy.scoutIndex % points.length]!);
}

/** 공격대 누군가의 시야 안에 있는 내 건물(먼저)·유닛 중 선두에 가장 가까운 것 */
function seenTarget(world: World, squad: readonly Unit[], lead: Unit): Point | undefined {
  const r = ENEMY_ATTACK.sightRadius * sightScale(world, false); // 밤·폭풍에는 적도 덜 본다
  const building = world.buildings
    .filter((b) => b.owner === 'player' && squad.some((u) => distanceToBuilding(b, u.x, u.y) <= r))
    .sort((a, b) => distanceToBuilding(a, lead.x, lead.y) - distanceToBuilding(b, lead.x, lead.y))[0];
  if (building) return { x: building.x, y: building.y };
  const unit = world.units
    .filter((m) => m.owner === 'player' && m.hp > 0 && squad.some((u) => Math.hypot(u.x - m.x, u.y - m.y) <= r))
    .sort((a, b) => Math.hypot(a.x - lead.x, a.y - lead.y) - Math.hypot(b.x - lead.x, b.y - lead.y))[0];
  return unit ? { x: Math.round(unit.x), y: Math.round(unit.y) } : undefined;
}

/** 지도에서 아는 곳: 내 시작 자리, 그다음 확장 자리를 내 시작 자리에서 가까운 차례로 */
function scoutPoints(world: World): Point[] {
  const start = world.map.features.start;
  const others = [...(world.enemy?.plan.expansions ?? [])].sort(
    (a, b) => Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y),
  );
  return [start, ...others];
}

/**
 * 수비. 보냈으면(지킬 곳이 있으면) true
 * - 맞았으면(HIT_MEMORY 초 안) 맞은 자리로. 관문벽이 맞았으면 벽 안쪽에서 쏘게 된다 (때린 쪽으로 가면 벽을 스스로 부숨)
 * - 아니면 집(관문벽을 안 부수고 갈 수 있는 곳) 안, 적 건물 곁에 들어온 내 유닛 쪽으로
 */
function defend(world: World, enemy: EnemyState, army: readonly Unit[], now: number): boolean {
  // 침략 모드: 중계탑이 위험하면 그쪽이 먼저 (12/30 사용자)
  const relay = guardsRelays(world, enemy) ? relayThreat(world, recentHit(enemy, now)) : undefined;
  const target = relay ?? hitAtHome(world, enemy, now) ?? intruderAtHome(world);
  if (!target) return false;
  const idle = army.filter((u) => u.order.type !== 'attackMove' && u.engageId === null);
  if (idle.length > 0) commandAttackMove(world, idle.map((u) => u.id), target);
  return true;
}

/** 집(적 건물 곁)에서 맞은 자리. 공격대가 밖에서 맞은 것에는 집 병력이 가지 않는다 */
function hitAtHome(world: World, enemy: EnemyState, now: number): Point | undefined {
  const at = recentHit(enemy, now);
  return at && enemyBuildings(world).some((b) => distanceToBuilding(b, at.x, at.y) <= DEFEND_RADIUS) ? at : undefined;
}

function recentHit(enemy: EnemyState, now: number): Point | undefined {
  const hit = enemy.lastHit;
  if (!hit || now - hit.second > HIT_MEMORY) return undefined;
  return { x: Math.round(hit.x), y: Math.round(hit.y) };
}

/** 집 안(관문벽을 안 부수고 닿는 곳)에서 적 건물 곁에 온 내 유닛(혼합형이면 괴물도). 관문벽 밖에 서 있는 것만으로는 나오지 않는다 */
function intruderAtHome(world: World): Point | undefined {
  const buildings = enemyBuildings(world).filter(countsAsBase);
  const atBase = (p: Point): boolean => buildings.some((b) => distanceToBuilding(b, p.x, p.y) <= DEFEND_RADIUS);
  const near: Point[] = world.units.filter((u) => u.owner === 'player' && u.hp > 0 && atBase(u));
  // 혼합형이면 들어온 괴물도 막는다
  if (isPrey(world, 'enemy')) near.push(...world.creatures.filter((c) => c.hp > 0 && atBase(c)));
  if (near.length === 0) return undefined;
  const home = homeTiles(world);
  const grid = world.map.grid;
  const inside = near.find((u) => home.has(Math.round(u.y) * grid.width + Math.round(u.x)));
  return inside ? { x: Math.round(inside.x), y: Math.round(inside.y) } : undefined;
}

/** 적 사령부에서 관문벽을 안 부수고 걸어 닿는 칸 (칸 번호 y*width+x) */
function homeTiles(world: World): Set<number> {
  const grid = world.map.grid;
  const seen = new Set<number>();
  const queue: Point[] = [];
  for (const cc of enemyBuildings(world).filter((b) => b.kind === 'commandCenter')) {
    for (let y = cc.y - 1; y <= cc.y + cc.height; y++) {
      for (let x = cc.x - 1; x <= cc.x + cc.width; x++) queue.push({ x, y });
    }
  }
  while (queue.length > 0) {
    const { x, y } = queue.pop()!;
    const key = y * grid.width + x;
    if (seen.has(key) || !isWalkable(world, x, y)) continue;
    seen.add(key);
    queue.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
  return seen;
}

/**
 * 집 병력이 없을 때 맞으면 곁 일꾼들이 때린 유닛에 맞선다. 때린 것이 사령부에서 멀어지면 일하러 돌아간다
 */
function workersFightBack(world: World, enemy: EnemyState, army: readonly Unit[], now: number): void {
  const centers = enemyBuildings(world).filter((b) => b.kind === 'commandCenter');
  const nearBase = (p: Point): boolean => centers.some((b) => distanceToBuilding(b, p.x, p.y) <= WORKER_DEFENSE.leash);
  for (const w of world.units) {
    if (w.owner !== 'enemy' || w.kind !== 'worker' || w.order.type !== 'attack') continue;
    const target = findUnit(world, w.order.targetId);
    if (!target || target.hp <= 0 || !nearBase(target)) goIdle(w);
  }
  if (army.length > 0 || !recentHit(enemy, now)) return;
  const attacker = findUnit(world, enemy.lastHit!.attackerId);
  if (!attacker || attacker.hp <= 0 || attacker.owner !== 'player' || !nearBase(attacker)) return;
  const helpers = world.units.filter(
    (u) =>
      u.owner === 'enemy' &&
      u.kind === 'worker' &&
      u.hp > 0 &&
      u.order.type !== 'attack' &&
      Math.hypot(u.x - attacker.x, u.y - attacker.y) <= WORKER_DEFENSE.radius,
  );
  if (helpers.length > 0) commandAttack(world, helpers.map((u) => u.id), attacker.id);
}
