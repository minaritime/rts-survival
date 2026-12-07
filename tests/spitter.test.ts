import { describe, expect, test } from 'vitest';
import { CREATURES, STAGE1_WAVES, STAGE2_WAVES } from '../src/data/monsters.ts';
import { createBuilding, createCreature, createTrainedUnit } from '../src/sim/entities.ts';
import { waveComposition, waveValue } from '../src/sim/systems/waves.ts';
import { addBuilding } from '../src/sim/world.ts';
import { newWorld, run } from './helpers.ts';

describe('침 뱉기 (기획.md 5-2: 가치 2, 체력 50, 공격 8, 사거리 5, 벽 너머 공격)', () => {
  test('2맵은 5번째 공격부터 섞이고, 1맵은 안 나온다. 가치 합은 그 공격 가치와 1 안쪽으로 같다', () => {
    expect(waveComposition(4, STAGE2_WAVES).spitter).toBe(0);
    const c5 = waveComposition(5, STAGE2_WAVES);
    expect(c5.spitter).toBeGreaterThanOrEqual(1);
    const value = c5.swarm + c5.charger * CREATURES.charger.value + c5.spitter * CREATURES.spitter.value;
    expect(Math.abs(value - waveValue(5, STAGE2_WAVES))).toBeLessThanOrEqual(1);
    for (let n = 1; n <= 12; n++) expect(waveComposition(n, STAGE1_WAVES).spitter).toBe(0);
  });

  test('벽 앞에 서면 벽 대신 그 너머 사거리 안의 내 유닛을 쏜다', () => {
    const world = newWorld();
    // 1맵 아래 풀밭: 벽 줄 y=40 (x 10~20), 그 남쪽 3칸에 소총병, 북쪽에 침 뱉기
    for (let x = 10; x <= 20; x++) {
      const wall = createBuilding(world.nextId++, 'barricade', { x, y: 40 });
      wall.complete = true;
      wall.progress = 1;
      wall.hp = wall.maxHp;
      addBuilding(world, wall);
    }
    const soldier = createTrainedUnit(world.nextId++, 'rifleman', { x: 15, y: 43 });
    world.units.push(soldier);
    const spitter = createCreature(world.nextId++, 'spitter', { x: 15, y: 38 });
    world.creatures.push(spitter);
    const hpBefore = soldier.hp;
    run(world, 3);
    expect(soldier.hp).toBeLessThan(hpBefore);
    expect(world.buildings.filter((b) => b.kind === 'barricade').every((b) => b.hp === b.maxHp)).toBe(true);
  });
});
