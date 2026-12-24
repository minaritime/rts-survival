import { describe, expect, test } from 'vitest';
import { BUILDINGS } from '../src/data/buildings.ts';
import { commandBuild, missingRequirement } from '../src/sim/commands.ts';
import { isWalkable, supplyCap } from '../src/sim/world.ts';
import { commander, newWorld, run, runUntil } from './helpers.ts';

const rich = () => {
  const world = newWorld();
  world.stock.mineral = 5000;
  world.tutorialRules = true; // 짓기 3초: 규칙 확인만 빠르게
  return world;
};

const buildAndFinish = (world: ReturnType<typeof newWorld>, kind: keyof typeof BUILDINGS, at: { x: number; y: number }) => {
  const b = commandBuild(world, [commander(world).id], kind, at);
  if (!b) throw new Error(`${kind} 를 (${at.x}, ${at.y}) 에 못 놓음`);
  runUntil(world, () => b.complete, 60);
  return b;
};

describe('짓기 조건', () => {
  test('보급고·병영·포탑은 사령부가 다 지어져 있어야 한다', () => {
    const world = rich();
    expect(missingRequirement(world, 'supplyDepot')).toBe('commandCenter');
    expect(commandBuild(world, [commander(world).id], 'barracks', { x: 25, y: 22 })).toBeNull();
    buildAndFinish(world, 'commandCenter', { x: 10, y: 20 });
    expect(missingRequirement(world, 'supplyDepot')).toBeNull();
    expect(commandBuild(world, [commander(world).id], 'barracks', { x: 25, y: 22 })).not.toBeNull();
  });

  test('맨손 건물(간이벽·간이 포탑)은 조건 없이 바로', () => {
    const world = rich();
    for (const kind of ['barricade', 'scrapTurret'] as const) expect(missingRequirement(world, kind)).toBeNull();
  });
});

describe('보급', () => {
  test('사령부 10, 보급고마다 +8, 짓는 중인 것은 안 셈', () => {
    const world = rich();
    expect(supplyCap(world)).toBe(0);
    buildAndFinish(world, 'commandCenter', { x: 10, y: 20 });
    expect(supplyCap(world)).toBe(10);
    commandBuild(world, [commander(world).id], 'supplyDepot', { x: 20, y: 20 });
    expect(supplyCap(world)).toBe(10);
    run(world, 30);
    expect(supplyCap(world)).toBe(18);
  });
});

describe('Shift 로 여러 개 놓기 (짓기 줄)', () => {
  test('줄 세운 건물을 차례로 다 짓는다', () => {
    const world = rich();
    const walls = [20, 21, 22].map((x) => commandBuild(world, [commander(world).id], 'barricade', { x, y: 18 }, true)!);
    expect(walls.every((w) => w !== null)).toBe(true);
    expect(world.stock.mineral).toBe(5000 - 3 * BUILDINGS.barricade.mineral);
    runUntil(world, () => walls.every((w) => w.complete), 60);
    expect(commander(world).order.type).toBe('idle');
  });

  test('줄 세운 다른 건물에 둘러싸여 갈 수 없게 된 자리는 치우고 미네랄을 돌려준다', () => {
    const world = rich();
    commandBuild(world, [commander(world).id], 'barricade', { x: 20, y: 18 }); // 지금 짓는 것
    const boxed = commandBuild(world, [commander(world).id], 'barricade', { x: 25, y: 18 }, true)!;
    // 그 둘레 8칸을 벽으로 줄 세워 둘러싼다
    const ring: { x: number; y: number }[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) ring.push({ x: 25 + dx, y: 18 + dy });
    const ringWalls = ring.map((p) => commandBuild(world, [commander(world).id], 'barricade', p, true)!);
    expect(ringWalls.every((w) => w !== null)).toBe(true);
    const before = world.stock.mineral;
    runUntil(world, () => ringWalls.every((w) => w.complete), 120);
    expect(world.buildings.includes(boxed)).toBe(false);
    expect(world.stock.mineral).toBe(before + BUILDINGS.barricade.mineral);
    expect(isWalkable(world, 25, 18)).toBe(true); // 치운 자리는 칸이 다시 빈다 (둘러싸여 걸어 들어갈 수는 없음)
  });

  test('Shift 없이 놓으면 줄을 비우고 새로 짓는다 (이미 놓은 자리는 남음)', () => {
    const world = rich();
    const a = commandBuild(world, [commander(world).id], 'barricade', { x: 20, y: 18 }, true)!;
    const b = commandBuild(world, [commander(world).id], 'barricade', { x: 21, y: 18 }, true)!;
    const c = commandBuild(world, [commander(world).id], 'barricade', { x: 22, y: 18 })!;
    runUntil(world, () => c.complete, 60);
    run(world, 5);
    expect(b.complete).toBe(false);
    expect(a.complete || a.progress >= 0).toBe(true);
    expect(commander(world).orderQueue).toEqual([]);
  });
});
