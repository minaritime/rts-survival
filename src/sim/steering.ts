import type { Point } from './grid.ts';
import { isWalkable, type World } from './world.ts';

/**
 * 길(칸 목록)을 따라 걸을 때 쓰는 도우미. 유닛과 괴물이 같이 쓴다 (2026-12-21).
 * 예전에는 모든 칸의 한가운데를 정확히 밟아야 다음 칸으로 넘어가서, 여럿이 밀치면 지나친 칸으로 되돌아가다 서로 끼었다.
 */

/** 몸 반지름보다 조금 작게: 이만큼 옆으로 비켜난 두 선이 다 뚫려 있어야 질러간다 */
const CLEARANCE = 0.3;
/** 선을 이 간격(칸)으로 짚어 본다 */
const SAMPLE = 0.25;
/** 한 틱에 건너뛰는 칸 수 상한 */
const MAX_SKIP = 4;

/** from 에서 to 까지 곧은 선이 (양옆 clearance 만큼) 막힌 칸을 지나지 않는지 */
export function clearLine(world: World, from: Point, to: Point, clearance: number): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) return true;
  const ox = (-dy / length) * clearance;
  const oy = (dx / length) * clearance;
  const steps = Math.ceil(length / SAMPLE);
  for (let i = 1; i <= steps; i++) {
    const x = from.x + (dx * i) / steps;
    const y = from.y + (dy * i) / steps;
    if (!isWalkable(world, Math.round(x + ox), Math.round(y + oy))) return false;
    if (clearance > 0 && !isWalkable(world, Math.round(x - ox), Math.round(y - oy))) return false;
  }
  return true;
}

/** 다음다음 칸이 곧바로 보이면 다음 칸은 건너뛴다 (밀려난 뒤 지나친 칸으로 되돌아가지 않게, 모서리도 자연스럽게) */
export function skipPassedWaypoints(world: World, body: Point & { readonly path: Point[] }): void {
  for (let i = 0; i < MAX_SKIP && body.path.length > 1; i++) {
    if (!clearLine(world, body, body.path[1]!, CLEARANCE)) return;
    body.path.shift();
  }
}

/** 지금 자리에서 다음 칸으로 바로 걸을 수 있는지. 밀려나 모서리 뒤로 가면 false (길을 다시 찾아야 함) */
export function canStepToward(world: World, body: Point, next: Point): boolean {
  const here = { x: Math.round(body.x), y: Math.round(body.y) };
  const dx = next.x - here.x;
  const dy = next.y - here.y;
  // 바로 옆 칸은 늘 갈 수 있다. 나머지는 skipPassedWaypoints 와 같은 자로 재야 한다 (다르면 길을 찾고 버리기를 되풀이한다)
  if (Math.abs(dx) + Math.abs(dy) <= 1) return true;
  return clearLine(world, body, next, 0);
}

/** 남은 길의 실제 길이 (칸) */
export function remainingLength(body: Point & { readonly path: readonly Point[] }): number {
  let total = 0;
  let prev: Point = body;
  for (const p of body.path) {
    total += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return total;
}
