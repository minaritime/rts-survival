import { describe, expect, test } from 'vitest';
import { BUILDINGS, FARM, STAGE_UNLOCKS } from '../src/data/buildings.ts';
import { commandBuild } from '../src/sim/commands.ts';
import { createBuilding } from '../src/sim/entities.ts';
import { recomputeFoodCap } from '../src/sim/systems/support.ts';
import { addBuilding, type World } from '../src/sim/world.ts';
import { newWorld, run } from './helpers.ts';

/** 다 지은 내 건물을 바로 세운다 (짓는 과정은 다른 테스트가 본다) */
function built(world: World, kind: 'commandCenter' | 'farm' | 'storage', at: { x: number; y: number }): void {
  const b = createBuilding(world.nextId++, kind, at);
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(world, b);
  recomputeFoodCap(world);
}

describe('농장·저장고 (기획.md 4-2, 6장: 2맵부터)', () => {
  test('농장은 30초마다 식량 6 (분당 12)', () => {
    const world = newWorld();
    // 배급처(1맵 (10,28) 등) 6칸 밖 남쪽 풀밭에
    built(world, 'commandCenter', { x: 30, y: 38 });
    built(world, 'farm', { x: 36, y: 42 });
    world.stock.food = 0;
    const gains: number[] = [];
    for (let s = 0; s < 90; s++) {
      world.satiety = 100; // 지휘관이 먹지 않게
      const before = world.stock.food;
      run(world, 1);
      if (world.stock.food > before) gains.push(s + 1);
    }
    expect(gains).toEqual([30, 60, 90]);
    expect(world.stock.food).toBe(FARM.food * 3);
  });

  test('저장고는 식량 한도에 100씩 더한다 (여러 개면 합), 부서지면 되돌림', () => {
    const world = newWorld();
    built(world, 'commandCenter', { x: 10, y: 20 });
    expect(world.foodCap).toBe(BUILDINGS.commandCenter.foodCap);
    built(world, 'storage', { x: 20, y: 30 });
    built(world, 'storage', { x: 23, y: 30 });
    expect(world.foodCap).toBe(50 + 200);
    world.stock.food = 240;
    world.buildings.find((b) => b.kind === 'storage')!.hp = 0;
    run(world, 0.1);
    expect(world.foodCap).toBe(150);
    expect(world.stock.food).toBe(150);
  });

  test('잠긴 스테이지(1맵)에서는 농장·저장고를 못 짓는다', () => {
    const world = newWorld();
    built(world, 'commandCenter', { x: 10, y: 20 });
    world.stock.mineral = 1000;
    world.lockedBuildings = new Set(STAGE_UNLOCKS);
    expect(commandBuild(world, [world.commanderId], 'farm', { x: 20, y: 30 })).toBeNull();
    world.lockedBuildings = new Set();
    expect(commandBuild(world, [world.commanderId], 'farm', { x: 20, y: 30 })).not.toBeNull();
  });
});
