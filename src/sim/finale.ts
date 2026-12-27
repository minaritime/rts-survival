import { FINALE, FINALES, type FinaleKind, type FinaleSource } from '../data/finale.ts';
import type { Point } from './grid.ts';
import type { World } from './world.ts';

/** 끝 연출 상태 (data/finale.ts). field = 칸마다 물결이 퍼지기 시작한 곳에서의 거리 */
export interface FinaleState {
  readonly kind: FinaleKind;
  readonly startedAt: number;
  readonly field: Float32Array;
  /** field 의 가장 큰 값: 물결이 여기까지 닿으면 지도를 다 덮음 */
  readonly reach: number;
}

function buildingTiles(world: World, keep: (kind: string) => boolean): Point[] {
  const out: Point[] = [];
  for (const b of world.buildings) {
    if (b.owner !== 'player' || b.hp <= 0 || !b.complete || !keep(b.kind)) continue;
    for (let dy = 0; dy < b.height; dy++) for (let dx = 0; dx < b.width; dx++) out.push({ x: b.x + dx, y: b.y + dy });
  }
  return out;
}

/** 물결이 퍼지기 시작하는 칸들. 없으면 내 건물, 그것도 없으면 지도 한가운데 */
export function finaleSources(world: World, source: FinaleSource): Point[] {
  const f = world.map.features;
  const found = ((): Point[] => {
    switch (source) {
      case 'commandCenters':
        return buildingTiles(world, (k) => k === 'commandCenter');
      case 'warmth':
        return buildingTiles(world, (k) => k === 'commandCenter' || k === 'generator');
      case 'entrances':
        return [...f.entrances.north, ...f.entrances.east, ...f.entrances.west];
      case 'water':
        return [...f.water];
      case 'crystals':
        return f.crystals.flatMap((c) => [c, { x: c.x + 1, y: c.y }, { x: c.x, y: c.y + 1 }, { x: c.x + 1, y: c.y + 1 }]);
      case 'purifier':
        return world.buildings
          .filter((b) => b.kind === 'purifier' && b.hp > 0)
          .flatMap((b) => Array.from({ length: b.width * b.height }, (_, i) => ({ x: b.x + (i % b.width), y: b.y + Math.floor(i / b.width) })));
    }
  })();
  if (found.length > 0) return found;
  const mine = buildingTiles(world, () => true);
  if (mine.length > 0) return mine;
  return [{ x: Math.floor(world.map.grid.width / 2), y: Math.floor(world.map.grid.height / 2) }];
}

/** 시간이 다 됐다: 장치가 켜진다. 새 괴물은 더 안 나온다 */
export function startFinale(world: World, kind: FinaleKind, now: number): void {
  const { width, height } = world.map.grid;
  const sources = finaleSources(world, FINALES[kind].source);
  const field = new Float32Array(width * height);
  let reach = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let best = Infinity;
      for (const s of sources) best = Math.min(best, Math.hypot(s.x - x, s.y - y));
      field[y * width + x] = best;
      reach = Math.max(reach, best);
    }
  }
  world.finale = { kind, startedAt: now, field, reach };
}

/** 물결 앞머리가 닿은 거리 (칸). 장치가 켜지는 동안은 0 */
export function finaleRadius(f: FinaleState, now: number): number {
  return Math.max(0, (now - f.startedAt - FINALE.chargeSeconds) * FINALE.speed);
}

/** 이 칸까지의 거리 (지도 밖이면 끝없음) */
export function finaleDistance(world: World, f: FinaleState, x: number, y: number): number {
  const tx = Math.round(x);
  const ty = Math.round(y);
  const { width, height } = world.map.grid;
  if (tx < 0 || ty < 0 || tx >= width || ty >= height) return Infinity;
  return f.field[ty * width + tx]!;
}

/**
 * 물결이 닿은 괴물은 쓰러진다 (잡은 괴물 수에는 안 셈). 지도를 다 덮고 조금 뒤 승리.
 * 침략 모드 정화(defeat)는 거꾸로 내 유닛이 쓰러지고 다 덮으면 패배
 */
export function stepFinale(world: World, now: number): void {
  const f = world.finale;
  if (!f) return;
  const r = finaleRadius(f, now);
  const defeat = FINALES[f.kind].defeat === true;
  const victims = defeat ? world.units.filter((u) => u.owner === 'player') : world.creatures;
  for (const c of victims) {
    if (c.hp <= 0 || finaleDistance(world, f, c.x, c.y) > r) continue;
    c.hp = 0;
    if ('spent' in c) c.spent = true;
  }
  if (r >= f.reach + FINALE.afterSeconds * FINALE.speed) world.outcome = defeat ? 'defeat' : 'victory';
}
