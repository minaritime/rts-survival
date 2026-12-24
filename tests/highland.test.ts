import { describe, expect, it } from 'vitest';
import { BUILDINGS, type BuildingKind } from '../src/data/buildings.ts';
import { STORM } from '../src/data/environment.ts';
import { UNITS, type TrainableKind } from '../src/data/units.ts';
import { MAP6_ENEMY, MAP6_ROWS } from '../src/maps/map6.ts';
import { commandMove, commandTrain, missingRequirement } from '../src/sim/commands.ts';
import { createBuilding, createCreature, createTrainedUnit, type Unit } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { enableStorm, isStormAt, stormWarning } from '../src/sim/storm.ts';
import { sightScale } from '../src/sim/vision.ts';
import { addBuilding, createWorld, isWalkable, type World } from '../src/sim/world.ts';
import { run } from './helpers.ts';

/** 6스테이지 고원 (2026-12-24): 폭풍, 비행장·전투기·폭격기, 거울 적의 전차·대공 */

function world(): World {
  const w = createWorld(parseMap(MAP6_ROWS), 1, null, false);
  built(w, 'commandCenter', 4, 22); // 내 건물이 없으면 판이 진다
  return w;
}

function built(w: World, kind: BuildingKind, x: number, y: number, owner: 'player' | 'enemy' = 'player') {
  const b = createBuilding(w.nextId++, kind, { x, y }, owner);
  b.complete = true;
  b.progress = 1;
  b.hp = BUILDINGS[kind].maxHp;
  addBuilding(w, b);
  return b;
}

function unit(w: World, kind: TrainableKind, x: number, y: number, owner: 'player' | 'enemy' = 'player'): Unit {
  const u = createTrainedUnit(w.nextId++, kind, { x, y }, owner);
  w.units.push(u);
  return u;
}

/** 폭풍이 부는 시각으로 옮긴다 */
function toStorm(w: World): void {
  enableStorm(w);
  w.tick = STORM.firstSeconds * 20;
}

describe('6맵 폭풍 (기획.md 9장: 7분마다 90초)', () => {
  it('시각과 30초 전 경고', () => {
    expect(isStormAt(STORM.firstSeconds - 1)).toBe(false);
    expect(isStormAt(STORM.firstSeconds)).toBe(true);
    expect(isStormAt(STORM.firstSeconds + STORM.durationSeconds)).toBe(false);
    expect(isStormAt(STORM.firstSeconds + STORM.intervalSeconds + 10)).toBe(true);
    const w = world();
    enableStorm(w);
    expect(stormWarning(w, STORM.firstSeconds - 20)).toBeCloseTo(20);
    expect(stormWarning(w, STORM.firstSeconds - 40)).toBeNull();
  });

  it('이동 -30%, 시야 절반', () => {
    const calm = world();
    const a = unit(calm, 'rifleman', 8, 28);
    commandMove(calm, [a.id], { x: 17, y: 28 });
    run(calm, 2);
    const stormy = world();
    toStorm(stormy);
    const b = unit(stormy, 'rifleman', 8, 28);
    commandMove(stormy, [b.id], { x: 17, y: 28 });
    run(stormy, 2);
    expect((b.x - 8) / (a.x - 8)).toBeCloseTo(STORM.speedScale, 1);
    expect(sightScale(stormy, false)).toBe(STORM.sightScale);
    expect(sightScale(calm, false)).toBe(1);
  });
});

