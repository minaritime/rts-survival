import { describe, expect, it } from 'vitest';
import type { BuildingKind } from '../src/data/buildings.ts';
import type { TrainableKind } from '../src/data/units.ts';
import { commandBuild, commandMove } from '../src/sim/commands.ts';
import { createBuilding, createCreature, createTrainedUnit, type Building, type Unit } from '../src/sim/entities.ts';
import { commandFollow, commandKeep, commandRecall, isControllable } from '../src/sim/systems/autoControl.ts';
import { addBuilding, type World } from '../src/sim/world.ts';
import { commandsFor } from '../src/view/ui/commandButtons.ts';
import { commander, newWorld, run, runUntil } from './helpers.ts';

/** 1맵: 시작 (14,24), 미네랄 x7 y18~25. 사령부는 (12,19), 병영은 (20,25) */
function world(): World {
  const w = newWorld();
  w.autoControl = true;
  w.stock.mineral = 2000;
  return w;
}

function done(w: World, kind: BuildingKind, x: number, y: number): Building {
  const b = createBuilding(w.nextId++, kind, { x, y });
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(w, b);
  return b;
}

function unit(w: World, kind: TrainableKind, x: number, y: number, home: Building | null = null): Unit {
  const u = createTrainedUnit(w.nextId++, kind, { x, y });
  u.homeId = home?.id ?? null;
  w.units.push(u);
  return u;
}

