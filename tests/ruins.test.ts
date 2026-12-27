import { describe, expect, it } from 'vitest';
import { BUILDINGS, type BuildingKind } from '../src/data/buildings.ts';
import { CREATURES, GUARDIAN } from '../src/data/monsters.ts';
import { MAP13_ENEMY, MAP13_GUARDIAN, MAP13_ROWS } from '../src/maps/map13.ts';
import { canPlace } from '../src/sim/commands.ts';
import { createBuilding, createTrainedUnit, type Owner } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { spawnGuardian } from '../src/sim/systems/creatures.ts';
import { addBuilding, createWorld, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 13스테이지 폐허 (2026-12-27): 적 기지 셋, 신전 우두머리 */

function world(): World {
  return createWorld(parseMap(MAP13_ROWS), 1, null, false);
}

function built(w: World, kind: BuildingKind, x: number, y: number, owner: Owner = 'player') {
  const b = createBuilding(w.nextId++, kind, { x, y }, owner);
  b.complete = true;
  b.progress = 1;
  b.hp = BUILDINGS[kind].maxHp;
  addBuilding(w, b);
  return b;
}

describe('13맵 폐허 지도', () => {
  it('괴물 입구 없음, 결정 광맥은 신전 안 하나', () => {
    const { entrances, crystals } = parseMap(MAP13_ROWS).features;
    expect(entrances.north.length + entrances.east.length + entrances.west.length).toBe(0);
    expect(crystals).toEqual([{ x: 31, y: 23 }]);
  });

  it('거울 적이 사령부 셋으로 시작하고, 대본·보급고·확장·내 확장 자리를 처음에 모두 놓을 수 있다', () => {
    const w = createWorld(parseMap(MAP13_ROWS), 1, MAP13_ENEMY);
    expect(w.buildings.filter((b) => b.owner === 'enemy' && b.kind === 'commandCenter').length).toBe(3);
    expect(w.units.filter((u) => u.owner === 'enemy' && u.kind === 'worker').length).toBe(3);
    for (const s of MAP13_ENEMY.buildOrder) expect([s.kind, s.at, canPlace(w, s.kind, s.at, [])]).toEqual([s.kind, s.at, true]);
    for (const p of MAP13_ENEMY.depotSlots) expect([p, canPlace(w, 'supplyDepot', p, [])]).toEqual([p, true]);
    for (const p of [...MAP13_ENEMY.expansions, { x: 30, y: 40 }, { x: 5, y: 24 }]) expect([p, canPlace(w, 'commandCenter', p, [])]).toEqual([p, true]);
  });
});

describe('신전 우두머리', () => {
  it('신전 둘레에 들어온 것은 나든 적이든 친다', () => {
    for (const owner of ['player', 'enemy'] as const) {
      const w = world();
      spawnGuardian(w, MAP13_GUARDIAN);
      const u = createTrainedUnit(w.nextId++, 'rifleman', { x: 29, y: 25 }, owner);
      w.units.push(u);
      run(w, 3);
      expect(u.hp, owner).toBeLessThan(u.maxHp);
    }
  });

  it('곁에서 맞은 근접 병사는 받아친다', () => {
    for (const kind of ['assault', 'flamer'] as const) {
      const w = world();
      spawnGuardian(w, MAP13_GUARDIAN);
      const u = createTrainedUnit(w.nextId++, kind, { x: 28.5, y: 24.5 });
      u.engageId = null;
      w.units.push(u);
      run(w, 1.5);
      expect(u.engageId, kind).toBe(w.creatures[0]!.id);
    }
  });

  it('신전에서 멀리 있는 것은 안 친다', () => {
    const w = world();
    spawnGuardian(w, MAP13_GUARDIAN);
    const u = createTrainedUnit(w.nextId++, 'rifleman', { x: 31, y: 16 });
    u.engageId = null;
    w.units.push(u);
    run(w, 3);
    const g = w.creatures[0]!;
    expect(Math.hypot(g.x - MAP13_GUARDIAN.x, g.y - MAP13_GUARDIAN.y)).toBeLessThan(1);
  });

  it('멀리 끌려가면 집으로 돌아가 낫는다', () => {
    const w = world();
    spawnGuardian(w, MAP13_GUARDIAN);
    const g = w.creatures[0]!;
    g.x = 31;
    g.y = 31;
    g.hp = 1000;
    run(w, 25);
    expect(Math.hypot(g.x - MAP13_GUARDIAN.x, g.y - MAP13_GUARDIAN.y)).toBeLessThan(1.5);
    expect(g.hp).toBeGreaterThan(1000 + GUARDIAN.regenPerSecond * 5);
    expect(g.hp).toBeLessThanOrEqual(CREATURES.guardian.maxHp);
  });

  it('적 건물을 모두 부숴도 우두머리가 살아 있으면 이기지 않는다', () => {
    const w = createWorld(parseMap(MAP13_ROWS), 1, MAP13_ENEMY);
    built(w, 'commandCenter', 5, 40);
    spawnGuardian(w, MAP13_GUARDIAN);
    for (const b of w.buildings) if (b.owner === 'enemy') b.hp = 0;
    for (let i = w.units.length - 1; i >= 0; i--) if (w.units[i]!.owner === 'enemy') w.units.splice(i, 1);
    run(w, 1);
    expect(w.outcome).toBe('playing');
    w.creatures[0]!.hp = 0;
    run(w, 1);
    expect(w.outcome).toBe('victory');
  });
});
