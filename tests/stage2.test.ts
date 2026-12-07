import { describe, expect, test } from 'vitest';
import { STAGE2_WAVES } from '../src/data/monsters.ts';
import { MAP2_ROWS } from '../src/maps/map2.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { findPath, findPathNextTo } from '../src/sim/path.ts';
import { startWaves, waveComposition } from '../src/sim/systems/waves.ts';
import { createWorld, elapsedSeconds, entranceDirections, isWalkable, type World } from '../src/sim/world.ts';
import { commander, run } from './helpers.ts';

function stage2(): World {
  const world = createWorld(parseMap(MAP2_ROWS));
  startWaves(world, STAGE2_WAVES);
  return world;
}

describe('2스테이지 숲 (기획.md 10장 2번, 8-1)', () => {
  test('지도: 괴물 입구 세 방향, 배급처 셋, 가스 분출구 둘', () => {
    const world = stage2();
    expect(entranceDirections(world)).toEqual(['north', 'east', 'west']);
    expect(world.map.features.feeders).toHaveLength(3);
    expect(world.map.features.geysers).toHaveLength(2);
  });

  test('모든 입구·배급처·자원에서 시작 자리까지 길이 있다', () => {
    const world = stage2();
    const walk = (x: number, y: number): boolean => isWalkable(world, x, y);
    const { start, entrances, feeders, minerals, geysers } = world.map.features;
    for (const p of [...entrances.north, ...entrances.east, ...entrances.west]) {
      expect(findPath(walk, p, start), `입구 (${p.x}, ${p.y})`).not.toBeNull();
    }
    for (const p of [...feeders, ...minerals, ...geysers]) {
      expect(findPathNextTo(walk, start, p), `(${p.x}, ${p.y})`).not.toBeNull();
    }
  });

  test('공격: 5:00 첫 공격, 75초마다, 끝나기 2분 전(16:00)부터 37.5초마다, 18분에 끝', () => {
    const world = stage2();
    const c = commander(world);
    c.hp = 1e9; // 공격 일정만 본다
    const times: number[] = [];
    let last = world.waves.number;
    while (world.outcome === 'playing' && elapsedSeconds(world) < STAGE2_WAVES.surviveSeconds) {
      world.satiety = 100;
      run(world, 1);
      if (world.waves.number !== last) {
        times.push(Math.round(elapsedSeconds(world)));
        last = world.waves.number;
      }
    }
    expect(times).toEqual([300, 375, 450, 525, 600, 675, 750, 825, 900, 975, 1013, 1050]);
    expect(times.at(-1)!).toBeLessThan(STAGE2_WAVES.surviveSeconds);
    // 가치 8 x 1.18^(n-1): 11번째(16:00 무렵)는 약 42 (기획.md 8-1 "마지막 무렵 가치")
    const c11 = waveComposition(11, STAGE2_WAVES);
    expect(c11.swarm + c11.charger * 3 + c11.spitter * 2).toBeGreaterThanOrEqual(41);
  });
});
