import { describe, expect, it } from 'vitest';
import { BUILDINGS, type BuildingKind } from '../src/data/buildings.ts';
import { MAP12_ROWS } from '../src/maps/map12.ts';
import { canPlace } from '../src/sim/commands.ts';
import { createBuilding, createTrainedUnit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { findPath } from '../src/sim/path.ts';
import { commandResearch } from '../src/sim/research.ts';
import { bunkerSeats, commandBoard } from '../src/sim/systems/bunker.ts';
import { addBuilding, createWorld, isWalkable, type World } from '../src/sim/world.ts';
import { gateClusters } from '../src/view/gateClusters.ts';

/** 12스테이지 폐광 (2026-12-27): 가운데 본진 굴, 북쪽 수직갱 둘, 벙커 확장 */

function world(): World {
  return createWorld(parseMap(MAP12_ROWS), 1, null, false);
}

function built(w: World, kind: BuildingKind, x: number, y: number) {
  const b = createBuilding(w.nextId++, kind, { x, y });
  b.complete = true;
  b.progress = 1;
  b.hp = BUILDINGS[kind].maxHp;
  addBuilding(w, b);
  return b;
}

describe('12맵 폐광 지도', () => {
  it('괴물 입구: 북쪽 수직갱 둘(따로 그리는 덩이 둘), 서·동 굴', () => {
    const { entrances, crystals, geysers } = parseMap(MAP12_ROWS).features;
    expect(entrances.north.map((p) => p.x).sort((a, b) => a - b)).toEqual([7, 8, 9, 54, 55, 56]);
    expect(gateClusters(entrances.north).map((c) => c.length)).toEqual([3, 3]);
    expect(entrances.west.map((p) => p.y)).toEqual([39, 40, 41]);
    expect(entrances.east.map((p) => p.y)).toEqual([39, 40, 41]);
    expect(crystals.map((c) => `${c.x},${c.y}`).sort()).toEqual(['10,17', '52,17']);
    expect(geysers.length).toBe(4);
  });

  it('본진 굴은 서·동 굴 입구와 앞마당으로 가는 남쪽 굴로만 바깥과 이어진다', () => {
    const w = world();
    const start = w.map.features.start;
    const { north, west, east } = w.map.features.entrances;
    const shut = new Set<number>();
    for (let y = 17; y <= 19; y++) {
      shut.add(y * 64 + 19);
      shut.add(y * 64 + 44);
    }
    for (let x = 30; x <= 33; x++) shut.add(33 * 64 + x);
    for (const gate of [north[0]!, north[5]!, west[0]!, east[0]!]) {
      expect(findPath((x, y) => isWalkable(w, x, y), gate, start)).not.toBeNull();
      expect(findPath((x, y) => !shut.has(y * 64 + x) && isWalkable(w, x, y), gate, start)).toBeNull();
    }
  });

  it('시작 사령부는 가운데 본진 굴, 앞마당·곁방 사령부 자리는 놓을 수 있다', () => {
    const w = createWorld(parseMap(MAP12_ROWS), 1, null, true);
    const cc = w.buildings.find((b) => b.kind === 'commandCenter')!;
    expect(cc.x).toBeGreaterThan(21);
    expect(cc.x).toBeLessThan(40);
    expect(cc.y).toBeLessThan(29);
    for (const at of [{ x: 30, y: 40 }, { x: 6, y: 22 }, { x: 55, y: 22 }]) expect([at, canPlace(w, 'commandCenter', at, [])]).toEqual([at, true]);
  });
});

describe('벙커 확장 (보병 연구소, 12맵만)', () => {
  it('잠긴 판에서는 못 하고, 열린 판에서는 보병 연구소에서 시작한다', () => {
    const w = world();
    const lab = built(w, 'infantryLab', 28, 24);
    w.stock.mineral = 1000;
    w.stock.gas = 1000;
    w.lockedUpgrades = new Set(['bunkerExpansion']);
    expect(commandResearch(w, lab.id, 'bunkerExpansion')).toBe(false);
    w.lockedUpgrades = new Set();
    expect(commandResearch(w, lab.id, 'bunkerExpansion')).toBe(true);
  });

  it('마치면 벙커에 4기 대신 6기가 탄다', () => {
    const w = world();
    const bunker = built(w, 'bunker', 28, 24);
    for (let i = 0; i < 4; i++) bunker.garrison.push(createTrainedUnit(w.nextId++, 'rifleman', { x: 28, y: 24 }));
    const extra = createTrainedUnit(w.nextId++, 'rifleman', { x: 31, y: 25 });
    w.units.push(extra);
    expect(bunkerSeats(w, bunker)).toBe(4);
    expect(commandBoard(w, [extra.id], bunker.id)).toBe(false);
    w.upgrades.player.bunkerExpansion = 1;
    expect(bunkerSeats(w, bunker)).toBe(6);
    expect(commandBoard(w, [extra.id], bunker.id)).toBe(true);
  });
});
