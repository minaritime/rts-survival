import { describe, expect, it } from 'vitest';
import { MAP3_ENEMY, MAP3_ROWS } from '../src/maps/map3.ts';
import { commandAttack, commandAttackMove } from '../src/sim/commands.ts';
import { createTrainedUnit, type Unit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { pathToward } from '../src/sim/navigation.ts';
import { buildingAt, createWorld, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 관문벽·입구 포탑 (2026-12-03 사용자 요청: 초반 러시 막기) + 맞으면 늘 반응 */

function newWorld(): World {
  return createWorld(parseMap(MAP3_ROWS), 1, MAP3_ENEMY);
}

function gates(w: World) {
  return w.buildings.filter((b) => b.owner === 'enemy' && b.kind === 'barricade');
}

function add(w: World, kind: 'rifleman' | 'worker', x: number, y: number, owner: 'player' | 'enemy'): Unit {
  const u = createTrainedUnit(w.nextId++, kind, { x, y }, owner);
  w.units.push(u);
  return u;
}

/** 적 머리를 끈다 (유닛 움직임만 보려고) */
function quietEnemy(w: World): void {
  w.enemy!.nextThinkAt = Infinity;
}

describe('관문벽', () => {
  it('벽이 서 있으면 내 시작 자리에서 적 사령부로 가는 길이 없다. 한 곳이라도 부서지면 생긴다', () => {
    const w = newWorld();
    const start = w.map.features.start;
    const cc = { x: 56, y: 7 };
    expect(pathToward(w, start, cc, 'player')).toBeNull();
    // 서쪽 문 가운데 두 칸 바로 안쪽은 포탑이라 끝 칸(41,14)을 부순다
    gates(w).find((b) => b.x === 41 && b.y === 14)!.hp = 0;
    run(w, 0.1);
    expect(pathToward(w, start, cc, 'player')).not.toBeNull();
  });

  it('두 입구 모두: 벽 밖에서 벽을 치는 소총병은 입구 포탑에 맞는다', () => {
    for (const [at, gate] of [
      [{ x: 37, y: 15 }, { x: 41, y: 15 }],
      [{ x: 56, y: 27 }, { x: 56, y: 23 }],
    ] as const) {
      const w = newWorld();
      quietEnemy(w);
      const c = createTrainedUnit(w.nextId++, 'rifleman', at);
      c.hp = 1000; // 맞는 동안 살아 있게
      w.units.push(c);
      commandAttack(w, [c.id], buildingAt(w, gate.x, gate.y)!.id);
      run(w, 10);
      expect(c.hp).toBeLessThanOrEqual(1000 - 80);
    }
  });

  it('적이 나갈 때는 길을 막은 자기 벽을 부수고 나온다', () => {
    const w = newWorld();
    quietEnemy(w);
    const squad = [add(w, 'rifleman', 45, 15, 'enemy'), add(w, 'rifleman', 45, 16, 'enemy'), add(w, 'rifleman', 45, 17, 'enemy')];
    commandAttackMove(w, squad.map((u) => u.id), { x: 30, y: 15 });
    run(w, 30);
    expect(gates(w).length).toBeLessThan(6);
    expect(squad.some((u) => u.x < 40)).toBe(true);
  });

  it('일꾼은 벽을 못 부순다. 밖에 지을 자리가 있으면 병사가 먼저 나가 길을 열고 일꾼이 짓는다', () => {
    const w = newWorld();
    const e = w.enemy!;
    e.buildIndex = MAP3_ENEMY.buildOrder.findIndex((s) => s.kind === 'supplyDepot' && s.at.x === 35 && s.at.y === 14);
    e.stock.mineral = 1000;
    e.nextExpandAt = Infinity;
    w.tick = 180 * 20;
    run(w, 6);
    // 병사가 없으면 일꾼은 벽 앞에서 못 나간다
    expect(gates(w)).toHaveLength(6);
    for (let i = 0; i < 3; i++) add(w, 'rifleman', 47, 15 + i, 'enemy');
    run(w, 60);
    expect(gates(w).length).toBeLessThan(6);
    expect(w.buildings.some((b) => b.owner === 'enemy' && b.kind === 'supplyDepot' && b.x === 35 && b.y === 14)).toBe(true);
  });

  it('섬멸 승리에는 관문벽을 세지 않는다', () => {
    const w = newWorld();
    quietEnemy(w);
    for (const b of w.buildings) if (b.owner === 'enemy' && b.kind !== 'barricade') b.hp = 0;
    run(w, 0.1);
    expect(gates(w)).toHaveLength(6);
    expect(w.outcome).toBe('victory');
  });
});

describe('맞으면 늘 반응 (12/03)', () => {
  it('벽 밖에서 벽을 치면 집 병력이 벽 안쪽으로 온다 (공격대가 나가 있어도)', () => {
    const w = newWorld();
    const shooter = add(w, 'rifleman', 36, 15, 'player');
    const guard = add(w, 'rifleman', 50, 10, 'enemy');
    const away = add(w, 'rifleman', 10, 30, 'enemy');
    w.enemy!.attackers = [away.id];
    w.enemy!.attackSize = 1;
    commandAttack(w, [shooter.id], buildingAt(w, 41, 15)!.id);
    run(w, 1.5);
    expect(w.enemy!.lastHit).not.toBeNull();
    let closest = Infinity;
    for (let s = 0; s < 12; s++) {
      run(w, 0.5);
      closest = Math.min(closest, Math.hypot(guard.x - 42, guard.y - 15));
    }
    expect(closest).toBeLessThan(5);
  });

  it('벽 밖에 서 있기만 하면 나오지 않는다 (벽도 그대로)', () => {
    const w = newWorld();
    add(w, 'rifleman', 33, 15, 'player');
    const guard = add(w, 'rifleman', 46, 16, 'enemy');
    run(w, 5);
    expect(guard.order.type).not.toBe('attackMove');
    expect(gates(w)).toHaveLength(6);
  });

  it('집 병력이 없으면 곁 일꾼이 때린 유닛에 맞서고, 멀어지면 일하러 돌아간다', () => {
    const w = newWorld();
    const raider = add(w, 'rifleman', 59, 8, 'player');
    raider.hp = 1e6; // 포탑·일꾼에게 죽지 않게
    commandAttack(w, [raider.id], w.buildings.find((b) => b.owner === 'enemy' && b.kind === 'commandCenter')!.id);
    run(w, 2.5);
    const workers = w.units.filter((u) => u.owner === 'enemy' && u.kind === 'worker');
    expect(workers.some((u) => u.order.type === 'attack')).toBe(true);
    raider.x = 30;
    raider.y = 30;
    raider.path = [];
    run(w, 2.5);
    expect(workers.every((u) => u.order.type !== 'attack')).toBe(true);
  });
});
