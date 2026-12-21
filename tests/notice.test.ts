import { describe, expect, test } from 'vitest';
import { commandBuild, commandMove, nearestWalkable } from '../src/sim/commands.ts';
import { createBuilding } from '../src/sim/entities.ts';
import { addBuilding, isWalkable } from '../src/sim/world.ts';
import { commander, newWorld, run, runUntil } from './helpers.ts';

describe('완료 알림 (12/21 사용자 요청)', () => {
  test('내 건물 완성·유닛 생산·연구 완료를 알리고, 적 것은 알리지 않는다', () => {
    const world = newWorld();
    world.stock.mineral = 1000;
    const cc = commandBuild(world, [world.commanderId], 'commandCenter', { x: 10, y: 20 })!;
    runUntil(world, () => cc.complete, 30);
    expect(world.notices.at(-1)).toMatchObject({ kind: 'building', what: 'commandCenter', x: 11, y: 21 });
    cc.trainQueue.push('worker');
    const theirs = createBuilding(world.nextId++, 'commandCenter', { x: 30, y: 20 }, false, 'enemy');
    theirs.complete = true;
    theirs.trainQueue.push('worker');
    addBuilding(world, theirs);
    const lab = createBuilding(world.nextId++, 'infantryLab', { x: 16, y: 26 });
    lab.complete = true;
    lab.research = { kind: 'infantryArmor', level: 1, seconds: 58 };
    addBuilding(world, lab);
    run(world, 3);
    expect(world.notices.at(-1)).toMatchObject({ kind: 'research', what: 'infantryArmor' });
    run(world, 10);
    expect(world.notices.at(-1)).toMatchObject({ kind: 'unit', what: 'worker' });
    expect(world.noticeCount).toBe(3);
    run(world, 6);
    expect(world.notices).toHaveLength(0); // 화면이 읽어 간 뒤에는 치운다
  });
});

test('미니맵 명령: 절벽 한가운데나 지도 밖을 찍어도 가까운 걸을 수 있는 칸으로', () => {
  const world = newWorld();
  for (const at of [{ x: 0, y: 0 }, { x: -3, y: 100 }]) {
    const tile = nearestWalkable(world, at)!;
    expect(isWalkable(world, tile.x, tile.y)).toBe(true);
    expect(commandMove(world, [commander(world).id], tile)).toBe(true);
  }
});
