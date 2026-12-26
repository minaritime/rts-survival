import { describe, expect, it } from 'vitest';
import { STAGE8_WAVES } from '../src/data/monsters.ts';
import { MAP8_ROWS } from '../src/maps/map8.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { findPath } from '../src/sim/path.ts';
import { createWorld, isWalkable, type World } from '../src/sim/world.ts';

/** 8스테이지 산악 (2026-12-26): 좁은 길목이 많은 생존 20분, 밤 */

function world(): World {
  return createWorld(parseMap(MAP8_ROWS), 1, null, false);
}

/** 이 칸들을 막으면 a 에서 b 로 못 가는지 */
function cutBy(w: World, blocked: readonly (readonly [number, number])[], a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const shut = new Set(blocked.map(([x, y]) => y * 64 + x));
  return findPath((x, y) => !shut.has(y * 64 + x) && isWalkable(w, x, y), a, b) === null;
}

describe('8맵 산악', () => {
  it('좌우 대칭이고 괴물 입구는 북·서·동', () => {
    for (const row of MAP8_ROWS) expect(row.replace(/[SDWE]/g, '.')).toBe([...row].reverse().join('').replace(/[SDWE]/g, '.'));
    const { entrances } = parseMap(MAP8_ROWS).features;
    expect(entrances.north.length).toBe(4);
    expect(entrances.west.length).toBe(4);
    expect(entrances.east.length).toBe(4);
  });

  it('본진으로 들어가는 길은 2칸 길목 셋(북·서·동)뿐', () => {
    const w = world();
    const main = { x: 30, y: 40 };
    const north = { x: 31, y: 1 };
    const passes: (readonly [number, number])[] = [
      [31, 28], [32, 28], // 앞마당 → 본진
      [18, 37], [18, 38], // 서
      [45, 37], [45, 38], // 동
    ];
    expect(cutBy(w, [], north, main)).toBe(false);
    expect(cutBy(w, passes, north, main)).toBe(true);
    expect(cutBy(w, passes.slice(2), north, main)).toBe(false);
  });

  it('앞마당 골짜기로 들어가는 길은 2칸 길목 셋(북·서·동) + 본진 쪽', () => {
    const w = world();
    const natural = { x: 30, y: 22 };
    const west = { x: 2, y: 20 };
    const passes: (readonly [number, number])[] = [[31, 12], [32, 12], [18, 20], [18, 21], [45, 20], [45, 21], [31, 29], [32, 29]];
    expect(cutBy(w, passes, west, natural)).toBe(true);
  });

  it('공격은 기획서 8-1 줄: 20분, 4:30, 60초마다, 14 x 1.15', () => {
    expect(STAGE8_WAVES.surviveSeconds).toBe(20 * 60);
    expect(STAGE8_WAVES.firstSeconds).toBe(270);
    expect(STAGE8_WAVES.intervalSeconds).toBe(60);
    expect(STAGE8_WAVES.firstValue).toBe(14);
    expect(STAGE8_WAVES.growth).toBe(1.15);
  });
});
