import { describe, expect, it } from 'vitest';
import { FLOOD } from '../src/data/environment.ts';
import { BUILDING_SIGHT } from '../src/data/vision.ts';
import { MAP4_ROWS } from '../src/maps/map4.ts';
import { canPlace, commandMove } from '../src/sim/commands.ts';
import { createBuilding, createTrainedUnit } from '../src/sim/entities.ts';
import { enableFlood, floodWarning, isFloodedAt, stepFlood } from '../src/sim/flood.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { enableNight } from '../src/sim/night.ts';
import { findPath } from '../src/sim/path.ts';
import { enableVision, isVisibleAt, refreshVision } from '../src/sim/vision.ts';
import { addBuilding, createWorld, isWalkable, type World } from '../src/sim/world.ts';

function world(): World {
  const w = createWorld(parseMap(MAP4_ROWS), 1, null, false);
  enableFlood(w);
  return w;
}

/** 북쪽 들판 (30,5) 에서 앞마당 북문 바로 안 (34,34) 까지의 길 길이 (없으면 null) */
function northToNatural(w: World): number | null {
  const path = findPath((x, y) => isWalkable(w, x, y), { x: 30, y: 5 }, { x: 34, y: 34 });
  return path?.length ?? null;
}

describe('4맵 호숫가 물 차오름 (12/24)', () => {
  it('지도에 여울·호수가 있고, 여울은 마른 동안 건너며 짓지 못한다', () => {
    const w = world();
    expect(w.map.features.fords.length).toBeGreaterThan(50);
    expect(isWalkable(w, 26, 20)).toBe(true); // 서쪽 여울
    expect(isWalkable(w, 30, 20)).toBe(false); // 호수
    expect(canPlace(w, 'barricade', { x: 26, y: 20 })).toBe(false);
  });

  it(`${FLOOD.firstSeconds / 60}분에 잠겨 ${FLOOD.durationSeconds / 60}분 뒤 빠지고, 30초 전에 경고한다`, () => {
    expect(isFloodedAt(FLOOD.firstSeconds - 1)).toBe(false);
    expect(isFloodedAt(FLOOD.firstSeconds)).toBe(true);
    expect(isFloodedAt(FLOOD.firstSeconds + FLOOD.durationSeconds)).toBe(false);
    expect(isFloodedAt(FLOOD.firstSeconds + FLOOD.intervalSeconds)).toBe(true);
    const w = world();
    expect(floodWarning(w, FLOOD.firstSeconds - 20)).toBeCloseTo(20);
    expect(floodWarning(w, FLOOD.firstSeconds - 40)).toBeNull();
  });

  it('잠기면 여울이 막혀 북쪽에서 앞마당으로 가는 길이 호수를 돌아 길어진다', () => {
    const w = world();
    const dry = northToNatural(w)!;
    stepFlood(w, FLOOD.firstSeconds);
    expect(isWalkable(w, 26, 20)).toBe(false);
    const wet = northToNatural(w)!;
    expect(wet).toBeGreaterThan(dry + 15);
  });

  it('잠기는 순간 여울 위의 유닛은 뭍으로 밀려나고, 건너던 이동은 돌아가는 길로 바뀐다', () => {
    const w = world();
    const onFord = createTrainedUnit(w.nextId++, 'rifleman', { x: 26, y: 20 });
    const crossing = createTrainedUnit(w.nextId++, 'rifleman', { x: 26, y: 8 });
    w.units.push(onFord, crossing);
    commandMove(w, [crossing.id], { x: 26, y: 31 - 1 });
    stepFlood(w, FLOOD.firstSeconds);
    expect(isWalkable(w, Math.round(onFord.x), Math.round(onFord.y))).toBe(true);
    // 깊은 물을 건너뛰지 않고 여울 끝(서쪽 여울 x25~27) 뭍으로
    expect(Math.round(onFord.x)).toBeGreaterThanOrEqual(24);
    expect(Math.round(onFord.x)).toBeLessThanOrEqual(28);
    expect(crossing.path.every((p) => isWalkable(w, p.x, p.y))).toBe(true);
  });
});

describe('정찰탑 (12/24 사용자 요청)', () => {
  it('둘레 12칸을 보고 밤에도 시야가 줄지 않는다', () => {
    const w = world();
    enableNight(w);
    enableVision(w);
    const tower = createBuilding(w.nextId++, 'scoutTower', { x: 12, y: 40 });
    tower.complete = true;
    tower.progress = 1;
    addBuilding(w, tower);
    w.night!.active = true;
    refreshVision(w);
    expect(BUILDING_SIGHT.scoutTower).toBe(12);
    expect(isVisibleAt(w, 12, 40 - 11)).toBe(true);
  });
});
