import { describe, expect, it } from 'vitest';
import { BUILDINGS, type BuildingKind } from '../src/data/buildings.ts';
import { CRYSTAL } from '../src/data/resources.ts';
import { UPGRADES } from '../src/data/upgrades.ts';
import { MAP10_ENEMY, MAP10_ROWS } from '../src/maps/map10.ts';
import { canPlace } from '../src/sim/commands.ts';
import { createBuilding } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { commandResearch } from '../src/sim/research.ts';
import { addBuilding, createWorld, type World } from '../src/sim/world.ts';
import type { Owner } from '../src/sim/entities.ts';
import { run } from './helpers.ts';

/** 10스테이지 늪 (2026-12-26): 기지 둘로 시작하는 적, 적의 결정 채굴기·보행기, 결정 정제 연구 */

function built(w: World, kind: BuildingKind, x: number, y: number, owner: Owner = 'player') {
  const b = createBuilding(w.nextId++, kind, { x, y }, owner);
  b.complete = true;
  b.progress = 1;
  b.hp = BUILDINGS[kind].maxHp;
  addBuilding(w, b);
  return b;
}

describe('10맵 늪 지도', () => {
  it('결정 광맥 다섯(적 본진 안 하나), 괴물 입구 없음', () => {
    const { crystals, entrances } = parseMap(MAP10_ROWS).features;
    expect(crystals.map((c) => `${c.x},${c.y}`).sort()).toEqual(['13,43', '30,30', '33,15', '42,28', '48,12']);
    expect(entrances.north.length + entrances.east.length + entrances.west.length).toBe(0);
  });
});

describe('10맵 거울 적', () => {
  function enemyWorld(): World {
    const w = createWorld(parseMap(MAP10_ROWS), 1, MAP10_ENEMY);
    for (const b of w.buildings) if (b.owner === 'player') b.hp = Infinity;
    return w;
  }

  it('사령부 둘로 시작하고 사령부마다 일꾼이 있다', () => {
    const w = enemyWorld();
    const centers = w.buildings.filter((b) => b.owner === 'enemy' && b.kind === 'commandCenter');
    expect(centers.length).toBe(2);
    const workers = w.units.filter((u) => u.owner === 'enemy' && u.kind === 'worker');
    expect(workers.length).toBe(MAP10_ENEMY.workers * 2);
    for (const cc of centers) {
      expect(workers.some((u) => Math.abs(u.x - (cc.x + 1.5)) < 4 && Math.abs(u.y - (cc.y + 1.5)) < 4)).toBe(true);
    }
  });

  it('대본의 모든 자리가 처음에 놓을 수 있는 자리다 (시작 포탑·관문벽과 안 겹침)', () => {
    const w = enemyWorld();
    for (const step of MAP10_ENEMY.buildOrder) expect([step.kind, canPlace(w, step.kind, step.at, [])]).toEqual([step.kind, true]);
  });

  it('고등 연구소와 결정이 있으면 공장이 중장 보행기를 뽑는다', () => {
    const w = enemyWorld();
    const factory = built(w, 'factory', 54, 44, 'enemy');
    built(w, 'advancedLab', 52, 8, 'enemy');
    w.enemy!.stock.mineral = 2000;
    w.enemy!.stock.gas = 500;
    w.enemy!.stock.crystal = 50;
    run(w, 3);
    expect(factory.trainQueue[0]).toBe('walker');
  });

  it('결정이 없으면 전차로 돌린다', () => {
    const w = enemyWorld();
    const factory = built(w, 'factory', 54, 44, 'enemy');
    built(w, 'advancedLab', 52, 8, 'enemy');
    built(w, 'vehicleLab', 47, 33, 'enemy');
    w.enemy!.stock.mineral = 2000;
    w.enemy!.stock.gas = 500;
    run(w, 3);
    expect(factory.trainQueue[0]).toBe('tank');
  });
});

describe('결정 정제 (고등 연구소, 10맵만)', () => {
  function world(): World {
    return createWorld(parseMap(MAP10_ROWS), 1, null, false);
  }

  it('연구를 마치면 채굴기가 1.5배 빠르게 캔다', () => {
    const w = world();
    built(w, 'generator', 8, 20);
    built(w, 'crystalExtractor', 13, 43);
    w.upgrades.player.crystalRefining = 1;
    run(w, CRYSTAL.seconds / 1.5 + 0.5);
    expect(w.stock.crystal).toBe(CRYSTAL.perHarvest);
  });

  it('잠긴 판에서는 연구할 수 없고, 열린 판에서는 값을 내고 시작한다', () => {
    const w = world();
    const lab = built(w, 'advancedLab', 8, 24);
    const cost = UPGRADES.crystalRefining.levels[0];
    w.stock.mineral = 1000;
    w.stock.gas = 1000;
    w.lockedUpgrades = new Set(['crystalRefining']);
    expect(commandResearch(w, lab.id, 'crystalRefining')).toBe(false);
    w.lockedUpgrades = new Set();
    expect(commandResearch(w, lab.id, 'crystalRefining')).toBe(true);
    expect(w.stock.mineral).toBe(1000 - cost.mineral);
  });
});
