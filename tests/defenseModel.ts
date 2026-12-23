import { STAGE2_WAVES, type WavePlan } from '../src/data/monsters.ts';
import { TICKS_PER_SECOND } from '../src/data/constants.ts';
import type { BuildingKind } from '../src/data/buildings.ts';
import type { TrainableKind } from '../src/data/units.ts';
import { MAP2_ROWS } from '../src/maps/map2.ts';
import { commandAttackMove } from '../src/sim/commands.ts';
import { createBuilding, createTrainedUnit, type Building } from '../src/sim/entities.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { distanceToBuilding } from '../src/sim/systems/combat.ts';
import { startWaves } from '../src/sim/systems/waves.ts';
import { addBuilding, createWorld, elapsedSeconds, stepWorld, type World } from '../src/sim/world.ts';

/**
 * 2스테이지 난이도를 재는 자동 수비 (2026-12-21, 12-22 새 지도에 맞춤: 구멍 안쪽을 지킨다). 실제로 캐고 짓는 대신, 재 본 수입에서 사람이 군대에 쓸 만큼을
 * 다달이 받아 병력·포탑으로 바꾸고, 쉬는 병력은 가까운 괴물에게 보낸다. 전투는 진짜 규칙 그대로.
 * 재 본 수입: 본진 분당 약 600, 확장 약 530. 일꾼·보급고·건물·실수로 새는 것을 빼고 군대에는 약 60% 를 쓴다고 본다
 */
export interface Economy {
  /** 확장 사령부가 다 도는 시각 (초). null 이면 본진만 */
  readonly expandAt: number | null;
  /** 군대에 쓰는 돈 중 포탑 비율 */
  readonly turretShare: number;
}

const MAIN_ARMY_PER_MINUTE = 360;
const EXPANSION_ARMY_PER_MINUTE = 320;
/** 정제소 하나가 군대·업그레이드에 대는 가스 (분당) */
const GAS_PER_MINUTE = 80;
const ARMY_AT_FIRST_WAVE = 8;
/** 건물에서 이만큼 안에 들어온 괴물만 쫓는다 (구멍 밖까지 쫓아 나가 넓은 데서 싸우지 않게) */
const CHASE = 6;
/** 포탑 자리: 본진 뒷문 안쪽·앞마당으로 이어진 입구, 앞마당 북쪽·동쪽 구멍 안쪽 (2026-12-22 새 2맵) */
const MAIN_TURRETS = [[11, 28], [19, 31], [19, 35], [6, 28], [17, 29], [17, 35], [13, 28], [19, 33], [4, 29], [15, 29], [19, 37], [15, 33]] as const;
const EXPANSION_TURRETS = [[30, 28], [35, 28], [42, 35], [42, 40], [33, 30], [40, 37]] as const;
const MAIN_POST = { x: 18, y: 33 };
/** 이보다 동쪽이면 앞마당 쪽 (본진과 앞마당 사이 숲띠) */
const MAP_MIDDLE = 22;
const EXPANSION_POST = { x: 36, y: 34 };
const EXPANSION_CENTER = { x: 30, y: 40 };

export interface DefenseResult {
  readonly survived: boolean;
  readonly seconds: number;
  readonly buildingsLost: number;
  readonly unitsLost: number;
  readonly armyLeft: number;
}

function put(w: World, kind: BuildingKind, x: number, y: number): Building {
  const b = createBuilding(w.nextId++, kind, { x, y });
  b.complete = true;
  b.progress = 1;
  b.hp = b.maxHp;
  addBuilding(w, b);
  return b;
}

/** 지키는 자리: 구멍 안쪽. 앞마당이 없으면 뒷문과 앞마당으로 이어진 입구, 있으면 뒷문과 앞마당 구멍 둘 */
const MAIN_GUARD = [{ x: 10, y: 30 }, { x: 19, y: 34 }] as const;
const FULL_GUARD = [{ x: 10, y: 30 }, { x: 33, y: 30 }, { x: 41, y: 38 }] as const;

/** 본진과 앞마당은 붙어 있어 한 기지처럼 지킨다: 쉬는 병력은 구멍 안쪽에 서 있다가 기지 안으로 들어온 괴물을 친다 */
function rally(w: World, expansionAlive: boolean): void {
  const threats = w.creatures.filter((c) => !c.retreating && w.buildings.some((b) => distanceToBuilding(b, c.x, c.y) <= CHASE));
  for (const u of w.units) {
    if (u.order.type !== 'idle' || u.engageId !== null) continue;
    const posts = expansionAlive ? FULL_GUARD : MAIN_GUARD;
    const near = threats
      .map((c) => ({ c, d: Math.hypot(c.x - u.x, c.y - u.y) }))
      .sort((p, q) => p.d - q.d)[0];
    const to = near ? { x: Math.round(near.c.x), y: Math.round(near.c.y) } : posts[u.id % posts.length]!;
    if (Math.hypot(to.x - u.x, to.y - u.y) > 3) commandAttackMove(w, [u.id], to);
  }
}

