import { BUILDINGS } from '../data/buildings.ts';
import { BOUNTY, HERD, INVADER_START, PURGE, SHIELD, type InvaderPlan, type ShieldRect } from '../data/invader.ts';
import type { UnitKind } from '../data/units.ts';
import { createBuilding, createCreature, createTrainedUnit, unitTile, type Building } from './entities.ts';
import { inBounds, type Point } from './grid.ts';
import { nextRandom } from './random.ts';
import { startFinale, stepFinale } from './finale.ts';
import { freeTilesAround } from './startBase.ts';
import { commandHunt } from './systems/hunt.ts';
import { addBuilding, elapsedSeconds, isWalkable, type World } from './world.ts';

/**
 * 침략 모드 규칙 (data/invader.ts, 2026-12-27 사용자 결정).
 * - 시작: 내 둥지 + 사냥꾼, 적 정화 장치(4x4, 처음부터 서 있음), 들짐승 무리
 * - 정화 장치가 PURGE 시각에 완성되면 정화 물결이 내 괴물을 쓸고 진다 (finale 'purge'). 중계탑을 부술 때마다 늦어진다
 * - 정화 장치를 부수면 이긴다 (combat.removeDead → onEnemyBuildingLost)
 * - 처음 SHIELD 초 동안 적 고원과 멀리 떨어진 중계탑 자리마다 보호막: 내 땅 괴물은 못 들어가고(길 찾기가 피함, 들어와 있으면 밀어냄), 안의 적은 안 다친다
 * - 들짐승 무리는 천천히 다시 불어난다
 */

export interface InvaderState {
  readonly plan: InvaderPlan;
  /** 정화 장치가 완성되는 시각 (초). 중계탑을 부술 때마다 PURGE.relayDelay 씩 는다 */
  purgeAt: number;
  /** 부순 중계탑 수 */
  relaysDown: number;
  /** 보호막이 걷히는 시각 (초) */
  readonly shieldUntil: number;
  /** 무리마다 다음에 한 마리 불어나는 시각 */
  readonly herdNextAt: number[];
  /** 무리마다 지난번에 다 잡혀 비어 있었는지 (비면 더 늦게 불어남) */
  readonly herdEmpty: boolean[];
}

export function createInvaderState(plan: InvaderPlan): InvaderState {
  return {
    plan,
    purgeAt: PURGE.seconds,
    relaysDown: 0,
    shieldUntil: SHIELD.seconds,
    herdNextAt: plan.herds.map(() => HERD.regrowSeconds),
    herdEmpty: plan.herds.map(() => false),
  };
}

function placeComplete(world: World, b: Building): Building {
  b.progress = 1;
  b.complete = true;
  b.hp = b.maxHp;
  addBuilding(world, b);
  return b;
}

/** 판 시작: 정화 장치, 들짐승, (withBase 면) 내 둥지와 사냥꾼 */
export function setupInvader(world: World, withBase: boolean): void {
  const inv = world.invader;
  if (!inv) throw new Error('침략 모드가 아님');
  placeComplete(world, createBuilding(world.nextId++, 'purifier', inv.plan.purifier, 'enemy'));
  inv.plan.herds.forEach((h, i) => {
    for (const at of freeTilesAround(world, { x: h.x, y: h.y, width: 1, height: 1 }, HERD.size)) spawnGrazer(world, i, at);
  });
  if (!withBase) return;
  world.stock.mineral = INVADER_START.food;
  const nest = placeComplete(world, createBuilding(world.nextId++, 'nest', inv.plan.nest));
  const ids: number[] = [];
  for (const at of freeTilesAround(world, nest, INVADER_START.hunters)) {
    const hunter = createTrainedUnit(world.nextId++, 'hunter', at);
    world.units.push(hunter);
    ids.push(hunter.id);
  }
  // 둥지에서 가장 가까운 무리로 바로 사냥하러 간다 (원래 모드의 일꾼처럼)
  const nearest = nearestHerd(world, { x: nest.x + 1, y: nest.y + 1 });
  if (nearest !== null) commandHunt(world, ids, nearest);
}

function spawnGrazer(world: World, herd: number, at: Point): void {
  world.creatures.push(createCreature(world.nextId++, 'grazer', at, 1, null, herd));
}