describe('지휘관만 조작하는 판 (12/23)', () => {
  it('직접 명령은 지휘관만 받는다', () => {
    const w = world();
    const worker = unit(w, 'worker', 16, 24);
    expect(isControllable(w, commander(w))).toBe(true);
    expect(isControllable(w, worker)).toBe(false);
    w.autoControl = false;
    expect(isControllable(w, worker)).toBe(true);
  });

  it('일꾼은 알아서 미네랄을 캐고, 사령부는 곁의 미네랄 수 + 5 만큼 뽑는다', () => {
    const w = world();
    w.stock.mineral = 2000;
    const cc = done(w, 'commandCenter', 12, 19);
    const worker = unit(w, 'worker', 16, 24, cc);
    run(w, 1);
    expect(worker.order.type).toBe('gather');
    const minerals = w.nodes.filter((n) => n.kind === 'mineral' && n.x === 7 && n.y >= 18 && n.y <= 25).length;
    expect(cc.keep.worker).toBe(minerals + 5);
    expect(commandKeep(w, cc.id, 'worker', -1)).toBe(false);
  });

  it('다친 건물 하나에 한 명씩, 사령부 하나면 둘까지 괴물이 곁에 있어도 고친다', () => {
    const w = world();
    w.stock.mineral = 2000;
    const cc = done(w, 'commandCenter', 12, 19);
    const workers = [0, 1, 2, 3].map((i) => unit(w, 'worker', 16 + i, 24, cc));
    const hurt = [done(w, 'supplyDepot', 24, 17), done(w, 'supplyDepot', 27, 17), done(w, 'supplyDepot', 24, 20)];
    for (const b of hurt) b.hp = b.maxHp / 2;
    w.creatures.push(createCreature(w.nextId++, 'swarm', { x: 26, y: 23 }));
    run(w, 0.5);
    const repairing = workers.filter((u) => u.order.type === 'repair');
    expect(repairing).toHaveLength(2);
    expect(new Set(repairing.map((u) => (u.order.type === 'repair' ? u.order.buildingId : 0))).size).toBe(2);
  });

  it('고치다 괴물에게 죽으면 괴물이 다 죽을 때까지 그 건물에 새로 보내지 않는다', () => {
    const w = world();
    w.stock.mineral = 2000;
    const cc = done(w, 'commandCenter', 12, 19);
    const workers = [0, 1, 2].map((i) => unit(w, 'worker', 16 + i, 24, cc));
    const depot = done(w, 'supplyDepot', 24, 17);
    depot.hp = depot.maxHp / 2;
    const monster = createCreature(w.nextId++, 'swarm', { x: 40, y: 40 });
    w.creatures.push(monster);
    run(w, 0.5);
    const fixer = workers.find((u) => u.order.type === 'repair')!;
    fixer.hp = 0;
    run(w, 1);
    expect(w.units.some((u) => u.kind === 'worker' && u.order.type === 'repair')).toBe(false);
    monster.hp = 0;
    run(w, 1);
    expect(w.units.some((u) => u.kind === 'worker' && u.order.type === 'repair' && u.order.buildingId === depot.id)).toBe(true);
  });

  it('지휘관이 놓고 떠난 자리는 일꾼이 와서 짓는다', () => {
    const w = world();
    const cc = done(w, 'commandCenter', 12, 19);
    cc.keep = { worker: 0 };
    const worker = unit(w, 'worker', 16, 24, cc);
    const site = commandBuild(w, [w.commanderId], 'supplyDepot', { x: 24, y: 17 })!;
    commandMove(w, [w.commanderId], { x: 30, y: 27 });
    run(w, 1);
    expect(worker.order).toEqual({ type: 'build', buildingId: site.id });
    expect(runUntil(w, () => site.complete, 60)).toBeLessThan(60);
  });

  it('유지 수만큼 병사를 뽑고, 줄이면 아직 안 나온 예약을 돌려받는다', () => {
    const w = world();
    done(w, 'commandCenter', 12, 19).keep = { worker: 0 };
    const barracks = done(w, 'barracks', 20, 25);
    expect(commandKeep(w, barracks.id, 'rifleman', 1)).toBe(true);
    commandKeep(w, barracks.id, 'rifleman', 1);
    runUntil(w, () => w.units.filter((u) => u.kind === 'rifleman').length >= 2, 60);
    expect(w.units.filter((u) => u.kind === 'rifleman' && u.homeId === barracks.id)).toHaveLength(2);
    commandKeep(w, barracks.id, 'rifleman', 1);
    run(w, 1);
    const before = w.stock.mineral;
    commandKeep(w, barracks.id, 'rifleman', -1);
    expect(barracks.trainQueue).toHaveLength(0);
    expect(w.stock.mineral).toBe(before + 50);
  });

  it('병사는 깃발을 지키다 둘레에 온 괴물만 치고, 멀리 있는 괴물은 쫓지 않는다', () => {
    const w = world();
    const barracks = done(w, 'barracks', 20, 25);
    barracks.rally = { kind: 'point', x: 26, y: 22 };
    const rifle = unit(w, 'rifleman', 22, 29, barracks);
    run(w, 6);
    expect(Math.hypot(rifle.x - 26, rifle.y - 22)).toBeLessThan(3);
    // 깃발에서 13칸: 괴물이 다가오기 전 한 번 생각할 동안 나가지 않는다
    const distant = createCreature(w.nextId++, 'swarm', { x: 39, y: 22 });
    w.creatures.push(distant);
    const stand = { x: rifle.x, y: rifle.y };
    run(w, 0.5);
    expect(rifle.order.type).toBe('idle');
    expect(Math.hypot(rifle.x - stand.x, rifle.y - stand.y)).toBeLessThan(0.5);
    w.creatures.splice(w.creatures.indexOf(distant), 1);
    const close = createCreature(w.nextId++, 'swarm', { x: 33, y: 22 });
    w.creatures.push(close);
    runUntil(w, () => close.hp <= 0, 15);
    expect(close.hp).toBeLessThanOrEqual(0);
  });

  it('"따라와"를 받은 병사는 지휘관 곁에 붙고, "돌아가"면 깃발로 돌아간다', () => {
    const w = world();
    const barracks = done(w, 'barracks', 20, 25);
    barracks.rally = { kind: 'point', x: 24, y: 22 };
    const men = [0, 1, 2].map((i) => unit(w, 'rifleman', 24 + i, 22, barracks));
    commander(w).x = 23;
    commander(w).y = 20;
    expect(commandFollow(w)).toBe(true);
    commandMove(w, [w.commanderId], { x: 36, y: 16 });
    runUntil(w, () => commander(w).order.type === 'idle', 20);
    run(w, 4);
    for (const u of men) expect(Math.hypot(u.x - commander(w).x, u.y - commander(w).y)).toBeLessThan(4);
    expect(commandRecall(w)).toBe(true);
    run(w, 8);
    for (const u of men) expect(Math.hypot(u.x - 24, u.y - 22)).toBeLessThan(4);
  });
  it('명령 버튼: 일꾼은 버튼이 없고, 지휘관은 따라와, 병영은 유지 수와 -1', () => {
    const w = world();
    const barracks = done(w, 'barracks', 20, 25);
    const worker = unit(w, 'worker', 16, 24);
    expect(commandsFor(w, new Set([worker.id]))).toHaveLength(0);
    const own = commandsFor(w, new Set([w.commanderId]));
    expect(own.some((b) => b.symbol === 'follow')).toBe(true);
    expect(own.some((b) => b.symbol === 'hold')).toBe(false);
    commandKeep(w, barracks.id, 'rifleman', 1);
    commandKeep(w, barracks.id, 'rifleman', 1);
    const card = commandsFor(w, new Set([barracks.id]));
    expect(card.some((b) => b.count === 2)).toBe(true);
    expect(card.filter((b) => b.symbol === 'minus')).toHaveLength(1);
  });
});
