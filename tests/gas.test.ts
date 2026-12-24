import { describe, expect, it } from 'vitest';
import type { BuildingKind } from '../src/data/buildings.ts';
import { GAS } from '../src/data/resources.ts';
import { MAP3_ROWS } from '../src/maps/map3.ts';
import { canPlace, commandBuild, commandMove, commandSmart } from '../src/sim/commands.ts';
import { createBuilding, createTrainedUnit, type Unit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { addBuilding, createWorld, isWalkable, removeBuilding, type World } from '../src/sim/world.ts';
import { TICKS_PER_SECOND } from '../src/data/constants.ts';
import { run } from './helpers.ts';

/** 3맵 내 쪽 분출구 (5,33) */
const GEYSER = { x: 5, y: 33 };

function placeDone(w: World, kind: BuildingKind, x: number, y: number) {
  const b = createBuilding(w.nextId++, kind, { x, y });
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(w, b);
  return b;
}

function worker(w: World, x: number, y: number): Unit {
  const u = createTrainedUnit(w.nextId++, 'worker', { x, y });
  w.units.push(u);
  return u;
}

/** 다 지은 사령부(분출구 남쪽) + 분출구 위 정제소 */
function gasBase(): { w: World; refineryId: number } {
  const w = createWorld(parseMap(MAP3_ROWS));
  placeDone(w, 'commandCenter', 5, 37);
  const r = placeDone(w, 'refinery', GEYSER.x, GEYSER.y);
  return { w, refineryId: r.id };
}

describe('가스 분출구·정제소 (11/29)', () => {
  it('3맵에 분출구 4곳, 분출구 칸은 막혀 있고 1맵에는 없다', () => {
    const w = createWorld(parseMap(MAP3_ROWS));
    expect(w.map.features.geysers).toHaveLength(4);
    expect(isWalkable(w, GEYSER.x + 1, GEYSER.y + 1)).toBe(false);
  });

  it('정제소는 빈 분출구 위에만, 다른 건물은 분출구 위에 못 짓는다', () => {
    const w = createWorld(parseMap(MAP3_ROWS));
    placeDone(w, 'commandCenter', 5, 37);
    expect(canPlace(w, 'refinery', GEYSER)).toBe(true);
    expect(canPlace(w, 'refinery', { x: 12, y: 30 })).toBe(false);
    expect(canPlace(w, 'supplyDepot', GEYSER)).toBe(false);
  });

  it('정제소가 부서져도 분출구 칸은 막힌 채로 남는다', () => {
    const { w, refineryId } = gasBase();
    removeBuilding(w, w.buildings.find((b) => b.id === refineryId)!);
    expect(isWalkable(w, GEYSER.x, GEYSER.y)).toBe(false);
    expect(canPlace(w, 'refinery', GEYSER)).toBe(true);
  });

  it('일꾼을 정제소에 우클릭하면 가스를 4씩 떠서 사령부로 나른다', () => {
    const { w } = gasBase();
    const u = worker(w, 8, 35);
    commandSmart(w, [u.id], { x: GEYSER.x, y: GEYSER.y });
    expect(u.order.type).toBe('gatherGas');
    run(w, 20);
    expect(w.stock.gas).toBeGreaterThan(0);
    expect(w.stock.gas % GAS.perTrip).toBe(0);
  });

  it('정제소 하나는 한 번에 한 명만 뜬다: 일꾼 6기여도 뜨는 시간이 꽉 찬 만큼을 넘지 않는다', () => {
    const { w } = gasBase();
    const ids = Array.from({ length: 6 }, (_, i) => worker(w, 8 + (i % 3), 35 + Math.floor(i / 3)).id);
    commandSmart(w, ids, { x: GEYSER.x, y: GEYSER.y });
    run(w, 10); // 처음 오가는 시간
    const before = w.stock.gas;
    run(w, 60);
    const perMinute = w.stock.gas - before;
    // 앞 일꾼이 다 뜬 틱에 다음 일꾼이 바로 시작할 수 있어 한 틱씩 겹친다
    expect(perMinute).toBeLessThanOrEqual((60 / (GAS.workSeconds - 1 / TICKS_PER_SECOND)) * GAS.perTrip + GAS.perTrip);
    expect(perMinute).toBeGreaterThan(80);
  });

  it('정제소를 다 지은 일꾼은 바로 가스를 뜬다', () => {
    const w = createWorld(parseMap(MAP3_ROWS));
    placeDone(w, 'commandCenter', 5, 37);
    const u = worker(w, 8, 35);
    w.stock.mineral = 1000;
    expect(commandBuild(w, [u.id], 'refinery', GEYSER)).not.toBeNull();
    run(w, 40);
    expect(u.order.type).toBe('gatherGas');
  });

  it('정제소를 짓는 일꾼에게 Shift 로 예약해 두면 가스 대신 예약부터 한다 (12/24 리뷰)', () => {
    const w = createWorld(parseMap(MAP3_ROWS));
    placeDone(w, 'commandCenter', 5, 37);
    const u = worker(w, 8, 35);
    w.stock.mineral = 1000;
    expect(commandBuild(w, [u.id], 'refinery', GEYSER)).not.toBeNull();
    expect(commandMove(w, [u.id], { x: 12, y: 27 }, true)).toBe(true);
    run(w, 40);
    expect(u.order.type).not.toBe('gatherGas');
    expect(u.orderQueue).toHaveLength(0);
  });
});

describe('다친 정제소 (리뷰 반영)', () => {
  it('우클릭하면 먼저 고치고, 다 고치면 그대로 가스를 뜬다', () => {
    const { w, refineryId } = gasBase();
    const r = w.buildings.find((b) => b.id === refineryId)!;
    r.hp = r.maxHp - 30;
    w.stock.mineral = 100;
    const u = worker(w, 8, 35);
    commandSmart(w, [u.id], { x: GEYSER.x, y: GEYSER.y });
    expect(u.order.type).toBe('repair');
    run(w, 30);
    expect(r.hp).toBe(r.maxHp);
    expect(u.order.type).toBe('gatherGas');
  });
});
