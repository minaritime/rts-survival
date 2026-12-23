import { describe, expect, test } from 'vitest';
import { START } from '../src/data/resources.ts';
import { commandGather } from '../src/sim/commands.ts';
import { isWalkable, nodeAt, removeNode } from '../src/sim/world.ts';
import { commander, newWorld, node, run, runUntil } from './helpers.ts';

const idle = (world: ReturnType<typeof newWorld>) => () => commander(world).order.type === 'idle';

describe('잔해 뒤지기', () => {
  test('다가가서 3초 뒤지면 미네랄 50, 잔해는 사라지고 그 칸은 지나갈 수 있다', () => {
    const world = newWorld();
    const debris = node(world, 18, 31);
    commandGather(world, [commander(world).id], debris.id);
    runUntil(world, idle(world), 30);
    expect(world.stock.mineral).toBe(START.mineral + 50);
    expect(nodeAt(world, 18, 31)).toBeUndefined();
    expect(isWalkable(world, 18, 31)).toBe(true);
  });
});

describe('채집 중 예외 상황', () => {
  test('대상이 사라지면 멈춘다', () => {
    const world = newWorld();
    const debris = node(world, 18, 31);
    commandGather(world, [commander(world).id], debris.id);
    run(world, 0.5);
    removeNode(world, debris);
    run(world, 0.1);
    expect(commander(world).order.type).toBe('idle');
  });

  test('없는 자원으로는 명령이 안 들어간다', () => {
    const world = newWorld();
    expect(commandGather(world, [commander(world).id], 99999)).toBe(false);
  });

  test('둘레가 막힌 자원에는 다가가지 못하고 멈춘다', () => {
    const world = newWorld();
    const debris = node(world, 18, 31);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (dx !== 0 || dy !== 0) world.occupied.add((31 + dy) * 64 + 18 + dx);
    commandGather(world, [commander(world).id], debris.id);
    run(world, 0.1);
    expect(commander(world).order.type).toBe('idle');
  });
});
