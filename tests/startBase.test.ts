import { describe, expect, test } from 'vitest';
import { START } from '../src/data/resources.ts';
import { MAP1_ROWS } from '../src/maps/map1.ts';
import { MAP2_ROWS } from '../src/maps/map2.ts';
import { MAP3_ENEMY, MAP3_ROWS } from '../src/maps/map3.ts';
import { commandGather } from '../src/sim/commands.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { rectDistance } from '../src/sim/path.ts';
import { createWorld, supplyCap, supplyUsed } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 2026-12-23 지휘관·식량을 없애고 스타식 시작: 다 지은 사령부 + 일꾼 4 + 미네랄 50 */
describe.each([
  ['1맵', () => createWorld(parseMap(MAP1_ROWS))],
  ['2맵', () => createWorld(parseMap(MAP2_ROWS))],
  ['3맵', () => createWorld(parseMap(MAP3_ROWS), 1, MAP3_ENEMY)],
])('%s 시작 기지', (_name, make) => {
  test('다 지은 사령부 하나, 일꾼 넷, 미네랄 50, 보급 4 / 10', () => {
    const w = make();
    const mine = w.buildings.filter((b) => b.owner === 'player');
    expect(mine.map((b) => b.kind)).toEqual(['commandCenter']);
    expect(mine[0]!.complete).toBe(true);
    expect(mine[0]!.hp).toBe(mine[0]!.maxHp);
    const workers = w.units.filter((u) => u.owner === 'player');
    expect(workers.map((u) => u.kind)).toEqual(Array(START.workers).fill('worker'));
    expect(w.stock.mineral).toBe(START.mineral);
    expect(supplyUsed(w)).toBe(START.workers);
    expect(supplyCap(w)).toBe(10);
  });

  test('사령부는 본진 미네랄 곁(6칸 안)이고, 일꾼 넷이 1분 캐면 미네랄이 늘어난다', () => {
    const w = make();
    const cc = w.buildings.find((b) => b.owner === 'player')!;
    const minerals = w.nodes.filter((n) => n.kind === 'mineral');
    const nearest = Math.min(...minerals.map((n) => rectDistance(cc, n.x, n.y)));
    expect(nearest).toBeLessThanOrEqual(6);
    const workers = w.units.filter((u) => u.owner === 'player');
    const target = minerals.reduce((a, b) => (rectDistance(cc, a.x, a.y) <= rectDistance(cc, b.x, b.y) ? a : b));
    commandGather(w, workers.map((u) => u.id), target.id);
    run(w, 60);
    expect(w.stock.mineral).toBeGreaterThan(START.mineral + 100);
  });
});
