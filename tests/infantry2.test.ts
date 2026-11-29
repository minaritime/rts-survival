import { describe, expect, it } from 'vitest';
import type { BuildingKind } from '../src/data/buildings.ts';
import { ARMOR_BONUS, UNIT_ATTACK } from '../src/data/combat.ts';
import { HEAL } from '../src/data/units.ts';
import { MAP3_ENEMY, MAP3_ROWS } from '../src/maps/map3.ts';
import { commandAttack, commandTrain } from '../src/sim/commands.ts';
import { createBuilding, createCreature, createTrainedUnit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { addBuilding, createWorld, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

function world(): World {
  return createWorld(parseMap(MAP3_ROWS));
}

function placeDone(w: World, kind: BuildingKind, x: number, y: number, owner: 'player' | 'enemy' = 'player') {
  const b = createBuilding(w.nextId++, kind, { x, y }, false, owner);
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(w, b);
  return b;
}

describe('치료병·화염병 (기획.md 5-1, 11/29)', () => {
  it('병영에서 미네랄·가스를 내고 뽑는다 (보병 연구소 필요)', () => {
    const w = world();
    const rax = placeDone(w, 'barracks', 10, 30);
    w.stock.mineral = 500;
    w.stock.gas = 100;
    expect(commandTrain(w, rax.id, 'medic')).toBe(false);
    placeDone(w, 'infantryLab', 6, 26);
    expect(commandTrain(w, rax.id, 'medic')).toBe(true);
    expect(commandTrain(w, rax.id, 'flamer')).toBe(true);
    expect(w.stock).toMatchObject({ mineral: 500 - 50 - 75, gas: 50 });
  });

  it('가만히 있는 치료병은 곁의 다친 아군을 초당 4 고치고, 다 차면 멈춘다', () => {
    const w = world();
    const medic = createTrainedUnit(w.nextId++, 'medic', { x: 12, y: 30 });
    const hurt = createTrainedUnit(w.nextId++, 'rifleman', { x: 14, y: 30 });
    hurt.hp = 25;
    w.units.push(medic, hurt);
    run(w, 2);
    expect(hurt.hp).toBeGreaterThan(25 + HEAL.perSecond * 1.5);
    run(w, 10);
    expect(hurt.hp).toBe(hurt.maxHp);
  });

  it('치료병은 적·괴물을 공격하지 않는다 (공격 명령이면 그쪽으로 걸어감)', () => {
    const w = world();
    const medic = createTrainedUnit(w.nextId++, 'medic', { x: 12, y: 30 });
    const foe = createTrainedUnit(w.nextId++, 'rifleman', { x: 13, y: 30 }, 'enemy');
    w.units.push(medic, foe);
    commandAttack(w, [medic.id], foe.id);
    expect(medic.order.type).toBe('attackMove');
    foe.cooldown = 1e9; // 적은 쏘지 않게
    run(w, 3);
    expect(foe.hp).toBe(foe.maxHp);
  });

  it('화염병은 대경장 범위 공격: 곁의 떼거리도 태우고 아군은 안 태운다', () => {
    const w = world();
    const flamer = createTrainedUnit(w.nextId++, 'flamer', { x: 12, y: 30 });
    const ally = createTrainedUnit(w.nextId++, 'rifleman', { x: 14, y: 31 });
    ally.cooldown = 1e9; // 아군 소총병은 쏘지 않게 (화염 피해만 보려고)
    w.units.push(flamer, ally);
    const a = createCreature(w.nextId++, 'swarm', { x: 14, y: 30 });
    const b = createCreature(w.nextId++, 'swarm', { x: 14.5, y: 30.5 });
    w.creatures.push(a, b);
    for (const c of [a, b]) c.cooldown = 1e9; // 떼거리가 아군을 물지 않게
    const full = a.hp;
    commandAttack(w, [flamer.id], a.id);
    run(w, 0.2);
    const dmg = UNIT_ATTACK.flamer.damage * ARMOR_BONUS;
    expect(full - a.hp).toBeCloseTo(dmg);
    expect(full - b.hp).toBeCloseTo(dmg);
    expect(ally.hp).toBe(ally.maxHp);
  });

  it('적도 가스가 있으면 치료병·화염병을 섞어 뽑는다', () => {
    const w = createWorld(parseMap(MAP3_ROWS), 3, MAP3_ENEMY);
    const e = w.enemy!;
    e.buildIndex = MAP3_ENEMY.buildOrder.length;
    e.nextExpandAt = Infinity;
    e.nextAttackAt = Infinity;
    e.waveSize = 30;
    e.stock.mineral = 10000;
    e.stock.gas = 2000;
    placeDone(w, 'barracks', 50, 10, 'enemy');
    placeDone(w, 'barracks', 46, 6, 'enemy');
    placeDone(w, 'infantryLab', 48, 2, 'enemy');
    run(w, 300);
    const kinds = new Set(w.units.filter((u) => u.owner === 'enemy').map((u) => u.kind));
    expect(kinds.has('medic')).toBe(true);
    expect(kinds.has('flamer')).toBe(true);
  });
});

describe('집결 지점 (11/29 사용자 제보)', () => {
  it('뽑지 않는 건물(보급고)은 우클릭해도 집결 지점이 안 생기고, 병영은 생긴다', async () => {
    const { commandSmart } = await import('../src/sim/commands.ts');
    const w = world();
    const depot = placeDone(w, 'supplyDepot', 10, 30);
    const rax = placeDone(w, 'barracks', 14, 30);
    commandSmart(w, [depot.id, rax.id], { x: 18, y: 27 });
    expect(depot.rally).toBeNull();
    expect(rax.rally).toEqual({ kind: 'point', x: 18, y: 27 });
  });
});

describe('포탑이 적 건물도 쏜다 (11/29 사용자 요청)', () => {
  it('움직이는 적이 없으면 사거리 안 적 건물을 쏘고, 적 유닛이 오면 유닛을 먼저 쏜다', () => {
    const w = world();
    placeDone(w, 'turret', 10, 30);
    const depot = placeDone(w, 'supplyDepot', 16, 30, 'enemy');
    run(w, 1.1);
    expect(depot.hp).toBeLessThan(depot.maxHp);
    const hp = depot.hp;
    const foe = createTrainedUnit(w.nextId++, 'rifleman', { x: 13, y: 33 }, 'enemy');
    foe.cooldown = 1e9;
    w.units.push(foe);
    run(w, 1.1);
    expect(foe.hp).toBeLessThan(foe.maxHp);
    expect(depot.hp).toBe(hp);
  });
});
