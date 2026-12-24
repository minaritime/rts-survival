import type { Point } from '../grid.ts';
import { remainingLength } from '../steering.ts';
import { isWalkable, type World } from '../world.ts';

/**
 * 몸끼리 부딪히기 (2026-11-28, 12/03, 12/21 사용자 요청).
 * 걷는 몸끼리는 **목적지에 더 가까운 쪽이 먼저** 간다: 앞선 몸은 밀리지 않고 뒤의 몸이 기다린다.
 * 예전에는 서로 똑같이 밀어서, 좁은 길에 여럿이 몰리면 미는 힘이 겹쳐 아무도 못 나아갔다.
 * 차례가 한 줄로 정해지므로 맨 앞은 늘 나아가고, 그래도 오래(BLOCKED_LIMIT) 못 나아가면 잠깐 겹쳐 지나간다.
 */
export interface Body {
  readonly id: number;
  x: number;
  y: number;
  /** 남은 길. 비었으면 서 있는 것 */
  readonly path: Point[];
  /** 걷는 중인데 거의 못 나아간 시간 (초) */
  blockedSeconds: number;
  /** 이만큼(초) 동안은 걷는 아군과 겹쳐 지나간다 (서로 엉킨 것을 푸는 마지막 수단) */
  ghostSeconds: number;
}

/** 이보다 가까운 몸끼리는 서로 밀어낸다 (한 점에 겹쳐 하나처럼 보이지 않게) */
export const PERSONAL_SPACE = 0.7;
/** 한 틱에 한 쌍이 밀어내는 최대 거리 (칸). 깊이 겹친 몸이 순간 이동하듯 튀지 않게 */
const MAX_PUSH = 0.2;
/** 둘 다 서 있을 때 벌어지는 빠르기 (칸/초) */
const SETTLE_PER_SECOND = 4;
/** 가는 방향이 이보다 어긋나면(내적) 마주 오는 것으로 본다 */
const OPPOSING = -0.3;
/** 기대한 걸음의 이 비율도 못 갔으면 막힌 것 */
const BLOCKED_RATIO = 0.25;
const BLOCKED_LIMIT = 3;
const GHOST_SECONDS = 1;
/** 서 있는 둘이 이만큼까지 겹친 것은 그대로 둔다 (자리 잡은 뒤 떨지 않게) */
const SETTLE_SLACK = 0.01;

interface Mover<B extends Body> {
  readonly body: B;
  readonly fixed: boolean;
  readonly walks: boolean;
  /** 남은 길이. 서 있으면 Infinity (차례에서 맨 뒤) */
  readonly remaining: number;
  readonly hx: number;
  readonly hy: number;
}

function toMover<B extends Body>(body: B, fixed: boolean): Mover<B> {
  const next = body.path[0];
  if (fixed || !next) return { body, fixed, walks: false, remaining: Infinity, hx: 0, hy: 0 };
  const gap = Math.hypot(next.x - body.x, next.y - body.y) || 1;
  return { body, fixed, walks: true, remaining: remainingLength(body), hx: (next.x - body.x) / gap, hy: (next.y - body.y) / gap };
}

/**
 * 같은 편 몸끼리.
 * - 걷는 쪽과 서 있는 쪽: 서 있는 쪽이 비켜난다 (스타2처럼 밀고 지나감)
 * - 둘 다 걸음: 같은 쪽으로 가면 뒤의 몸이 물러나고, 마주 오면 각자 오른쪽으로 비켜 지나간다
 * - 둘 다 서 있음: 겹치지 않을 때까지 서로 벌어진다. 위치를 지키는 둘도 같다 (걷다가 H 를 눌러 겹친 채 서지 않게)
 * - 붙박인 몸(isAnchored: 위치 지키기, 공격 중인 괴물)은 걷거나 쉬는 몸에게 밀리지 않고 막는다
 * 밀린 자리가 절벽·건물이면 옆으로 미끄러지고, 그것도 안 되면 밀지 않는다
 */
export function collideCrowd<B extends Body>(world: World, bodies: readonly B[], dt: number, isAnchored: (body: B) => boolean = () => false): void {
  // 앞선 것부터 자리를 정한다. 같으면 id 로 (같은 판은 늘 같게)
  const movers = bodies.map((b) => toMover(b, isAnchored(b))).sort((p, q) => p.remaining - q.remaining || p.body.id - q.body.id);
  for (let i = 0; i < movers.length; i++) {
    for (let j = i + 1; j < movers.length; j++) {
      const a = movers[i]!;
      const b = movers[j]!;
      const dx = b.body.x - a.body.x;
      if (dx >= PERSONAL_SPACE || dx <= -PERSONAL_SPACE) continue;
      const gap = Math.hypot(dx, b.body.y - a.body.y);
      if (gap < PERSONAL_SPACE) resolvePair(world, a, b, gap, dt);
    }
  }
}

