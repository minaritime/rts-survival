import { describe, expect, it } from 'vitest';
import type { BuildingKind } from '../src/data/buildings.ts';
import { SIEGE_ATTACK } from '../src/data/combat.ts';
import type { TrainableKind } from '../src/data/units.ts';
import { MAP2_ROWS } from '../src/maps/map2.ts';
import { commandAttackMove, commandBuild, commandCancelBuild, commandMove, commandSmart, commandTrain } from '../src/sim/commands.ts';
import { createBuilding, createCreature, createTrainedUnit, type Building, type Unit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { commandResearch } from '../src/sim/research.ts';
import { commandUnload } from '../src/sim/systems/bunker.ts';
import { commandSiege } from '../src/sim/systems/siege.ts';
import { enableVision } from '../src/sim/vision.ts';
import { addBuilding, buildingAt, createWorld, supplyUsed, type World } from '../src/sim/world.ts';
import { commandsFor } from '../src/view/ui/commandButtons.ts';
import { commander, run, runUntil } from './helpers.ts';

function world(): World {
  const w = createWorld(parseMap(MAP2_ROWS));
  for (const u of w.units) u.order = { type: 'idle' }; // 시작 일꾼이 캐 온 미네랄이 값 계산에 끼지 않게
  w.stock.mineral = 2000;
  w.stock.gas = 2000;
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

function unit(w: World, kind: TrainableKind, x: number, y: number): Unit {
  const u = createTrainedUnit(w.nextId++, kind, { x, y });
  w.units.push(u);
  return u;
}

function foe(w: World, x: number, y: number, kind: 'swarm' | 'charger' = 'charger') {
  const c = createCreature(w.nextId++, kind, { x, y });
  w.creatures.push(c);
  return c;
}

describe('공장과 차량 (기획.md 5-1·6장, 12/21)', () => {
  it('공장은 병영이, 전차는 차량 연구소가 있어야 하고 가스를 낸다', () => {
    const w = world();
    done(w, 'commandCenter', 7, 33);
    const me = [commander(w).id];
    expect(commandBuild(w, me, 'factory', { x: 14, y: 33 })).toBeNull();
    done(w, 'barracks', 14, 37);
    expect(commandBuild(w, me, 'factory', { x: 14, y: 33 })).not.toBeNull();
    expect(w.stock).toMatchObject({ mineral: 1800, gas: 1900 });

    const factory = done(w, 'factory', 20, 30);
    expect(commandTrain(w, factory.id, 'tank')).toBe(false);
    expect(commandTrain(w, factory.id, 'scout')).toBe(true);
    done(w, 'vehicleLab', 24, 30);
    expect(commandTrain(w, factory.id, 'tank')).toBe(true);
  });

  it('차량 연구는 차량에만 듣는다', () => {
    const w = world();
    const lab = done(w, 'vehicleLab', 24, 30);
    expect(commandResearch(w, lab.id, 'infantryAttack')).toBe(false);
    expect(commandResearch(w, lab.id, 'vehicleAttack')).toBe(true);
    w.upgrades.player.vehicleAttack = 2;
    unit(w, 'scout', 14, 30);
    const target = foe(w, 17, 30);
    run(w, 0.1);
    expect(target.maxHp - target.hp).toBe(8 + 2);
  });

  it('다친 차량을 일꾼이 미네랄로 고친다', () => {
    const w = world();
    const tank = unit(w, 'tank', 16, 30);
    const worker = unit(w, 'worker', 13, 30);
    tank.hp = 100;
    expect(commandSmart(w, [worker.id], { x: 16, y: 30 })).toBe(true);
    runUntil(w, () => tank.hp === tank.maxHp, 30);
    expect(w.stock.mineral).toBeCloseTo(2000 - 50 * 0.25, 5);
    run(w, 0.1);
    expect(worker.order.type).toBe('idle');
  });
});

describe('전차 고정 모드', () => {
  it('3초 동안 바꾸고, 고정하면 못 움직이고 멀리 범위로 쏜다. 풀면 다시 움직인다', () => {
    const w = world();
    const tank = unit(w, 'tank', 14, 30);
    expect(commandSiege(w, [tank.id], true)).toBe(true);
    run(w, 2.9);
    expect(tank.sieged).toBe(false);
    run(w, 0.2);
    expect(tank.sieged).toBe(true);
    expect(commandMove(w, [tank.id], { x: 20, y: 30 })).toBe(false);
    expect(commandAttackMove(w, [tank.id], { x: 20, y: 30 })).toBe(false);
    const a = foe(w, 25, 30);
    const b = foe(w, 26, 30);
    run(w, 0.05);
    expect(a.maxHp - a.hp).toBe(SIEGE_ATTACK.damage);
    expect(b.maxHp - b.hp).toBe(SIEGE_ATTACK.damage);
    expect({ x: tank.x, y: tank.y }).toEqual({ x: 14, y: 30 });
    w.creatures.length = 0;
    commandSiege(w, [tank.id], false);
    run(w, 3.1);
    expect(commandMove(w, [tank.id], { x: 20, y: 30 })).toBe(true);
  });

  it('안개 속은 못 쏘고, 앞에 눈이 있으면 쏜다', () => {
    const w = world();
    commander(w).x = 6;
    enableVision(w);
    const tank = unit(w, 'tank', 14, 30);
    tank.sieged = true;
    const target = foe(w, 25, 30);
    target.path = [];
    run(w, 0.1);
    expect(target.hp).toBe(target.maxHp);
    unit(w, 'scout', 20, 33);
    run(w, 0.3);
    expect(target.hp).toBeLessThan(target.maxHp);
  });
});

describe('벙커', () => {
  it('보병 넷까지 타고, 보급은 그대로 세며, 안에서 사거리 +1 로 쏜다', () => {
    const w = world();
    const bunker = done(w, 'bunker', 14, 30);
    const men = [0, 1, 2, 3, 4].map((i) => unit(w, 'rifleman', 12 + i, 33));
    const before = supplyUsed(w);
    commandSmart(w, men.map((u) => u.id), { x: 14, y: 30 });
    run(w, 5);
    expect(bunker.garrison).toHaveLength(4);
    expect(w.units.filter((u) => u.kind === 'rifleman')).toHaveLength(1);
    expect(supplyUsed(w)).toBe(before);

    w.units.splice(w.units.findIndex((u) => u.kind === 'rifleman'), 1);
    const target = foe(w, 21, 30); // 건물 끝(15)에서 6칸 = 소총병 사거리 5 + 1
    run(w, 0.05);
    expect(target.maxHp - target.hp).toBe(4 * 6);
    expect(target.provokedBy).toBe(bunker.id);
  });

  it('치료병은 자리를 차지하지 않고 곁에 선다', () => {
    const w = world();
    const bunker = done(w, 'bunker', 14, 30);
    const medic = unit(w, 'medic', 13, 33);
    const rifle = unit(w, 'rifleman', 14, 33);
    expect(commandSmart(w, [medic.id, rifle.id], { x: 14, y: 30 })).toBe(true);
    run(w, 4);
    expect(bunker.garrison.map((u) => u.id)).toEqual([rifle.id]);
    expect(w.units).toContain(medic);
  });

  it('한 명씩·모두 내리고, 부서지면 살아서 나온다', () => {
    const w = world();
    const bunker = done(w, 'bunker', 14, 30);
    const men = [0, 1, 2].map((i) => unit(w, 'rifleman', 13 + i, 32));
    commandSmart(w, men.map((u) => u.id), { x: 14, y: 30 });
    run(w, 2);
    expect(commandUnload(w, bunker.id, 0)).toBe(true);
    expect(bunker.garrison).toHaveLength(2);
    bunker.hp = 0;
    run(w, 0.05);
    expect(w.units.filter((u) => u.kind === 'rifleman' && u.hp > 0)).toHaveLength(3);
  });
});

describe('강화벽', () => {
  it('간이벽 위에 바로 올리고, 취소하면 간이벽이 돌아온다', () => {
    const w = world();
    done(w, 'commandCenter', 7, 33);
    done(w, 'barracks', 14, 37);
    const wall = done(w, 'barricade', 15, 30);
    wall.hp = 90;
    commander(w).x = 13;
    commander(w).y = 30;
    const up = commandBuild(w, [commander(w).id], 'reinforcedWall', { x: 15, y: 30 });
    expect(up?.hp).toBe(90);
    expect(w.buildings.filter((b) => b.x === 15 && b.y === 30)).toHaveLength(1);
    commandCancelBuild(w, up!.id);
    expect(buildingAt(w, 15, 30)).toMatchObject({ kind: 'barricade', hp: 90, complete: true });
    const again = commandBuild(w, [commander(w).id], 'reinforcedWall', { x: 15, y: 30 })!;
    runUntil(w, () => again.complete, 15);
    expect(again.hp).toBe(500);
  });
});

describe('명령 칸', () => {
  it('고급 건물은 따로 한 쪽, 잠긴 스테이지에서는 안 보인다', () => {
    const w = world();
    const me = new Set([commander(w).id]);
    const icons = (page: 'basic' | 'advanced'): string[] => commandsFor(w, me, page).flatMap((b) => (b.icon ? [b.icon] : []));
    expect(icons('basic')).not.toContain('icon_factory');
    expect(icons('advanced')).toEqual(['icon_reinforced_wall', 'icon_bunker', 'icon_factory', 'icon_vehicle_lab', 'icon_scout_tower', 'icon_generator', 'icon_aa_gun', 'icon_airfield', 'icon_advanced_lab']);
    w.lockedBuildings = new Set(['factory', 'vehicleLab', 'reinforcedWall', 'bunker', 'scoutTower', 'generator', 'aaGun', 'airfield', 'advancedLab'] as const);
    expect(commandsFor(w, me).some((b) => b.symbol === 'more')).toBe(false);
    expect(icons('advanced')).toContain('icon_barracks');
  });

  it('한 카드에 같은 자리 버튼이 겹치지 않는다', () => {
    const w = world();
    const tank = unit(w, 'tank', 14, 30);
    const factory = done(w, 'factory', 20, 30);
    const cards = [
      commandsFor(w, new Set([commander(w).id])),
      commandsFor(w, new Set([commander(w).id]), 'advanced'),
      commandsFor(w, new Set([tank.id])),
      commandsFor(w, new Set([factory.id])),
    ];
    for (const card of cards) expect(new Set(card.map((b) => `${b.row}${b.col}`)).size).toBe(card.length);
  });
});
