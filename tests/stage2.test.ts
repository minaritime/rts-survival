import { describe, expect, test } from 'vitest';
import { CREATURES, STAGE2_WAVES } from '../src/data/monsters.ts';
import { MAP2_ROWS } from '../src/maps/map2.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { findPath, findPathNextTo } from '../src/sim/path.ts';
import { spawnWave, startWaves } from '../src/sim/systems/waves.ts';
import { createWorld, elapsedSeconds, entranceDirections, isWalkable, type World } from '../src/sim/world.ts';
import { commander, run } from './helpers.ts';

function stage2(): World {
  const world = createWorld(parseMap(MAP2_ROWS));
  startWaves(world, STAGE2_WAVES);
  return world;
}

describe('2스테이지 숲 (기획.md 10장 2번, 8-1)', () => {
  test('지도: 괴물 입구 세 방향, 배급처 셋, 가스 분출구 셋(본진·앞마당·먼 확장)', () => {
    const world = stage2();
    expect(entranceDirections(world)).toEqual(['north', 'east', 'west']);
    expect(world.map.features.feeders).toHaveLength(3);
    expect(world.map.features.geysers).toHaveLength(3);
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

  test('공격: 5:00 첫 공격, 55초마다, 끝나기 2분 전(16:00)부터 27.5초마다, 18분에 끝', () => {
    const world = stage2();
    const c = commander(world);
    c.hp = 1e9; // 공격 일정만 본다
    const times: number[] = [];
    const ways: number[] = [];
    let last = world.waves.number;
    while (world.outcome === 'playing' && elapsedSeconds(world) < STAGE2_WAVES.surviveSeconds) {
      world.satiety = 100;
      const coming = world.waves.directions;
      run(world, 1);
      world.creatures.splice(0); // 쌓이면 느려지기만 한다
      if (world.waves.number !== last) {
        times.push(Math.round(elapsedSeconds(world)));
        ways.push(new Set(coming).size);
        last = world.waves.number;
      }
    }
    expect(times).toEqual([300, 355, 410, 465, 520, 575, 630, 685, 740, 795, 850, 905, 960, 988, 1015, 1043, 1070]);
    // 5번째부터 두 방향, 10번째부터 세 방향에서 한꺼번에
    expect(ways).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3]);
  });

  test('뒤 공격일수록 괴물이 강하다 (체력·공격 +6%씩), 여러 방향에 고루 나뉜다', () => {
    const world = stage2();
    spawnWave(world, 11, ['north', 'west']);
    const swarm = world.creatures.filter((m) => m.kind === 'swarm');
    expect(swarm[0]!.maxHp).toBe(Math.round(CREATURES.swarm.maxHp * 1.6));
    expect(swarm[0]!.power).toBeCloseTo(1.6, 5);
    const monsters = world.creatures.filter((m) => m.kind !== 'grazer');
    const north = monsters.filter((m) => m.y < 3).length;
    expect(Math.abs(north * 2 - monsters.length)).toBeLessThanOrEqual(1);
  });
});