/** a 가 b 보다 앞선 차례 (걷는 것이 서 있는 것보다 앞) */
function resolvePair(world: World, a: Mover<Body>, b: Mover<Body>, gap: number, dt: number): void {
  const { ux, uy } = pushDirection(a.body, b.body, gap);
  const overlap = PERSONAL_SPACE - gap;
  if (!a.walks && !b.walks) {
    // 붙박인 쪽은 그대로, 쉬는 쪽만. 둘 다 같으면 반씩
    if (a.fixed !== b.fixed) {
      if (a.fixed) nudge(world, b.body, ux * overlap, uy * overlap);
      else nudge(world, a.body, -ux * overlap, -uy * overlap);
      return;
    }
    if (overlap <= SETTLE_SLACK) return;
    const push = Math.min(overlap / 2, SETTLE_PER_SECOND * dt);
    nudge(world, a.body, -ux * push, -uy * push);
    nudge(world, b.body, ux * push, uy * push);
    return;
  }
  if (b.fixed) {
    blockBy(world, a.body, b.body);
    return;
  }
  if (a.body.ghostSeconds > 0 || b.body.ghostSeconds > 0) return;
  const push = Math.min(overlap, MAX_PUSH);
  if (!b.walks) {
    stepAside(world, b.body, a, ux, uy, overlap);
    return;
  }
  if (a.hx * b.hx + a.hy * b.hy < OPPOSING) {
    // 마주 옴: 각자 오른쪽으로 (화면 좌표에서 진행 방향의 오른쪽 = (-hy, hx))
    nudge(world, a.body, (-a.hy * push) / 2, (a.hx * push) / 2);
    nudge(world, b.body, (-b.hy * push) / 2, (b.hx * push) / 2);
    return;
  }
  nudge(world, b.body, ux * push, uy * push);
}

/** 걷는 몸 앞에 서 있던 몸: 밀린 쪽으로, 막혔으면 가는 길 옆으로, 그것도 막혔으면 앞으로 비켜난다 */
function stepAside(world: World, idle: Body, walker: Mover<Body>, ux: number, uy: number, overlap: number): void {
  if (tryMove(world, idle, ux * overlap, uy * overlap)) return;
  const side = ux * -walker.hy + uy * walker.hx >= 0 ? 1 : -1;
  for (const s of [side, -side]) if (tryMove(world, idle, -walker.hy * s * overlap, walker.hx * s * overlap)) return;
  tryMove(world, idle, walker.hx * overlap, walker.hy * overlap);
}

/**
 * 움직이지 않는 몸(anchor)에 막힌 mover. 걷는 중이면 물러나며 옆으로 미끄러져 돌아가고,
 * 도착할 자리를 anchor 가 차지했으면 거기서 멈춘다 (그 자리를 향해 영영 밀지 않게)
 */
function blockBy(world: World, mover: Body, anchor: Body): void {
  const gap = Math.hypot(anchor.x - mover.x, anchor.y - mover.y);
  const { ux, uy } = pushDirection(mover, anchor, gap);
  const overlap = PERSONAL_SPACE - gap;
  const last = mover.path[mover.path.length - 1];
  if (last && mover.path.length === 1 && Math.hypot(last.x - anchor.x, last.y - anchor.y) < PERSONAL_SPACE) {
    mover.path.length = 0;
  }
  if (mover.path.length === 0) {
    nudge(world, mover, -ux * overlap, -uy * overlap);
    return;
  }
  skipBlockedWaypoint(mover, anchor);
  const { tx, ty } = slideDirection(mover, ux, uy);
  nudge(world, mover, (-ux + tx) * overlap, (-uy + ty) * overlap);
}

/**
 * 걷는데 못 나아간 시간을 센다 (틱 끝에). 너무 오래면 잠깐 겹쳐 지나가게 풀어 준다.
 * expected = 이번 틱에 걸었어야 할 거리
 */
export function trackBlocked(body: Body & { readonly prevX: number; readonly prevY: number }, expected: number, dt: number): void {
  body.ghostSeconds = Math.max(0, body.ghostSeconds - dt);
  const moved = Math.hypot(body.x - body.prevX, body.y - body.prevY);
  if (body.path.length === 0 || moved > expected * BLOCKED_RATIO) {
    body.blockedSeconds = 0;
    return;
  }
  body.blockedSeconds += dt;
  if (body.blockedSeconds < BLOCKED_LIMIT) return;
  body.blockedSeconds = 0;
  body.ghostSeconds = GHOST_SECONDS;
}

/** a 에서 b 쪽 단위 벡터. 딱 겹쳤으면 id 로 정한 방향 (같은 판은 늘 같게) */
function pushDirection(a: Body, b: Body, gap: number): { ux: number; uy: number } {
  if (gap >= 1e-6) return { ux: (b.x - a.x) / gap, uy: (b.y - a.y) / gap };
  const angle = ((a.id * 7 + b.id * 13) % 360) * (Math.PI / 180);
  return { ux: Math.cos(angle), uy: Math.sin(angle) };
}

