import { FLOOD } from '../data/environment.ts';
import { goIdle, unitTile } from './entities.ts';
import { inBounds, tileIndex, type Point } from './grid.ts';
import { gateBreaker, pathToward } from './navigation.ts';
import { isWalkable, type World } from './world.ts';

/**
 * 물 차오름 (4맵 호숫가, 수치 data/environment.ts FLOOD): 정해진 동안 여울 칸(world.fords)이 막힌다 (world.isWalkable).
 * 잠기는 순간 여울 위에 있던 유닛·괴물은 가장 가까운 뭍으로 밀려나고, 길을 다시 찾는다.
 * 적에게도 똑같다 (기획.md 9장).
 */
export interface FloodState {
  /** 지금 여울이 잠겨 있는지 */
  active: boolean;
}

/** 이 시각에 여울이 잠겨 있는지 */
export function isFloodedAt(seconds: number): boolean {
  if (seconds < FLOOD.firstSeconds) return false;
  return (seconds - FLOOD.firstSeconds) % FLOOD.intervalSeconds < FLOOD.durationSeconds;
}

/** 다음에 잠기거나 빠지는 시각과, 그 뒤가 잠긴 것인지 */
export function nextFloodChange(seconds: number): { at: number; toFlood: boolean } {
  if (seconds < FLOOD.firstSeconds) return { at: FLOOD.firstSeconds, toFlood: true };
  const into = (seconds - FLOOD.firstSeconds) % FLOOD.intervalSeconds;
  const start = seconds - into;
  return into < FLOOD.durationSeconds
    ? { at: start + FLOOD.durationSeconds, toFlood: false }
    : { at: start + FLOOD.intervalSeconds, toFlood: true };
}

/** 30초 안에 잠기면 남은 초, 아니면 null (화면 경고) */
export function floodWarning(world: World, seconds: number): number | null {
  if (!world.flood || world.flood.active) return null;
  const next = nextFloodChange(seconds);
  const left = next.at - seconds;
  return next.toFlood && left <= FLOOD.warnSeconds ? left : null;
}

/** 물 차오름을 켠다 (그 스테이지에 이 위협이 있을 때 화면 쪽이 부른다) */
export function enableFlood(world: World): void {
  world.flood = { active: false };
}

export function stepFlood(world: World, seconds: number): void {
  if (!world.flood) return;
  const flooded = isFloodedAt(seconds);
  if (flooded === world.flood.active) return;
  world.flood.active = flooded;
  if (flooded) pushOffFords(world);
}

/** 가장 가까운 밟을 수 있는 칸 (너비 우선, 반지름 limit 안). 여울을 따라서만 찾는다: 깊은 물을 건너 호수 건너편으로 튀지 않게 */
function nearestDry(world: World, from: Point, limit = 12): Point | undefined {
  const seen = new Set<number>([tileIndex(world.map.grid, from.x, from.y)]);
  const queue: Point[] = [from];
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head]!;
    if (isWalkable(world, p.x, p.y)) return p;
    if (Math.max(Math.abs(p.x - from.x), Math.abs(p.y - from.y)) >= limit) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
      const n = { x: p.x + dx, y: p.y + dy };
      if (!inBounds(world.map.grid, n.x, n.y)) continue;
      const k = tileIndex(world.map.grid, n.x, n.y);
      if (seen.has(k)) continue;
      seen.add(k);
      if (!world.fords.has(k) && !isWalkable(world, n.x, n.y)) continue;
      queue.push(n);
    }
  }
  return undefined;
}

function onFord(world: World, p: Point): boolean {
  return inBounds(world.map.grid, p.x, p.y) && world.fords.has(tileIndex(world.map.grid, p.x, p.y));
}

/** 잠기는 순간: 여울 위 유닛·괴물을 뭍으로, 모두 길을 다시 찾게 한다 (여울을 지나는 길이 막혔으니) */
function pushOffFords(world: World): void {
  for (const unit of world.units) {
    const here = unitTile(unit);
    if (onFord(world, here)) {
      const dry = nearestDry(world, here);
      if (dry) {
        unit.x = dry.x;
        unit.y = dry.y;
        unit.prevX = dry.x;
        unit.prevY = dry.y;
      }
    }
    if (unit.path.length === 0) continue;
    // 이동은 여기서 다시 찾고, 다른 명령은 길을 비우면 다음 틱에 각자 다시 찾는다
    const order = unit.order;
    if (order.type !== 'move') {
      unit.path = [];
      continue;
    }
    const path = pathToward(world, unitTile(unit), order.target, gateBreaker(unit));
    if (path) unit.path = path;
    else goIdle(unit);
  }
  for (const c of world.creatures) {
    const here = { x: Math.round(c.x), y: Math.round(c.y) };
    if (onFord(world, here)) {
      const dry = nearestDry(world, here);
      if (dry) {
        c.x = dry.x;
        c.y = dry.y;
        c.prevX = dry.x;
        c.prevY = dry.y;
      }
    }
    c.path = [];
    c.repathAt = 0;
  }
}
