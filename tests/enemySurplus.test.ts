import { describe, expect, it } from 'vitest';
import type { BuildingKind } from '../src/data/buildings.ts';
import { ENEMY_SURPLUS, ENEMY_TURRETS } from '../src/data/enemy.ts';
import { MAP3_ENEMY, MAP3_ROWS } from '../src/maps/map3.ts';
import { homeArmy, readyToAttack } from '../src/sim/ai/enemyArmy.ts';
import { createBuilding, createTrainedUnit } from '../src/sim/entities.ts';
import { rectDistance } from '../src/sim/path.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { addBuilding, createWorld, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 대본·확장은 끝난 것으로 둔 적 (새로 넣은 판단만 보려고) */
function quietEnemy(mineral: number): World {
  const w = createWorld(parseMap(MAP3_ROWS), 1, MAP3_ENEMY);
  const e = w.enemy!;
  e.buildIndex = MAP3_ENEMY.buildOrder.length;
  e.nextExpandAt = Infinity;
  e.nextAttackAt = Infinity;
  e.stock.mineral = mineral;
  return w;
}

function placeDone(w: World, kind: BuildingKind, x: number, y: number) {
  const b = createBuilding(w.nextId++, kind, { x, y }, false, 'enemy');
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(w, b);
  return b;
}

function turretsNear(w: World, cc: { x: number; y: number; width: number; height: number }): number {
  return w.buildings.filter((b) => b.owner === 'enemy' && b.kind === 'turret' && rectDistance(cc, b.x, b.y) <= ENEMY_TURRETS.radius).length;
}

describe('적 기지 포탑 (11/29)', () => {
  it('다 지은 확장 사령부 곁에 포탑이 없으면 남는 미네랄이 없어도 하나 짓는다', () => {
    const w = quietEnemy(ENEMY_SURPLUS.reserve - 1);
    const cc = placeDone(w, 'commandCenter', 57, 36);
    for (let i = 0; i < 2; i++) w.units.push(createTrainedUnit(w.nextId++, 'worker', { x: 56, y: 34 + i }, 'enemy'));
    run(w, 3);
    expect(turretsNear(w, cc)).toBe(1);
  });

  it('남는 미네랄이 있으면 기지마다 최대까지 더 짓는다', () => {
    const w = quietEnemy(5000);
    const cc = w.buildings.find((b) => b.owner === 'enemy' && b.kind === 'commandCenter')!;
    run(w, 200);
    expect(turretsNear(w, cc)).toBe(ENEMY_TURRETS.perBase);
  });
});

describe('남는 미네랄: 수비 병력 → 공격 규모 (11/29)', () => {
  it('공격 규모를 다 모았는데 미네랄이 남으면 수비 병력을 먼저, 다 차면 공격 규모를 키운다', () => {
    const w = quietEnemy(0);
    const e = w.enemy!;
    placeDone(w, 'barracks', 50, 10);
    e.waveSize = 2;
    for (let i = 0; i < 2; i++) w.units.push(createTrainedUnit(w.nextId++, 'rifleman', { x: 50 + i, y: 14 }, 'enemy'));
    run(w, 3);
    expect(e.guardSize).toBe(0); // 남는 미네랄이 없으면 그대로
    e.stock.mineral = 100000;
    run(w, 400);
    expect(e.guardSize).toBe(ENEMY_SURPLUS.guardMax);
    expect(e.waveSize).toBeGreaterThan(2);
  });

  it('공격 때 수비 병력만큼은 집에 남긴다', () => {
    const w = quietEnemy(0);
    const e = w.enemy!;
    e.waveSize = 4;
    e.guardSize = 2;
    for (let i = 0; i < 6; i++) w.units.push(createTrainedUnit(w.nextId++, 'rifleman', { x: 50 + i, y: 14 }, 'enemy'));
    expect(readyToAttack({ ...e, nextAttackAt: 0, guardSize: 3 }, 0, homeArmy(w, e))).toBe(false); // 6 - 3 < 4
    e.nextAttackAt = 0;
    run(w, 2);
    expect(e.attackers.length).toBe(4);
    expect(homeArmy(w, e).length).toBe(2);
  });
});
