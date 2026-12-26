import { describe, expect, it } from 'vitest';
import { BUILDINGS, type BuildingKind } from '../src/data/buildings.ts';
import { STAGE9_WAVES } from '../src/data/monsters.ts';
import { CRYSTAL } from '../src/data/resources.ts';
import { UNITS } from '../src/data/units.ts';
import { MAP9_ROWS } from '../src/maps/map9.ts';
import { canPlace, commandTrain, missingRequirement } from '../src/sim/commands.ts';
import { createBuilding, createCreature, createTrainedUnit, weaponOf } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { findPath } from '../src/sim/path.ts';
import { canStrike } from '../src/sim/systems/combat.ts';
import { waveComposition } from '../src/sim/systems/waves.ts';
import { addBuilding, createWorld, isWalkable, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 9스테이지 빙하 (2026-12-26): 결정·결정 채굴기·고등 연구소·중장 보행기·자폭형·우두머리 */

function world(): World {
  return createWorld(parseMap(MAP9_ROWS), 1, null, false);
}

function built(w: World, kind: BuildingKind, x: number, y: number) {
  const b = createBuilding(w.nextId++, kind, { x, y });
  b.complete = true;
  b.progress = 1;
  b.hp = BUILDINGS[kind].maxHp;
  addBuilding(w, b);
  return b;
}

describe('9맵 빙하 지도', () => {
  it('결정 광맥 넷(본진 안 하나)과 괴물 입구 북 하나·동 둘', () => {
    const { crystals, entrances } = parseMap(MAP9_ROWS).features;
    const spots = crystals.map((c) => `${c.x},${c.y}`).sort();
    expect(spots).toEqual(['16,31', '34,37', '34,9', '52,24']);
    expect(entrances.north.length).toBe(4);
    expect(entrances.east.length).toBe(8);
    expect(entrances.west.length).toBe(0);
  });

  it('결정 광맥 칸은 늘 막혀 있다', () => {
    const w = world();
    for (const [x, y] of [[16, 31], [17, 32], [34, 9]] as const) expect(isWalkable(w, x, y)).toBe(false);
  });

  it('내 쪽으로 들어오는 길은 얼음 절벽의 3칸 틈 셋뿐', () => {
    const w = world();
    const gaps = [6, 7, 8, 24, 25, 26, 42, 43, 44].flatMap((y) => [y * 64 + 21, y * 64 + 22]);
    const shut = new Set(gaps);
    const main = { x: 10, y: 28 };
    const east = { x: 60, y: 20 };
    expect(findPath((x, y) => isWalkable(w, x, y), east, main)).not.toBeNull();
    expect(findPath((x, y) => !shut.has(y * 64 + x) && isWalkable(w, x, y), east, main)).toBeNull();
  });

  it('공격은 기획서 8-1 줄의 시간(22분, 4:00, 60초마다)에 가치는 측정으로 낮춘 14 x 1.10', () => {
    expect(STAGE9_WAVES.surviveSeconds).toBe(22 * 60);
    expect(STAGE9_WAVES.firstSeconds).toBe(240);
    expect(STAGE9_WAVES.intervalSeconds).toBe(60);
    expect(STAGE9_WAVES.firstValue).toBe(14);
    expect(STAGE9_WAVES.growth).toBe(1.1);
  });
});

describe('결정 채굴기', () => {
  it('결정 광맥 왼쪽 위에만 놓이고 발전기가 있어야 짓는다', () => {
    const w = world();
    expect(missingRequirement(w, 'crystalExtractor')).toBe('generator');
    expect(canPlace(w, 'crystalExtractor', { x: 16, y: 31 })).toBe(true);
    expect(canPlace(w, 'crystalExtractor', { x: 17, y: 31 })).toBe(false);
    expect(canPlace(w, 'crystalExtractor', { x: 10, y: 20 })).toBe(false);
  });

  it('일꾼 없이 30초마다 결정 5, 전력이 모자라면 절반 빠르기', () => {
    const w = world();
    built(w, 'generator', 8, 18);
    built(w, 'crystalExtractor', 16, 31);
    run(w, CRYSTAL.seconds + 0.5);
    expect(w.stock.crystal).toBe(CRYSTAL.perHarvest);
    // 고등 연구소 셋을 더 지어 전력 3+9 > 10 → 절반 빠르기
    built(w, 'advancedLab', 6, 30);
    built(w, 'advancedLab', 9, 30);
    built(w, 'advancedLab', 12, 30);
    run(w, CRYSTAL.seconds);
    expect(w.stock.crystal).toBe(CRYSTAL.perHarvest);
    run(w, CRYSTAL.seconds);
    expect(w.stock.crystal).toBe(CRYSTAL.perHarvest * 2);
  });
});

describe('고등 연구소·중장 보행기', () => {
  it('고등 연구소는 비행장이 있어야 짓는다', () => {
    const w = world();
    expect(missingRequirement(w, 'advancedLab')).toBe('airfield');
    built(w, 'airfield', 6, 18);
    expect(missingRequirement(w, 'advancedLab')).toBeNull();
  });

  it('공장에서 뽑고, 고등 연구소와 결정 25가 있어야 한다', () => {
    const w = world();
    const factory = built(w, 'factory', 8, 18);
    w.stock.mineral = 1000;
    w.stock.gas = 1000;
    w.stock.crystal = 30;
    expect(commandTrain(w, factory.id, 'walker')).toBe(false);
    built(w, 'advancedLab', 13, 18);
    w.stock.crystal = 20;
    expect(commandTrain(w, factory.id, 'walker')).toBe(false);
    w.stock.crystal = 30;
    expect(commandTrain(w, factory.id, 'walker')).toBe(true);
    expect(w.stock.crystal).toBe(30 - UNITS.walker.crystal!);
  });

  it('땅과 하늘을 모두 맞힌다', () => {
    const w = world();
    const walker = createTrainedUnit(w.nextId++, 'walker', { x: 10, y: 28 });
    const spec = weaponOf(walker)!;
    expect(canStrike(spec, createCreature(1, 'flyer', { x: 12, y: 28 }))).toBe(true);
    expect(canStrike(spec, createCreature(2, 'swarm', { x: 12, y: 28 }))).toBe(true);
  });
});

describe('자폭형·우두머리', () => {
  it('자폭형은 6번째, 우두머리는 10번째부터 5번째마다 1기', () => {
    expect(waveComposition(5, STAGE9_WAVES).exploder).toBe(0);
    expect(waveComposition(6, STAGE9_WAVES).exploder).toBeGreaterThan(0);
    expect(waveComposition(9, STAGE9_WAVES).boss).toBe(0);
    expect(waveComposition(10, STAGE9_WAVES).boss).toBe(1);
    expect(waveComposition(11, STAGE9_WAVES).boss).toBe(0);
    expect(waveComposition(15, STAGE9_WAVES).boss).toBe(1);
  });

  it('자폭형은 한 번 터져 둘레 유닛·건물을 다치게 하고 죽는다 (잡은 수에 안 셈)', () => {
    const w = world();
    const wall = built(w, 'barricade', 12, 28);
    const a = createTrainedUnit(w.nextId++, 'assault', { x: 11, y: 28 });
    const b = createTrainedUnit(w.nextId++, 'assault', { x: 11, y: 29 });
    w.units.push(a, b);
    const boom = createCreature(w.nextId++, 'exploder', { x: 10, y: 28.5 });
    w.creatures.push(boom);
    run(w, 0.5);
    expect(w.creatures.includes(boom)).toBe(false);
    expect(w.stats.monstersKilled).toBe(0);
    expect(a.hp).toBeLessThan(UNITS.assault.maxHp);
    expect(b.hp).toBeLessThan(UNITS.assault.maxHp);
    expect(wall.hp).toBeLessThan(BUILDINGS.barricade.maxHp);
  });
});