describe('비행장·전투기·폭격기 (기획.md 5-1·6장, 12/24)', () => {
  it('비행 유닛은 절벽을 넘어 곧장 난다', () => {
    const w = world();
    const f = unit(w, 'fighter', 10, 28);
    commandMove(w, [f.id], { x: 30, y: 28 }); // 사이에 내 고원 절벽 x20~21 (구멍은 y22~24)
    let overCliff = false;
    for (let i = 0; i < 20 * 6; i++) {
      run(w, 0.05);
      if (!isWalkable(w, Math.round(f.x), Math.round(f.y))) overCliff = true;
    }
    expect(overCliff).toBe(true);
    expect(Math.abs(f.y - 28)).toBeLessThan(0.8);
    expect(f.x).toBeGreaterThan(28);
  });

  it('전투기는 나는 것만, 폭격기는 땅만 범위로 친다. 포탑은 나는 것을 못 친다', () => {
    const w = world();
    built(w, 'turret', 30, 10, 'enemy');
    const fighter = unit(w, 'fighter', 31, 15);
    const bomber = unit(w, 'bomber', 31, 15);
    const foes = [unit(w, 'rifleman', 34, 15, 'enemy'), unit(w, 'rifleman', 34, 16, 'enemy')];
    for (const f of foes) f.cooldown = 1e9; // 적 소총병은 쏘지 않게
    run(w, 2); // 폭격기는 3초마다라 한 발
    expect(fighter.hp).toBe(UNITS.fighter.maxHp); // 포탑은 대공이 없다
    expect(bomber.hp).toBe(UNITS.bomber.maxHp);
    // 폭격기 한 발이 범위로 두 소총병을 같이 맞혔고, 전투기는 땅을 안 쳤다
    for (const f of foes) expect(f.hp).toBe(UNITS.rifleman.maxHp - 30);
  });

  it('폭풍에는 내려앉아 못 움직이고 땅 공격에 맞으며, 그치면 가던 곳으로 간다', () => {
    const w = world();
    toStorm(w);
    const f = unit(w, 'fighter', 31, 15);
    commandMove(w, [f.id], { x: 40, y: 15 });
    const turret = built(w, 'turret', 30, 10, 'enemy');
    run(w, 2);
    expect(f.landed).toBe(true);
    expect(f.x).toBe(31);
    expect(f.hp).toBeLessThan(UNITS.fighter.maxHp); // 포탑이 쏜다
    turret.hp = 0;
    w.tick = (STORM.firstSeconds + STORM.durationSeconds) * 20;
    run(w, 3);
    expect(f.landed).toBe(false);
    expect(f.x).toBeGreaterThan(35);
  });

  it('비행장은 공장이 있어야 짓고, 전력이 모자라면 절반 빠르기로 뽑는다', () => {
    const w = world();
    expect(missingRequirement(w, 'airfield')).toBe('factory');
    built(w, 'factory', 8, 14);
    expect(missingRequirement(w, 'airfield')).toBeNull();
    const field = built(w, 'airfield', 12, 28);
    w.stock.mineral = 1000;
    w.stock.gas = 1000;
    expect(commandTrain(w, field.id, 'fighter')).toBe(true);
    run(w, 10);
    expect(field.trainProgress).toBeCloseTo((10 * 0.5) / UNITS.fighter.trainSeconds, 2); // 발전기 없음
    built(w, 'generator', 8, 31);
    run(w, 10);
    expect(field.trainProgress).toBeCloseTo((10 * 0.5 + 10) / UNITS.fighter.trainSeconds, 2);
  });
});

describe('6맵 거울 적 (12/24 사용자 확정: 보병 + 전차, 비행을 보면 대공)', () => {
  function enemyWorld(): World {
    const w = createWorld(parseMap(MAP6_ROWS), 1, MAP6_ENEMY);
    for (const b of w.buildings) if (b.owner === 'player') b.hp = Infinity;
    return w;
  }

  it('내 비행 유닛을 못 봤으면 대공을 안 짓고, 보면 발전기와 대공포를 짓는다', () => {
    const w = enemyWorld();
    w.enemy!.stock.mineral = 2000;
    w.enemy!.stock.gas = 500;
    run(w, 60);
    expect(w.enemy!.sawAir).toBe(false);
    expect(w.buildings.some((b) => b.owner === 'enemy' && (b.kind === 'generator' || b.kind === 'aaGun'))).toBe(false);
    const f = unit(w, 'fighter', 53, 27); // 적 본진 안
    f.cooldown = 1e9;
    run(w, 3);
    expect(w.enemy!.sawAir).toBe(true);
    f.hp = 0;
    w.enemy!.stock.mineral = 2000;
    w.enemy!.stock.gas = 500;
    run(w, 120);
    const kinds = w.buildings.filter((b) => b.owner === 'enemy').map((b) => b.kind);
    expect(kinds).toContain('generator');
    expect(kinds).toContain('aaGun');
  });

  it('공장·차량 연구소가 있으면 포격 전차를 뽑는다', () => {
    const w = enemyWorld();
    built(w, 'barracks', 52, 18, 'enemy');
    built(w, 'factory', 46, 16, 'enemy');
    built(w, 'vehicleLab', 47, 29, 'enemy');
    built(w, 'supplyDepot', 59, 31, 'enemy');
    built(w, 'supplyDepot', 59, 13, 'enemy');
    w.enemy!.stock.mineral = 3000;
    w.enemy!.stock.gas = 1000;
    run(w, 60);
    expect(w.units.some((u) => u.owner === 'enemy' && u.kind === 'tank')).toBe(true);
  });
});

describe('땅 괴물과 비행 유닛', () => {
  it('떼거리는 떠 있는 전투기를 못 치고, 폭풍에 내려앉으면 친다', () => {
    const swarmBeside = (storm: boolean): Unit => {
      const w = world();
      if (storm) toStorm(w);
      const fighter = unit(w, 'fighter', 14, 28);
      w.creatures.push(createCreature(w.nextId++, 'swarm', { x: 14.6, y: 28 }));
      run(w, 3);
      return fighter;
    };
    expect(swarmBeside(false).hp).toBe(UNITS.fighter.maxHp);
    const landed = swarmBeside(true);
    expect(landed.landed).toBe(true);
    expect(landed.hp).toBeLessThan(UNITS.fighter.maxHp);
  });
});
