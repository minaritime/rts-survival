import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../src/data/buildings.ts';
import { COLD } from '../src/data/environment.ts';
import { CREATURES } from '../src/data/monsters.ts';
import { UNITS } from '../src/data/units.ts';
import { MAP5_ROWS } from '../src/maps/map5.ts';
import { canPlace } from '../src/sim/commands.ts';
import { coldWarning, enableCold, isColdAt, stepCold } from '../src/sim/cold.ts';
import { createBuilding, createCreature, createTrainedUnit, type Creature } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { isUnderpowered, powerSupply, powerUsed } from '../src/sim/power.ts';
import { waveComposition } from '../src/sim/systems/waves.ts';
import { STAGE5_WAVES } from '../src/data/monsters.ts';
import { addBuilding, createWorld, isWalkable, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';
import type { BuildingKind } from '../src/data/buildings.ts';

function world(): World {
  return createWorld(parseMap(MAP5_ROWS), 1, null, false);
}

function built(w: World, kind: BuildingKind, x: number, y: number) {
  const b = createBuilding(w.nextId++, kind, { x, y });
  b.complete = true;
  b.progress = 1;
  b.hp = BUILDINGS[kind].maxHp;
  addBuilding(w, b);
  return b;
}

function flyer(w: World, x: number, y: number): Creature {
  const c = createCreature(w.nextId++, 'flyer', { x, y });
  w.creatures.push(c);
  return c;
}

describe('5맵 비행형 괴물 (12/24)', () => {
  it('얼음 능선을 넘어 곧장 날아온다', () => {
    const w = world();
    built(w, 'commandCenter', 39, 36);
    const f = flyer(w, 40, 20);
    let overRock = false;
    for (let i = 0; i < 20 * 8; i++) {
      run(w, 0.05);
      if (!isWalkable(w, Math.round(f.x), Math.round(f.y)) && Math.round(f.y) < 33) overRock = true;
    }
    expect(overRock).toBe(true);
    expect(f.y).toBeGreaterThan(32);
    expect(Math.abs(f.x - 40)).toBeLessThan(1.5);
  });

  it('포탑·돌격병은 못 맞히고 소총병·대공포는 맞힌다. 대공포는 땅 괴물을 안 쏜다', () => {
    const w = world();
    built(w, 'turret', 30, 36);
    const assault = createTrainedUnit(w.nextId++, 'assault', { x: 34, y: 37 });
    w.units.push(assault);
    const f = flyer(w, 32, 37);
    f.cooldown = 999; // 이 시험에서는 괴물이 때리지 않게
    run(w, 3);
    expect(f.hp).toBe(CREATURES.flyer.maxHp);

    const rifle = createTrainedUnit(w.nextId++, 'rifleman', { x: 32, y: 39 });
    w.units.push(rifle);
    run(w, 2);
    expect(f.hp).toBeLessThan(CREATURES.flyer.maxHp);

    const w2 = world();
    built(w2, 'generator', 24, 36);
    built(w2, 'aaGun', 30, 36);
    const swarm = createCreature(w2.nextId++, 'swarm', { x: 32, y: 37 });
    swarm.cooldown = 999;
    w2.creatures.push(swarm);
    run(w2, 2);
    expect(swarm.hp).toBe(CREATURES.swarm.maxHp);
    const f2 = flyer(w2, 32, 38);
    f2.cooldown = 999;
    run(w2, 2);
    expect(f2.hp).toBeLessThan(CREATURES.flyer.maxHp);
  });

  it('떠 있는 비행형 밑에도 지을 수 있다 (땅 괴물은 막음)', () => {
    const w = world();
    built(w, 'commandCenter', 25, 38);
    flyer(w, 31, 41);
    expect(canPlace(w, 'generator', { x: 31, y: 41 })).toBe(true);
    const ground = createCreature(w.nextId++, 'swarm', { x: 31, y: 41 });
    w.creatures.push(ground);
    expect(canPlace(w, 'generator', { x: 31, y: 41 })).toBe(false);
  });

  it('5맵 공격은 4번째부터 비행형이 섞인다', () => {
    expect(waveComposition(3, STAGE5_WAVES).flyer).toBe(0);
    expect(waveComposition(4, STAGE5_WAVES).flyer).toBeGreaterThan(0);
  });
});

describe('전력 (기획.md 4-1)', () => {
  it('발전기마다 10, 대공포가 1을 쓰고, 모자라면 절반 빠르기로 쏜다', () => {
    const w = world();
    const gen = built(w, 'generator', 24, 36);
    const aa = built(w, 'aaGun', 30, 36);
    expect(powerSupply(w)).toBe(10);
    expect(powerUsed(w)).toBe(1);
    expect(isUnderpowered(w, aa)).toBe(false);
    w.buildings.splice(w.buildings.indexOf(gen), 1);
    expect(isUnderpowered(w, aa)).toBe(true);
    const f = flyer(w, 32, 37);
    f.cooldown = 999;
    run(w, 0.1);
    expect(aa.cooldown).toBeGreaterThan(1.5);
  });
});

describe('혹한 (12/24 사용자 확정: 사령부·발전기 곁 + 벙커 안)', () => {
  it('6분마다 2분, 30초 전에 경고한다', () => {
    const w = world();
    enableCold(w);
    expect(isColdAt(COLD.firstSeconds - 1)).toBe(false);
    expect(isColdAt(COLD.firstSeconds)).toBe(true);
    expect(isColdAt(COLD.firstSeconds + COLD.durationSeconds)).toBe(false);
    expect(coldWarning(w, COLD.firstSeconds - 10)).toBeCloseTo(10);
  });

  it('따뜻한 곳 밖의 생물 유닛만 초당 1 다친다', () => {
    const w = world();
    enableCold(w);
    built(w, 'commandCenter', 30, 36);
    const warm = createTrainedUnit(w.nextId++, 'rifleman', { x: 34, y: 37 });
    const cold = createTrainedUnit(w.nextId++, 'rifleman', { x: 10, y: 20 });
    const tank = createTrainedUnit(w.nextId++, 'tank', { x: 12, y: 20 });
    w.units.push(warm, cold, tank);
    stepCold(w, COLD.firstSeconds + 1, 1);
    expect(warm.hp).toBe(UNITS.rifleman.maxHp);
    expect(cold.hp).toBe(UNITS.rifleman.maxHp - COLD.damagePerSecond);
    expect(tank.hp).toBe(UNITS.tank.maxHp);
    stepCold(w, COLD.firstSeconds - 1, 1);
    expect(cold.hp).toBe(UNITS.rifleman.maxHp - COLD.damagePerSecond);
  });
});