function tryMove(world: World, body: Body, dx: number, dy: number): boolean {
  const x = body.x + dx;
  const y = body.y + dy;
  if (!isWalkable(world, Math.round(x), Math.round(y))) return false;
  body.x = x;
  body.y = y;
  return true;
}

/** 민다. 벽에 막히면 벽을 따라 미끄러진다 */
function nudge(world: World, body: Body, dx: number, dy: number): void {
  if (tryMove(world, body, dx, dy)) return;
  // 벽 쪽 성분만 빼고, 거의 정면으로 막혔으면 옆으로 조금이라도 (한 줄 골목에서 겹친 몸이 풀리게)
  const size = Math.hypot(dx, dy);
  const alongX = Math.abs(dx) > size * 0.1 ? dx : (body.id % 2 === 0 ? 1 : -1) * size;
  const alongY = Math.abs(dy) > size * 0.1 ? dy : (body.id % 2 === 0 ? 1 : -1) * size;
  if (!tryMove(world, body, alongX, 0)) tryMove(world, body, 0, alongY);
}

/**
 * 유닛과 괴물의 충돌 (2026-11-28 사용자: "유닛 간이니 괴물도 포함").
 * 서로 적이라 밀고 지나가지 못한다 (스타2에서 적끼리 비켜 주지 않는 것과 같음).
 * - 서 있는 유닛은 괴물에게 밀리지 않는다. 괴물이 겹친 만큼 물러난다 (떼로 몰려와도 유닛이 밀려나지 않게)
 * - 걷는 유닛이 서 있는 괴물에 막히면 물러나면서 옆으로 미끄러져 돌아간다 (앞에서 멈춰 버리지 않게)
 * - 둘 다 걸으면 겹친 만큼 반씩 물러난다
 */
export function collideUnitsWithMonsters(world: World, units: readonly Body[], monsters: readonly Body[]): void {
  for (const a of units) {
    for (const b of monsters) {
      const gap = Math.hypot(b.x - a.x, b.y - a.y);
      if (gap >= PERSONAL_SPACE) continue;
      const { ux, uy } = pushDirection(a, b, gap);
      const overlap = PERSONAL_SPACE - gap;
      const aWalks = a.path.length > 0;
      const bWalks = b.path.length > 0;
      if (!aWalks) nudge(world, b, ux * overlap, uy * overlap);
      else if (!bWalks) {
        skipBlockedWaypoint(a, b);
        const { tx, ty } = slideDirection(a, ux, uy);
        nudge(world, a, (-ux + tx) * overlap, (-uy + ty) * overlap);
      } else {
        nudge(world, a, (-ux * overlap) / 2, (-uy * overlap) / 2);
        nudge(world, b, (ux * overlap) / 2, (uy * overlap) / 2);
      }
    }
  }
}

/** 다음 길목 칸을 막는 몸이 차지하고 있으면 그 칸은 건너뛴다 (그 칸을 향해 계속 밀다가 멈추지 않게). 마지막 칸은 남긴다 */
function skipBlockedWaypoint(walker: Body, blocker: Body): void {
  const next = walker.path[0]!;
  if (walker.path.length > 1 && Math.hypot(next.x - blocker.x, next.y - blocker.y) < PERSONAL_SPACE) walker.path.shift();
}

/** 막힌 방향(ux, uy)에 수직이면서 가려던 쪽에 가까운 방향. 정면으로 막혔으면 id 로 왼쪽·오른쪽을 정한다 */
function slideDirection(walker: Body, ux: number, uy: number): { tx: number; ty: number } {
  const next = walker.path[0]!;
  const dot = (next.x - walker.x) * -uy + (next.y - walker.y) * ux;
  const side = Math.abs(dot) > 1e-3 ? Math.sign(dot) : walker.id % 2 === 0 ? 1 : -1;
  return { tx: -uy * side, ty: ux * side };
}

/** 나는 것(비행형 괴물·비행 유닛)끼리 한 점에 뭉치지 않게 살짝 밀어낸다. 땅을 안 보므로 collideCrowd 와 따로 */
const FLYER_GAP = 0.6;
const FLYER_PUSH = 2;
export function spreadAirborne(flyers: readonly { readonly id: number; x: number; y: number }[], dt: number): void {
  for (let i = 0; i < flyers.length; i++) {
    for (let j = i + 1; j < flyers.length; j++) {
      const a = flyers[i]!;
      const b = flyers[j]!;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= FLYER_GAP) continue;
      if (d === 0) {
        // 딱 겹쳤으면 id 로 정한 쪽으로 (난수 없이 같은 판이 같게)
        dx = ((a.id + b.id) % 2) * 2 - 1;
        dy = 0;
        d = 1;
      }
      const push = Math.min(FLYER_GAP - d, FLYER_PUSH * dt) / 2;
      a.x -= (dx / d) * push;
      a.y -= (dy / d) * push;
      b.x += (dx / d) * push;
      b.y += (dy / d) * push;
    }
  }
}