/** 그 점에서 가장 가까운 무리 번호 */
export function nearestHerd(world: World, at: Point): number | null {
  const herds = world.invader?.plan.herds ?? [];
  let best: number | null = null;
  let bestD = Infinity;
  herds.forEach((h, i) => {
    const d = Math.hypot(h.x - at.x, h.y - at.y);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

export function stepInvader(world: World, now: number): void {
  const inv = world.invader;
  if (!inv) return;
  if (world.finale) {
    stepFinale(world, now);
    return;
  }
  if (now >= inv.purgeAt) {
    startFinale(world, 'purge', now);
    return;
  }
  regrowHerds(world, inv, now);
  if (now < inv.shieldUntil) pushOutOfShield(world);
}

function regrowHerds(world: World, inv: InvaderState, now: number): void {
  inv.plan.herds.forEach((h, i) => {
    const alive = world.creatures.filter((c) => c.herd === i && c.hp > 0).length;
    if (alive >= HERD.size) {
      inv.herdNextAt[i] = now + HERD.regrowSeconds;
      inv.herdEmpty[i] = false;
      return;
    }
    // 막 다 잡혔다: 새끼가 늦게 나온다
    if (alive === 0 && !inv.herdEmpty[i]) {
      inv.herdEmpty[i] = true;
      inv.herdNextAt[i] = Math.max(inv.herdNextAt[i]!, now + HERD.emptyRegrowSeconds);
    }
    if (now < inv.herdNextAt[i]!) return;
    const at = roamSpot(world, h) ?? freeTilesAround(world, { x: h.x, y: h.y, width: 1, height: 1 }, 1)[0];
    if (at) spawnGrazer(world, i, at);
    inv.herdEmpty[i] = false;
    inv.herdNextAt[i] = now + HERD.regrowSeconds;
  });
}

/** 무리 자리 둘레 HERD.roam 칸 안의 밟을 수 있는 칸 하나 (시드 난수). 못 찾으면 undefined */
export function roamSpot(world: World, home: Point): Point | undefined {
  for (let tries = 0; tries < 8; tries++) {
    const x = home.x + Math.round((nextRandom(world) * 2 - 1) * HERD.roam);
    const y = home.y + Math.round((nextRandom(world) * 2 - 1) * HERD.roam);
    if (inBounds(world.map.grid, x, y) && isWalkable(world, x, y)) return { x, y };
  }
  return undefined;
}

// ── 보호막 ──

/** 보호막이 지금 이 칸을 덮는지 */
export function isShielded(world: World, x: number, y: number): boolean {
  const inv = world.invader;
  if (!inv || elapsedSeconds(world) >= inv.shieldUntil) return false;
  return inShieldRect(inv.plan.shield, Math.round(x), Math.round(y));
}

function inShieldRect(rects: readonly ShieldRect[], x: number, y: number): boolean {
  return rects.some((s) => x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1);
}

/** 보호막 안에 들어온 내 유닛(나는 것 포함)을 가장 가까운 바깥 칸으로 내보낸다 */
function pushOutOfShield(world: World): void {
  for (const u of world.units) {
    if (u.owner !== 'player' || u.hp <= 0 || !isShielded(world, u.x, u.y)) continue;
    const out = nearestOutside(world, unitTile(u));
    if (!out) continue;
    u.x = out.x;
    u.y = out.y;
    u.prevX = out.x;
    u.prevY = out.y;
    u.path = [];
  }
}

/** 덮인 칸에서 가장 가까운, 밟을 수 있고 막 밖인 칸 (둘레를 한 겹씩 넓혀 찾음) */
function nearestOutside(world: World, from: Point): Point | undefined {
  const rects = world.invader!.plan.shield;
  for (let r = 1; r <= PUSH_SEARCH; r++) {
    let best: Point | undefined;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = from.x + dx;
        const y = from.y + dy;
        if (!inBounds(world.map.grid, x, y) || inShieldRect(rects, x, y) || !isWalkable(world, x, y)) continue;
        const d = Math.hypot(dx, dy);
        if (d < bestD) {
          best = { x, y };
          bestD = d;
        }
      }
    }
    if (best) return best;
  }
  return undefined;
}

/** 막 밖 칸을 찾는 가장 먼 거리 (칸) */
const PUSH_SEARCH = 30;

// ── 적을 죽이고 부숨 ──

/** 적 유닛을 잡았다: 식량 */
export function onEnemyUnitLost(world: World, kind: UnitKind): void {
  if (!world.invader) return;
  world.stock.mineral += BOUNTY.unit[kind] ?? BOUNTY.unitDefault;
}

/** 적 건물을 부쉈다: 식량. 중계탑이면 정화가 늦어지고, 정화 장치면 이긴다 */
export function onEnemyBuildingLost(world: World, b: Building): void {
  const inv = world.invader;
  if (!inv) return;
  world.stock.mineral += Math.round(BUILDINGS[b.kind].mineral * BOUNTY.buildingRatio);
  if (b.kind === 'relay' && b.complete) {
    inv.relaysDown += 1;
    inv.purgeAt += PURGE.relayDelay;
  }
  if (b.kind === 'purifier' && world.outcome === 'playing') world.outcome = 'victory';
}

