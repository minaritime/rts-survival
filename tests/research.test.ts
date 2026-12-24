import { describe, expect, it } from 'vitest';
import type { BuildingKind } from '../src/data/buildings.ts';
import { UNIT_ATTACK } from '../src/data/combat.ts';
import { UPGRADES } from '../src/data/upgrades.ts';
import { MAP3_ENEMY, MAP3_ROWS } from '../src/maps/map3.ts';
import { createBuilding, createTrainedUnit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { commandCancelResearch, commandResearch } from '../src/sim/research.ts';
import { strike } from '../src/sim/systems/combat.ts';
import { addBuilding, createWorld, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

function placeDone(w: World, kind: BuildingKind, x: number, y: number, owner: 'player' | 'enemy' = 'player') {
  const b = createBuilding(w.nextId++, kind, { x, y }, owner);
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(w, b);
  return b;
}

describe('업그레이드 연구 (기획.md 5-1, 11/29)', () => {
  it('보병 연구소에서 미네랄·가스를 내고 60초 뒤 공격 1단계. 다음 단계 값은 175', () => {
    const w = createWorld(parseMap(MAP3_ROWS));
    const lab = placeDone(w, 'infantryLab', 12, 30);
    w.stock.mineral = 300;
    w.stock.gas = 50;
    expect(commandResearch(w, lab.id, 'infantryAttack')).toBe(false); // 가스 모자람
    w.stock.gas = 300;
    expect(commandResearch(w, lab.id, 'infantryAttack')).toBe(true);
    expect(w.stock).toMatchObject({ mineral: 200, gas: 200 });
    expect(commandResearch(w, lab.id, 'infantryArmor')).toBe(false); // 한 건물에 하나씩
    run(w, UPGRADES.infantryAttack.levels[0]!.seconds + 0.5);
    expect(w.upgrades.player.infantryAttack).toBe(1);
    expect(lab.research).toBeNull();
  });

  it('연구를 취소하면 값을 다 돌려받는다', () => {
    const w = createWorld(parseMap(MAP3_ROWS));
    for (const u of w.units) u.order = { type: 'idle' }; // 시작 일꾼이 캐 온 미네랄이 값 계산에 끼지 않게
    const lab = placeDone(w, 'infantryLab', 12, 30);
    w.stock.mineral = 100;
    w.stock.gas = 100;
    commandResearch(w, lab.id, 'infantryArmor');
    run(w, 10);
    expect(commandCancelResearch(w, lab.id)).toBe(true);
    expect(w.stock).toMatchObject({ mineral: 100, gas: 100 });
    expect(w.upgrades.player.infantryArmor).toBe(0);
  });

  it('공격 n 단계는 보병 피해 +n, 방어 n 단계는 맞는 보병 피해 -n (최소 0.5)', () => {
    const w = createWorld(parseMap(MAP3_ROWS));
    const mine = createTrainedUnit(w.nextId++, 'rifleman', { x: 12, y: 30 });
    const foe = createTrainedUnit(w.nextId++, 'rifleman', { x: 14, y: 30 }, 'enemy');
    w.units.push(mine, foe);
    const spec = UNIT_ATTACK.rifleman;
    w.upgrades.player.infantryAttack = 2;
    w.upgrades.enemy.infantryArmor = 1;
    const hp = foe.hp;
    strike(w, mine, foe, spec, false);
    expect(hp - foe.hp).toBe(spec.damage + 2 - 1);
    w.upgrades.player.infantryAttack = 0;
    w.upgrades.enemy.infantryArmor = 100;
    const hp2 = foe.hp;
    strike(w, mine, foe, spec, false);
    expect(hp2 - foe.hp).toBe(0.5);
  });

  it('적은 정제소를 짓고 가스 일꾼을 붙여 업그레이드를 연구한다', () => {
    const w = createWorld(parseMap(MAP3_ROWS), 1, MAP3_ENEMY);
    const e = w.enemy!;
    e.buildIndex = MAP3_ENEMY.buildOrder.length;
    e.nextExpandAt = Infinity;
    e.nextAttackAt = Infinity;
    e.stock.mineral = 5000;
    e.stock.gas = 1000;
    placeDone(w, 'refinery', 58, 1, 'enemy');
    placeDone(w, 'barracks', 50, 10, 'enemy');
    placeDone(w, 'infantryLab', 48, 2, 'enemy');
    for (let i = 0; i < 10; i++) w.units.push(createTrainedUnit(w.nextId++, 'worker', { x: 52 + (i % 4), y: 3 + Math.floor(i / 4) }, 'enemy'));
    run(w, 70);
    expect(w.units.filter((u) => u.owner === 'enemy' && u.order.type === 'gatherGas').length).toBe(3);
    expect(w.upgrades.enemy.infantryAttack).toBe(1);
  });
});
