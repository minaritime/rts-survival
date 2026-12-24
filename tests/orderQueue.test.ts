import { describe, expect, it } from 'vitest';
import { ORDER_QUEUE_MAX } from '../src/data/units.ts';
import { commandGather, commandMove, commandStop, nearestWalkable } from '../src/sim/commands.ts';
import type { Point } from '../src/sim/grid.ts';
import type { World } from '../src/sim/world.ts';
import { commander, newWorld, runUntil } from './helpers.ts';

/** 시작 자리에서 (dx, dy) 떨어진 걸을 수 있는 칸 */
function near(world: World, dx: number, dy: number): Point {
  const s = world.map.features.start;
  const p = nearestWalkable(world, { x: s.x + dx, y: s.y + dy });
  if (!p) throw new Error('걸을 칸 없음');
  return p;
}

function at(world: World, p: Point): boolean {
  const u = commander(world);
  return Math.round(u.x) === p.x && Math.round(u.y) === p.y;
}

describe('Shift 예약 (12/24 사용자 요청: 어떤 명령이든, 10개까지)', () => {
  it('이동을 예약하면 앞 목적지에 닿은 뒤 다음 목적지로 간다', () => {
    const w = newWorld();
    const me = commander(w);
    const a = near(w, 4, 0);
    const b = near(w, 4, -4);
    commandMove(w, [me.id], a);
    commandMove(w, [me.id], b, true);
    expect(me.orderQueue).toHaveLength(1);
    runUntil(w, () => at(w, a), 20);
    runUntil(w, () => at(w, b), 20);
    expect(me.orderQueue).toHaveLength(0);
  });

  it(`예약은 ${ORDER_QUEUE_MAX}개까지만 받는다`, () => {
    const w = newWorld();
    const me = commander(w);
    commandMove(w, [me.id], near(w, 6, 0));
    for (let i = 0; i < ORDER_QUEUE_MAX + 3; i++) commandMove(w, [me.id], near(w, i % 4, -3), true);
    expect(me.orderQueue).toHaveLength(ORDER_QUEUE_MAX);
  });

  it('Shift 없는 명령과 정지는 예약을 비운다', () => {
    const w = newWorld();
    const me = commander(w);
    commandMove(w, [me.id], near(w, 6, 0));
    commandMove(w, [me.id], near(w, 6, -4), true);
    commandMove(w, [me.id], near(w, 0, -4));
    expect(me.orderQueue).toHaveLength(0);
    commandMove(w, [me.id], near(w, 6, -4), true);
    commandStop(w, [me.id]);
    expect(me.orderQueue).toHaveLength(0);
    expect(me.order.type).toBe('idle');
  });

  it('이동 뒤에 채집을 예약하면 그곳에 들렀다 캐러 간다', () => {
    const w = newWorld();
    const me = commander(w);
    const mineral = w.nodes.find((n) => n.kind === 'mineral')!;
    const a = near(w, 3, 0);
    commandMove(w, [me.id], a);
    commandGather(w, [me.id], mineral.id, true);
    runUntil(w, () => at(w, a), 20);
    runUntil(w, () => me.order.type === 'gather', 1);
  });

  it('캐는 중(끝이 없는 일)에 Shift 로 내린 명령은 기다리지 않고 바로 한다', () => {
    const w = newWorld();
    const me = commander(w);
    commandGather(w, [me.id], w.nodes.find((n) => n.kind === 'mineral')!.id);
    commandMove(w, [me.id], near(w, 3, 0), true);
    expect(me.order.type).toBe('move');
    expect(me.orderQueue).toHaveLength(0);
  });
});
