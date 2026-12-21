import { describe, expect, it } from 'vitest';
import { TICKS_PER_SECOND } from '../src/data/constants.ts';
import { commandHold, commandMove } from '../src/sim/commands.ts';
import { createCreature, createTrainedUnit, type Unit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { PERSONAL_SPACE } from '../src/sim/systems/spacing.ts';
import { createWorld, isWalkable, stepWorld, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 넓은 방 둘을 길이 8, 폭 gap 인 골목으로 이은 지도 (36 x 17) */
function alleyWorld(gap: number): World {
  const rows: string[] = [];
  for (let y = 0; y < 17; y++) {
    let row = '';
    for (let x = 0; x < 36; x++) {
      const edge = x === 0 || y === 0 || x === 35 || y === 16;
      const wall = x >= 14 && x <= 21 && !(y >= 8 && y < 8 + gap);
      row += edge || wall ? '#' : x === 33 && y === 1 ? 'S' : '.';
    }
    rows.push(row);
  }
  return createWorld(parseMap(rows));
}

function squad(w: World, n: number, x0: number): Unit[] {
  return Array.from({ length: n }, (_, i) => {
    const u = createTrainedUnit(w.nextId++, 'rifleman', { x: x0 + (i % 5), y: 5 + Math.floor(i / 5) });
    w.units.push(u);
    return u;
  });
}

function closestPair(units: readonly Unit[]): number {
  let best = Infinity;
  for (let i = 0; i < units.length; i++)
    for (let j = i + 1; j < units.length; j++) best = Math.min(best, Math.hypot(units[i]!.x - units[j]!.x, units[i]!.y - units[j]!.y));
  return best;
}

/** 모두 x > line 을 넘을 때까지 걸린 초 (limit 초를 넘으면 limit) */
function crossTime(w: World, units: readonly Unit[], done: (u: Unit) => boolean, limit: number): number {
  for (let t = 0; t < limit * TICKS_PER_SECOND; t++) {
    if (units.every(done)) return t / TICKS_PER_SECOND;
    stepWorld(w);
  }
  return limit;
}

describe('좁은 골목 (12/21 사용자 제보: 많은 유닛이 한꺼번에 지나가면 서로 끼어 멈춤)', () => {
  it.each([1, 2, 3])('폭 %i 골목을 25기가 다 지나간다', (gap) => {
    const w = alleyWorld(gap);
    const units = squad(w, 25, 3);
    commandMove(w, units.map((u) => u.id), { x: 28, y: 8 });
    const t = crossTime(w, units, (u) => u.x > 21.5, 60);
    // 한 줄로 서서 지나가면 몸 간격 0.7칸 x 25 기 / 초당 2.8칸 = 약 6초 + 걷는 시간 약 7초
    expect(t).toBeLessThan(gap === 1 ? 24 : 18);
    run(w, 6);
    expect(units.every((u) => u.order.type === 'idle')).toBe(true);
    expect(closestPair(units)).toBeGreaterThan(PERSONAL_SPACE - 0.1);
    expect(units.every((u) => isWalkable(w, Math.round(u.x), Math.round(u.y)))).toBe(true);
  });

  it('골목에서 마주 오는 두 무리도 서로 지나간다', () => {
    const w = alleyWorld(2);
    const left = squad(w, 10, 3);
    const right = squad(w, 10, 26);
    commandMove(w, left.map((u) => u.id), { x: 28, y: 8 });
    commandMove(w, right.map((u) => u.id), { x: 7, y: 8 });
    const t = crossTime(w, [...left, ...right], (u) => (left.includes(u) ? u.x > 21.5 : u.x < 13.5), 40);
    expect(t).toBeLessThan(25);
  });

  it('골목 한가운데 쉬는 아군이 있어도 뚫린다', () => {
    const w = alleyWorld(1);
    const idle = createTrainedUnit(w.nextId++, 'rifleman', { x: 17, y: 8 });
    w.units.push(idle);
    const units = squad(w, 12, 3);
    commandMove(w, units.map((u) => u.id), { x: 28, y: 8 });
    expect(crossTime(w, units, (u) => u.x > 21.5, 40)).toBeLessThan(22);
  });
});

describe('이동 중 위치 지키기 (12/21 사용자 제보: 걷다가 H 를 누르면 겹침)', () => {
  it.each([0.5, 1, 2, 3.5])('%s 초 걷다가 H 를 눌러도 겹친 채로 서지 않는다', (seconds) => {
    const w = alleyWorld(3);
    const units = squad(w, 20, 3);
    commandMove(w, units.map((u) => u.id), { x: 28, y: 9 });
    run(w, seconds);
    commandHold(w, units.map((u) => u.id));
    run(w, 1.5);
    expect(closestPair(units)).toBeGreaterThan(PERSONAL_SPACE - 0.05);
    // 자리를 잡은 뒤에는 움직이지 않는다
    const before = units.map((u) => ({ x: u.x, y: u.y }));
    run(w, 1);
    units.forEach((u, i) => expect(Math.hypot(u.x - before[i]!.x, u.y - before[i]!.y)).toBeLessThan(0.05));
    expect(units.every((u) => isWalkable(w, Math.round(u.x), Math.round(u.y)))).toBe(true);
  });
});

describe('괴물 떼도 좁은 길에서 끼지 않는다', () => {
  it('폭 2 골목을 괴물 40마리가 지나 지휘관에게 온다', () => {
    const w = alleyWorld(2);
    const c = w.units[0]!;
    c.hp = 1e9;
    c.cooldown = 1e9;
    for (let i = 0; i < 40; i++) w.creatures.push(createCreature(w.nextId++, 'swarm', { x: 3 + (i % 8), y: 5 + Math.floor(i / 8) }));
    let t = 0;
    for (; t < 40 * TICKS_PER_SECOND && !w.creatures.every((m) => m.x > 21.5); t++) stepWorld(w);
    expect(t / TICKS_PER_SECOND).toBeLessThan(25);
  });
});

describe('목적지가 막혔을 때', () => {
  it('걷는 중 모서리 뒤로 밀렸는데 목적지에 건물이 들어섰으면 막힌 칸으로 계속 가려 하지 않는다', () => {
    const w = alleyWorld(1);
    const [u] = squad(w, 1, 4);
    commandMove(w, [u!.id], { x: 26, y: 8 });
    run(w, 0.5);
    // 골목 어귀 옆으로 밀려 다음 칸이 벽 모서리에 가려짐 + 목적지는 건물 자리가 됨
    u!.x = 13;
    u!.y = 11;
    u!.path = [{ x: 16, y: 8 }, { x: 26, y: 8 }];
    w.occupied.add(8 * 36 + 26);
    run(w, 0.05);
    expect(u!.path.some((p) => p.x === 26 && p.y === 8)).toBe(false);
    run(w, 15);
    expect(isWalkable(w, Math.round(u!.x), Math.round(u!.y))).toBe(true);
    expect(u!.path).toHaveLength(0);
  });
});
