import { describe, expect, it } from 'vitest';
import type { BuildingKind } from '../src/data/buildings.ts';
import { DROUGHT } from '../src/data/environment.ts';
import { STAGE7_WAVES } from '../src/data/monsters.ts';
import type { TrainableKind } from '../src/data/units.ts';
import { MAP7_ENEMY, MAP7_ROWS } from '../src/maps/map7.ts';
import { commandSmart } from '../src/sim/commands.ts';
import { droughtWarning, enableDrought, isDroughtAt } from '../src/sim/drought.ts';
import { createBuilding, createCreature, createTrainedUnit, weaponOf, type Creature, type Unit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { findPath } from '../src/sim/path.ts';
import { strike } from '../src/sim/systems/combat.ts';
import { startWaves } from '../src/sim/systems/waves.ts';
import { addBuilding, createWorld, isWalkable, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 7스테이지 사막 (2026-12-26): 가뭄(가스가 마름), 혼합형(괴물이 나와 거울 적 가운데 가까운 쪽을 침) */

function world(withEnemy = false): World {
  return createWorld(parseMap(MAP7_ROWS), 1, withEnemy ? MAP7_ENEMY : null, true);
}

function built(w: World, kind: BuildingKind, x: number, y: number) {
  const b = createBuilding(w.nextId++, kind, { x, y });
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(w, b);
  return b;
}

function unit(w: World, kind: TrainableKind, x: number, y: number, owner: 'player' | 'enemy' = 'player'): Unit {
  const u = createTrainedUnit(w.nextId++, kind, { x, y }, owner);
  w.units.push(u);
  return u;
}

function swarm(w: World, x: number, y: number): Creature {
  const c = createCreature(w.nextId++, 'swarm', { x, y });
  w.creatures.push(c);
  return c;
}

describe('가뭄', () => {
  it('6:00 부터 8분마다 3분, 30초 전부터 경고', () => {
    expect(isDroughtAt(DROUGHT.firstSeconds - 1)).toBe(false);
    expect(isDroughtAt(DROUGHT.firstSeconds)).toBe(true);
    expect(isDroughtAt(DROUGHT.firstSeconds + 179)).toBe(true);
    expect(isDroughtAt(DROUGHT.firstSeconds + 180)).toBe(false);
    expect(isDroughtAt(DROUGHT.firstSeconds + 480)).toBe(true);
    const w = world();
    enableDrought(w);
    expect(droughtWarning(w, DROUGHT.firstSeconds - 20)).toBeCloseTo(20);
    expect(droughtWarning(w, DROUGHT.firstSeconds - 40)).toBeNull();
  });

  it('가뭄 동안 정제소에서 뜨는 가스가 절반', () => {
    const gasIn40s = (dry: boolean): number => {
      const w = world();
      enableDrought(w);
      if (dry) w.tick = DROUGHT.firstSeconds * 20;
      const r = built(w, 'refinery', 11, 36);
      const u = unit(w, 'worker', 9, 36);
      commandSmart(w, [u.id], { x: r.x, y: r.y });
      const before = w.stock.gas;
      run(w, 40);
      return w.stock.gas - before;
    };
    const wet = gasIn40s(false);
    expect(wet).toBeGreaterThan(0);
    expect(gasIn40s(true)).toBeCloseTo(wet / 2, 0);
  });
});

describe('혼합형: 괴물과 거울 적', () => {
  it('공격이 켜진 혼합형이면 괴물은 가까운 적 건물을 노리고, 아니면 내 것만', () => {
    const target = (waves: boolean): 'player' | 'enemy' | null => {
      const w = world(true);
      if (waves) startWaves(w, STAGE7_WAVES);
      const c = swarm(w, 57, 30);
      run(w, 0.6);
      const id = c.targetId;
      const owner = [...w.units, ...w.buildings].find((o) => o.id === id)?.owner;
      return owner ?? null;
    };
    expect(target(true)).toBe('enemy');
    expect(target(false)).toBe('player');
  });

  it('적 유닛에게 맞은 괴물은 그 적에게 가고, 괴물에게 맞은 적 기지는 기억해 둔다', () => {
    const w = world(true);
    startWaves(w, STAGE7_WAVES);
    const c = swarm(w, 30, 20);
    const rifle = unit(w, 'rifleman', 34, 20, 'enemy');
    strike(w, rifle, c, weaponOf(rifle)!, false);
    expect(c.provokedBy).toBe(rifle.id);

    const w2 = world(true);
    startWaves(w2, STAGE7_WAVES);
    const cc = w2.buildings.find((b) => b.owner === 'enemy' && b.kind === 'commandCenter')!;
    swarm(w2, cc.x - 1, cc.y + 1);
    run(w2, 2);
    expect(w2.enemy!.lastHit?.byMonster).toBe(true);
  });

  it('괴물에게 맞은 일은 5초 안의 내 공격 기록을 덮지 않는다', () => {
    const w = world(true);
    startWaves(w, STAGE7_WAVES);
    const cc = w.buildings.find((b) => b.owner === 'enemy' && b.kind === 'commandCenter')!;
    const mine = unit(w, 'rifleman', cc.x - 2, cc.y + 1);
    strike(w, mine, cc, weaponOf(mine)!, true);
    const c = swarm(w, cc.x - 1, cc.y + 1);
    strike(w, c, cc, { damage: 1, range: 1, cooldown: 1 }, true);
    expect(w.enemy!.lastHit?.attackerId).toBe(mine.id);
  });

  it('지도: 좌우 대칭, 내 시작에서 적 본진까지는 관문벽이 막는다', () => {
    for (const row of MAP7_ROWS) {
      const mirrored = [...row].reverse().join('').replace(/[SD]/g, '.');
      expect(row.replace(/[SD]/g, '.')).toBe(mirrored);
    }
    const w = world(true);
    const cc = w.buildings.find((b) => b.owner === 'enemy' && b.kind === 'commandCenter')!;
    const start = w.map.features.start;
    expect(findPath((x, y) => isWalkable(w, x, y), start, { x: cc.x - 1, y: cc.y + 1 })).toBeNull();
    // 앞마당은 막지 않는다
    expect(findPath((x, y) => isWalkable(w, x, y), start, { x: 55, y: 18 })).not.toBeNull();
  });
});
