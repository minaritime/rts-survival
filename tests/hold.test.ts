import { describe, expect, it } from 'vitest';
import { HEAL } from '../src/data/units.ts';
import { MAP3_ROWS } from '../src/maps/map3.ts';
import { commandHold, commandMove } from '../src/sim/commands.ts';
import { createTrainedUnit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { createWorld, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

function world(): World {
  return createWorld(parseMap(MAP3_ROWS));
}

/** 쏘지도 다가오지도 않는 적 소총병 (맞는 쪽만 보려고) */
function dummyFoe(w: World, x: number, y: number) {
  const foe = createTrainedUnit(w.nextId++, 'rifleman', { x, y }, 'enemy');
  foe.cooldown = 1e9;
  foe.order = { type: 'hold' };
  w.units.push(foe);
  return foe;
}

describe('위치 지키기 (11/29 사용자 요청)', () => {
  it('사거리 안 적은 쏜다', () => {
    const w = world();
    const me = createTrainedUnit(w.nextId++, 'rifleman', { x: 12, y: 30 });
    w.units.push(me);
    const foe = dummyFoe(w, 16, 30);
    commandHold(w, [me.id]);
    run(w, 3);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    expect(me.order.type).toBe('hold');
  });

  it('알아챌 거리지만 사거리 밖인 적은 쫓아가지 않는다 (가만히 있으면 쫓아감)', () => {
    const setup = (hold: boolean) => {
      const w = world();
      const me = createTrainedUnit(w.nextId++, 'rifleman', { x: 12, y: 30 });
      w.units.push(me);
      const foe = dummyFoe(w, 18.5, 30);
      if (hold) commandHold(w, [me.id]);
      run(w, 4);
      return { me, foe };
    };
    const held = setup(true);
    expect(held.me.x).toBe(12);
    expect(held.foe.hp).toBe(held.foe.maxHp);
    const idle = setup(false);
    expect(idle.foe.hp).toBeLessThan(idle.foe.maxHp);
  });

  it('지나가는 아군에게 밀리지 않는다', () => {
    const w = world();
    const holder = createTrainedUnit(w.nextId++, 'rifleman', { x: 14, y: 30 });
    const walker = createTrainedUnit(w.nextId++, 'rifleman', { x: 11, y: 30 });
    w.units.push(holder, walker);
    commandHold(w, [holder.id]);
    commandMove(w, [walker.id], { x: 17, y: 30 });
    run(w, 4);
    expect(holder.x).toBe(14);
    expect(holder.y).toBe(30);
  });

  it('치료병은 사거리 안 아군만 고치고 멀리 있는 아군에게 가지 않는다', () => {
    const w = world();
    const medic = createTrainedUnit(w.nextId++, 'medic', { x: 12, y: 30 });
    const near = createTrainedUnit(w.nextId++, 'rifleman', { x: 12 + HEAL.range - 1, y: 30 });
    const far = createTrainedUnit(w.nextId++, 'rifleman', { x: 12, y: 30 - HEAL.range - 2 });
    near.hp = 20;
    far.hp = 20;
    w.units.push(medic, near, far);
    commandHold(w, [medic.id]);
    run(w, 3);
    expect(near.hp).toBeGreaterThan(20);
    expect(far.hp).toBe(20);
    expect(medic.x).toBe(12);
    expect(medic.y).toBe(30);
  });

  it('적 유닛에는 내릴 수 없다', () => {
    const w = world();
    const foe = dummyFoe(w, 12, 30);
    foe.order = { type: 'idle' };
    expect(commandHold(w, [foe.id])).toBe(false);
    expect(foe.order.type).toBe('idle');
  });
});