export function simulateDefense(economy: Economy, seed: number, plan: WavePlan = STAGE2_WAVES): DefenseResult {
  const w = createWorld(parseMap(MAP2_ROWS), seed, null, false);
  startWaves(w, plan);
  // 첫 공격 30초 전부터 본다 (그 앞은 아무 일도 없음)
  w.tick = (plan.firstSeconds - 30) * TICKS_PER_SECOND;
  put(w, 'commandCenter', 7, 33);
  for (const [k, x, y] of [['barracks', 12, 38], ['barracks', 16, 38], ['supplyDepot', 7, 38], ['supplyDepot', 9, 40], ['infantryLab', 12, 42]] as const) put(w, k, x, y);
  let army = 0;
  let gas = 0;
  let turrets = 0;
  let spentUpgrades = 0;
  const add = (kind: TrainableKind, atExpansion: boolean): void => {
    const p = atExpansion ? EXPANSION_POST : MAIN_POST;
    w.units.push(createTrainedUnit(w.nextId++, kind, { x: p.x + (w.nextId % 4), y: p.y + (w.nextId % 3) }));
  };
  put(w, 'turret', ...MAIN_TURRETS[0]);
  put(w, 'turret', ...MAIN_TURRETS[1]);
  turrets = 2;
  for (let i = 0; i < ARMY_AT_FIRST_WAVE; i++) add('rifleman', false);

  let trained = 0;
  while (w.outcome === 'playing' && elapsedSeconds(w) < plan.surviveSeconds) {
    for (let t = 0; t < TICKS_PER_SECOND; t++) stepWorld(w);
    const now = elapsedSeconds(w);
    const mainAlive = w.buildings.some((b) => b.kind === 'commandCenter' && b.x < MAP_MIDDLE);
    // 본진 사령부를 잃으면 뚫린 것으로 본다 (12/23 전에는 본진 안 지휘관이 죽으면 패배였다)
    if (!mainAlive) break;
    if (economy.expandAt !== null && Math.abs(now - economy.expandAt) < 0.5) {
      put(w, 'commandCenter', EXPANSION_CENTER.x, EXPANSION_CENTER.y);
      put(w, 'turret', ...EXPANSION_TURRETS[0]);
    }
    const expansionAlive = w.buildings.some((b) => b.kind === 'commandCenter' && b.x >= MAP_MIDDLE);
    // 확장에 쓴 돈만큼 그 앞 2분은 군대가 덜 는다
    const saving = economy.expandAt !== null && now > economy.expandAt - 120 && now < economy.expandAt ? 0.4 : 1;
    army += ((mainAlive ? MAIN_ARMY_PER_MINUTE * saving : 0) + (expansionAlive ? EXPANSION_ARMY_PER_MINUTE : 0)) / 60;
    gas += ((mainAlive ? GAS_PER_MINUTE : 0) + (expansionAlive ? GAS_PER_MINUTE : 0)) / 60;
    // 업그레이드: 공격·방어를 번갈아 (가스 절반쯤)
    const level = Math.floor(spentUpgrades / 2);
    const cost = [100, 175, 250][level];
    if (cost !== undefined && gas >= cost && army >= cost) {
      gas -= cost;
      army -= cost;
      if (spentUpgrades % 2 === 0) w.upgrades.player.infantryAttack = level + 1;
      else w.upgrades.player.infantryArmor = level + 1;
      spentUpgrades += 1;
    }
    const spots = [...MAIN_TURRETS, ...(expansionAlive ? EXPANSION_TURRETS : [])];
    while (army >= 100) {
      const wantTurret = turrets < spots.length && turrets * 100 < economy.turretShare * (trained * 55 + turrets * 100);
      const spot = wantTurret ? spots.find(([x, y]) => !w.buildings.some((b) => b.x === x && b.y === y)) : undefined;
      if (spot) {
        put(w, 'turret', spot[0], spot[1]);
        turrets += 1;
        army -= 100;
        continue;
      }
      const kind: TrainableKind = gas >= 60 && trained % 4 === 3 ? (trained % 8 === 3 ? 'medic' : 'flamer') : trained % 5 === 0 ? 'assault' : 'rifleman';
      add(kind, expansionAlive && trained % 3 === 0);
      if (kind === 'medic' || kind === 'flamer') gas -= 25;
      army -= kind === 'rifleman' || kind === 'medic' ? 50 : 75;
      trained += 1;
    }
    rally(w, expansionAlive);
  }
  return {
    survived: w.outcome !== 'defeat' && w.buildings.some((b) => b.kind === 'commandCenter' && b.x < MAP_MIDDLE),
    seconds: Math.round(elapsedSeconds(w)),
    buildingsLost: w.stats.buildingsLost,
    unitsLost: w.stats.unitsLost,
    armyLeft: w.units.length,
  };
}
