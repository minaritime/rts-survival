import { describe, expect, test } from 'vitest';
import { NIGHT } from '../src/data/environment.ts';
import { UNIT_SIGHT } from '../src/data/vision.ts';
import { createBuilding, createCreature, createTrainedUnit } from '../src/sim/entities.ts';
import { enableNight, isNightAt, nextNightChange, nightWarning } from '../src/sim/night.ts';
import { enableVision, isExploredAt, isVisibleAt, refreshVision } from '../src/sim/vision.ts';
import { addBuilding } from '../src/sim/world.ts';
import { commander, newWorld, run } from './helpers.ts';

function place(world: ReturnType<typeof newWorld>, x: number, y: number): void {
  const c = commander(world);
  c.x = x;
  c.y = y;
  c.prevX = x;
  c.prevY = y;
}

describe('시야·안개 (12/07)', () => {
  test('꺼져 있으면(튜토리얼·테스트 기본) 어디나 보인다', () => {
    const world = newWorld();
    expect(isVisibleAt(world, 60, 1)).toBe(true);
  });

  test('지휘관 시야 안만 보이고, 떠나도 가 본 곳은 기억한다', () => {
    const world = newWorld();
    place(world, 30, 40);
    enableVision(world);
    const r = UNIT_SIGHT.commander;
    expect(isVisibleAt(world, 30 + r - 1, 40)).toBe(true);
    expect(isVisibleAt(world, 30 + r + 2, 40)).toBe(false);
    expect(isExploredAt(world, 60, 5)).toBe(false);
    place(world, 10, 40);
    refreshVision(world);
    expect(isVisibleAt(world, 30, 40)).toBe(false);
    expect(isExploredAt(world, 30, 40)).toBe(true);
  });

  test('밤에는 시야가 절반, 모닥불(불빛)은 그대로', () => {
    const world = newWorld();
    place(world, 30, 40);
    const fire = createBuilding(world.nextId++, 'campfire', { x: 10, y: 40 });
    fire.complete = true;
    addBuilding(world, fire);
    enableNight(world);
    enableVision(world);
    const r = UNIT_SIGHT.commander;
    world.night!.active = true;
    refreshVision(world);
    expect(isVisibleAt(world, 30 + Math.ceil(r * NIGHT.sightScale) + 1, 40)).toBe(false);
    expect(isVisibleAt(world, 30 + Math.floor(r * NIGHT.sightScale), 40)).toBe(true);
    expect(isVisibleAt(world, 14, 40)).toBe(true); // 모닥불 5칸
  });
});

describe('밤 (기획.md 9장: 5분 낮 / 3분 밤, 괴물 공격 +25%)', () => {
  test('낮·밤 주기와 30초 전 경고', () => {
    expect(isNightAt(299)).toBe(false);
    expect(isNightAt(300)).toBe(true);
    expect(isNightAt(479)).toBe(true);
    expect(isNightAt(480)).toBe(false);
    expect(nextNightChange(100)).toEqual({ at: 300, toNight: true });
    expect(nextNightChange(400)).toEqual({ at: 480, toNight: false });
    const world = newWorld();
    enableNight(world);
    expect(nightWarning(world, 260)).toBeNull();
    expect(nightWarning(world, 275)).toBe(25);
  });

  test('밤에는 괴물이 25% 더 아프게 때린다', () => {
    const hitOnce = (atNight: boolean): number => {
      const world = newWorld();
      enableNight(world);
      if (atNight) world.tick = 301 * 20;
      const soldier = createTrainedUnit(world.nextId++, 'rifleman', { x: 30, y: 40 });
      soldier.hp = 1000;
      world.units.push(soldier);
      const c = commander(world);
      c.hp = 1e9;
      world.satiety = 100;
      world.creatures.push(createCreature(world.nextId++, 'swarm', { x: 31, y: 40 }));
      run(world, 0.2);
      return 1000 - soldier.hp;
    };
    expect(hitOnce(false)).toBe(5);
    expect(hitOnce(true)).toBeCloseTo(5 * NIGHT.monsterDamage);
  });
});
