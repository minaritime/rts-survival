import { describe, expect, it } from 'vitest';
import { MAP3_ENEMY, MAP3_ROWS } from '../src/maps/map3.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { createWorld, stepWorld, type World } from '../src/sim/world.ts';
import { createTrainedUnit } from '../src/sim/entities.ts';
import { commander, run } from './helpers.ts';

function newEnemyWorld(): World {
  return createWorld(parseMap(MAP3_ROWS), 1, MAP3_ENEMY);
}

describe('거울 적 기지 (섬멸형)', () => {
  it('처음 상태: 3맵은 사령부 + 곁 포탑 + 입구 포탑 둘·관문벽 여섯 + 일꾼 하나, 병력 없음', () => {
    const w = newEnemyWorld();
    expect(w.objective).toBe('annihilate');
    const kinds = w.buildings.filter((b) => b.owner === 'enemy').map((b) => b.kind);
    expect(kinds.filter((k) => k === 'commandCenter')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'turret')).toHaveLength(3);
    expect(kinds.filter((k) => k === 'barricade')).toHaveLength(6);
    expect(kinds).toHaveLength(10);
    expect(w.units.filter((u) => u.owner === 'enemy').map((u) => u.kind)).toEqual(['worker']);
    run(w, 3);
    expect(w.units.find((u) => u.owner === 'enemy')!.order.type).toBe('gather');
  });

  it('처음 포탑이 적 사령부로 다가온 일꾼을 쏜다', () => {
    const w = newEnemyWorld();
    const me = commander(w);
    me.x = 54;
    me.y = 13;
    const hp = me.hp;
    run(w, 3);
    expect(me.hp).toBeLessThan(hp);
  });

  it('적 건물을 다 부수면 승리', () => {
    const w = newEnemyWorld();
    for (const b of w.buildings) if (b.owner === 'enemy') b.hp = 0;
    stepWorld(w);
    expect(w.outcome).toBe('victory');
    expect(w.stats.enemyBuildingsDestroyed).toBe(MAP3_ENEMY.start.length);
  });

  it('내 소총병은 가까이 온 적 유닛을 알아서 쏜다', () => {
    const w = newEnemyWorld();
    w.enemy!.nextThinkAt = Infinity; // 적 머리는 끈다
    const mine = createTrainedUnit(w.nextId++, 'rifleman', { x: 30, y: 30 });
    const foe = createTrainedUnit(w.nextId++, 'worker', { x: 34, y: 30 }, 'enemy');
    w.units.push(mine, foe);
    run(w, 10);
    expect(w.units.includes(foe)).toBe(false);
    expect(w.stats.enemyUnitsKilled).toBe(1);
  });

  it('적 병력이 지을 자리에 서 있으면 비키고 짓는다 (건설 대본이 멈추지 않음)', () => {
    const w = newEnemyWorld();
    const e = w.enemy!;
    e.buildIndex = MAP3_ENEMY.buildOrder.findIndex((s) => s.kind === 'barracks' && s.at.x === 46 && s.at.y === 6);
    e.stock.mineral = 1000;
    w.tick = 240 * 20;
    w.units.push(createTrainedUnit(w.nextId++, 'worker', { x: 50, y: 12 }, 'enemy'));
    for (const [x, y] of [[46, 6], [47, 7], [48, 8], [46, 8]] as const) {
      w.units.push(createTrainedUnit(w.nextId++, 'rifleman', { x, y }, 'enemy'));
    }
    run(w, 40);
    expect(w.buildings.some((b) => b.owner === 'enemy' && b.kind === 'barracks' && b.x === 46 && b.y === 6)).toBe(true);
  });

  it('8분 동안: 일꾼을 늘리고, 대본대로 짓고, 내 건물로 공격하러 온다', () => {
    const w = newEnemyWorld();
    for (const b of w.buildings) if (b.owner === 'player') b.hp = Infinity; // 내 건물이 다 부서져 판이 끝나지 않게
    run(w, 8 * 60);
    const e = w.enemy!;
    expect(w.units.filter((u) => u.owner === 'enemy' && u.kind === 'worker').length).toBeGreaterThanOrEqual(12);
    expect(e.buildIndex).toBe(MAP3_ENEMY.buildOrder.length);
    expect(e.attacksLaunched).toBeGreaterThanOrEqual(1);
  }, 30000); // 배포 서버는 느려서 기본 5초를 넘기기도 함
});
