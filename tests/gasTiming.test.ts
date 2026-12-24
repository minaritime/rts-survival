import { expect, it } from 'vitest';
import { MAP2_ROWS } from '../src/maps/map2.ts';
import { commandGatherGas } from '../src/sim/commands.ts';
import { createBuilding, createTrainedUnit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { addBuilding, createWorld } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 2맵 시작 기지(사령부는 시작 자리)에서 본진 분출구 (7,42) 정제소에 일꾼 n 기를 붙였을 때 2분 동안 얻는 가스 */
function gasIn2Min(workers: number): number {
  const w = createWorld(parseMap(MAP2_ROWS), 1);
  for (const u of w.units) u.order = { type: 'idle' };
  const r = createBuilding(w.nextId++, 'refinery', { x: 7, y: 42 });
  r.complete = true;
  r.progress = 1;
  r.hp = r.maxHp;
  addBuilding(w, r);
  const ids = Array.from({ length: workers }, (_, i) => {
    const u = createTrainedUnit(w.nextId++, 'worker', { x: 6, y: 41 + i });
    w.units.push(u);
    return u.id;
  });
  commandGatherGas(w, ids, r.id);
  run(w, 15);
  const before = w.stock.gas;
  run(w, 120);
  return w.stock.gas - before;
}

it('본진 정제소는 일꾼 셋이 쉬지 않고 번갈아 떠서 꽉 차고, 넷째는 거의 보태지 않는다 (12/24 사용자 요청)', () => {
  const one = gasIn2Min(1);
  const three = gasIn2Min(3);
  const four = gasIn2Min(4);
  expect(three).toBeGreaterThanOrEqual(one * 2.9);
  expect(four - three).toBeLessThanOrEqual(three * 0.05);
});
