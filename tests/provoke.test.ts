import { describe, expect, it } from 'vitest';
import type { BuildingKind } from '../src/data/buildings.ts';
import type { MonsterKind } from '../src/data/monsters.ts';
import { commandAttackMove } from '../src/sim/commands.ts';
import { createBuilding, createCreature, createTrainedUnit, type Building, type Creature } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { addBuilding, createWorld, type World } from '../src/sim/world.ts';
import { run, runUntil } from './helpers.ts';

/** 30 x 20 빈 벌판. 지휘관은 왼쪽 아래 구석 */
function field(): World {
  const rows = Array.from({ length: 20 }, (_, y) =>
    Array.from({ length: 30 }, (_, x) => (x === 0 || y === 0 || x === 29 || y === 19 ? '#' : x === 1 && y === 18 ? 'S' : '.')).join(''),
  );
  return createWorld(parseMap(rows));
}

function put(w: World, kind: BuildingKind, x: number, y: number): Building {
  const b = createBuilding(w.nextId++, kind, { x, y });
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(w, b);
  return b;
}

function monster(w: World, kind: MonsterKind, x: number, y: number): Creature {
  const c = createCreature(w.nextId++, kind, { x, y });
  c.hp = 1e6;
  w.creatures.push(c);
  return c;
}

describe('맞은 적은 때린 것에게 간다 (12/21 사용자 요청)', () => {
  it('틈이 있는 벽: 벽을 때리지 않고 돌아가 포탑을 친다', () => {
    const w = field();
    const walls = Array.from({ length: 12 }, (_, i) => put(w, 'barricade', 8 + i, 9)); // x 8~19, 양쪽이 트임
    const turret = put(w, 'turret', 13, 12);
    monster(w, 'charger', 13, 3);
    runUntil(w, () => turret.hp < turret.maxHp, 20);
    expect(walls.every((b) => b.hp === b.maxHp)).toBe(true);
  });

  it('꽉 막힌 벽: 포탑으로 가는 길의 벽만 부수고 들어가 포탑을 친다', () => {
    const w = field();
    const walls = Array.from({ length: 28 }, (_, i) => put(w, 'barricade', 1 + i, 9));
    const turret = put(w, 'turret', 13, 12);
    monster(w, 'charger', 13, 3);
    runUntil(w, () => turret.hp < turret.maxHp, 40);
    expect(walls.filter((b) => b.hp < b.maxHp).length).toBeLessThanOrEqual(2);
  });

  it('보급고를 때리다 포탑에 맞으면 포탑으로 돌아선다. 곁의 무리도 함께', () => {
    const w = field();
    const depot = put(w, 'supplyDepot', 14, 5);
    const a = monster(w, 'swarm', 13, 4);
    const b = monster(w, 'swarm', 11, 3);
    run(w, 1.5);
    expect(a.targetId).toBe(depot.id);
    const turret = put(w, 'turret', 14, 9);
    run(w, 2);
    expect([a.targetId, b.targetId]).toEqual([turret.id, turret.id]);
  });

  it('유닛과 싸우는 중이면 멀리서 포탑이 쏴도 싸우던 유닛을 계속 친다', () => {
    const w = field();
    const soldier = createTrainedUnit(w.nextId++, 'assault', { x: 14, y: 5 });
    soldier.hp = 1e6;
    w.units.push(soldier);
    const m = monster(w, 'swarm', 14, 4);
    run(w, 1);
    put(w, 'turret', 14, 9);
    run(w, 3);
    expect(m.targetId).toBe(soldier.id);
  });

  it('거울 적 병사도 보급고를 치다가 포탑에 맞으면 포탑으로 간다', () => {
    const w = field();
    const depot = put(w, 'supplyDepot', 14, 4);
    const foe = createTrainedUnit(w.nextId++, 'assault', { x: 13, y: 3 }, 'enemy');
    foe.hp = 1e6;
    w.units.push(foe);
    commandAttackMove(w, [foe.id], { x: 20, y: 3 });
    run(w, 1);
    expect(foe.engageId).toBe(depot.id);
    const turret = put(w, 'turret', 13, 9); // 돌격병이 알아챌 수 있는 거리(3칸) 밖
    runUntil(w, () => turret.hp < turret.maxHp, 10);
  });
});
