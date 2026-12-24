import { START } from '../data/resources.ts';
import { canPlace, commandGather } from './commands.ts';
import { createBuilding, createTrainedUnit } from './entities.ts';
import type { Point } from './grid.ts';
import { rectDistance } from './path.ts';
import { addBuilding, isWalkable, type World } from './world.ts';

/**
 * 판 시작 기지 (2026-12-23 사용자 결정: 지휘관·식량을 없애고 스타식으로).
 * 지도의 시작 자리(S) 곁, 미네랄에 가장 붙여 지을 수 있는 자리에 다 지은 사령부를 놓고 일꾼 START.workers 기를 둔다.
 */

/** 시작 자리에서 이 칸 안의 미네랄을 본진 미네랄로 본다 */
const HOME_MINERAL_RADIUS = 10;
/** 사령부 자리를 찾는 범위 (시작 자리에서 칸) */
const SEARCH_RADIUS = 6;

/** 사각형 둘레의 빈 칸 count 개 (가까운 고리부터) */
export function freeTilesAround(world: World, rect: { x: number; y: number; width: number; height: number }, count: number): Point[] {
  const out: Point[] = [];
  const taken = new Set(world.units.map((u) => `${Math.round(u.x)},${Math.round(u.y)}`));
  for (let ring = 1; ring <= 8 && out.length < count; ring++) {
    for (let y = rect.y - ring; y < rect.y + rect.height + ring && out.length < count; y++) {
      for (let x = rect.x - ring; x < rect.x + rect.width + ring && out.length < count; x++) {
        if (rectDistance(rect, x, y) !== ring || !isWalkable(world, x, y) || taken.has(`${x},${y}`)) continue;
        out.push({ x, y });
        taken.add(`${x},${y}`);
      }
    }
  }
  return out;
}

/** 시작 사령부 자리 (왼쪽 위 칸): 놓을 수 있는 자리 중 본진 미네랄 가운데에 가장 가까운 곳 */
export function startBaseSpot(world: World): Point {
  const start = world.map.features.start;
  const home = world.nodes.filter((n) => n.kind === 'mineral' && Math.hypot(n.x - start.x, n.y - start.y) <= HOME_MINERAL_RADIUS);
  const aim = home.length > 0 ? { x: home.reduce((s, n) => s + n.x, 0) / home.length, y: home.reduce((s, n) => s + n.y, 0) / home.length } : start;
  let best: Point | null = null;
  let bestScore = Infinity;
  for (let y = start.y - SEARCH_RADIUS; y <= start.y + SEARCH_RADIUS; y++) {
    for (let x = start.x - SEARCH_RADIUS; x <= start.x + SEARCH_RADIUS; x++) {
      if (!canPlace(world, 'commandCenter', { x, y })) continue;
      const cx = x + 1;
      const cy = y + 1;
      const score = Math.hypot(cx - aim.x, cy - aim.y) + 0.01 * Math.hypot(cx - start.x, cy - start.y);
      if (score < bestScore) {
        best = { x, y };
        bestScore = score;
      }
    }
  }
  if (!best) throw new Error(`시작 자리 (${start.x},${start.y}) 곁에 사령부를 놓을 곳이 없음`);
  return best;
}

/** 일꾼마다 사령부에서 가까운 미네랄을 하나씩 맡겨 바로 캐게 한다 (12/24 사용자 요청: 시작하자마자 넷 다 캐기) */
function sendToMinerals(world: World, cc: { x: number; y: number; width: number; height: number }, workerIds: readonly number[]): void {
  const minerals = world.nodes
    .filter((n) => n.kind === 'mineral')
    .sort((a, b) => rectDistance(cc, a.x, a.y) - rectDistance(cc, b.x, b.y));
  workerIds.forEach((id, i) => {
    const node = minerals[i % Math.max(1, minerals.length)];
    if (node) commandGather(world, [id], node.id);
  });
}

/** 다 지은 사령부 + 일꾼 (모두 미네랄을 캐는 중으로 시작) */
export function setupPlayerBase(world: World): void {
  const cc = createBuilding(world.nextId++, 'commandCenter', startBaseSpot(world));
  cc.progress = 1;
  cc.complete = true;
  cc.hp = cc.maxHp;
  addBuilding(world, cc);
  const ids: number[] = [];
  for (const at of freeTilesAround(world, cc, START.workers)) {
    const worker = createTrainedUnit(world.nextId++, 'worker', at);
    world.units.push(worker);
    ids.push(worker.id);
  }
  sendToMinerals(world, cc, ids);
}
