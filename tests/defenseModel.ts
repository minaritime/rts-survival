import { STAGE2_WAVES, type WavePlan } from '../src/data/monsters.ts';
import { TICKS_PER_SECOND } from '../src/data/constants.ts';
import type { BuildingKind } from '../src/data/buildings.ts';
import type { TrainableKind } from '../src/data/units.ts';
import { MAP2_ROWS } from '../src/maps/map2.ts';
import { MAP4_ROWS } from '../src/maps/map4.ts';
import { MAP5_ROWS } from '../src/maps/map5.ts';
import { MAP8_ROWS } from '../src/maps/map8.ts';
import { MAP9_ROWS } from '../src/maps/map9.ts';
import { MAP12_ROWS } from '../src/maps/map12.ts';
import { enableFlood } from '../src/sim/flood.ts';
import { enableCold } from '../src/sim/cold.ts';
import { enableNight } from '../src/sim/night.ts';
import { enableMeteors } from '../src/sim/meteor.ts';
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
type Spot = readonly [number, number];
type Post = { readonly x: number; readonly y: number };

/** 지도마다 다른 자리 (12/24 4맵을 재려고 나눔) */
export interface DefenseLayout {
  readonly rows: readonly string[];
  readonly mainCenter: Post;
  readonly mainBuildings: readonly (readonly [BuildingKind, number, number])[];
  /** 포탑 자리: 앞의 둘은 처음부터 */
  readonly mainTurrets: readonly Spot[];
  readonly expansionTurrets: readonly Spot[];
  readonly mainPost: Post;
  readonly expansionPost: Post;
  readonly expansionCenter: Post;
  /** 이보다 동쪽이면 앞마당 쪽 (본진과 앞마당 사이 숲띠). northExpansion 이면 이보다 북쪽이 앞마당 */
  readonly middle: number;
  /** 앞마당이 본진 북쪽 (8맵) */
  readonly northExpansion?: boolean;
  /** 앞마당이 본진 남쪽 (9맵): 이보다 남쪽이 앞마당 */
  readonly southExpansion?: boolean;
  /** 밤 (8맵) */
  readonly night?: boolean;
  /** 지키는 자리: 구멍 안쪽. 앞마당이 없으면 뒷문과 앞마당으로 이어진 입구, 있으면 기지의 구멍 전부 */
  readonly mainGuard: readonly Post[];
  readonly fullGuard: readonly Post[];
  /** 물 차오름 (4맵) */
  readonly flood?: boolean;
  /** 혹한 (5맵): 지키는 자리마다 발전기(따뜻한 곳)를 둔다 */
  readonly cold?: boolean;
  /** 대공포 자리 (5맵, 비행형이 나오기 한 번 전부터 산다). 앞마당 것은 앞마당을 먹은 뒤 */
  readonly mainAa?: readonly Spot[];
  readonly expansionAa?: readonly Spot[];
  /** 앞마당을 먹을 때 같이 짓는 건물 (5맵 앞마당 북문 발전기) */
  readonly expansionBuildings?: readonly (readonly [BuildingKind, number, number])[];
  /** 운석 (12맵) */
  readonly meteor?: boolean;
}

/** 2026-12-22 새 2맵: 본진 뒷문 안쪽·앞마당으로 이어진 입구, 앞마당 북쪽·동쪽 구멍 안쪽 */
export const MAP2_LAYOUT: DefenseLayout = {
  rows: MAP2_ROWS,
  mainCenter: { x: 7, y: 33 },
  mainBuildings: [['barracks', 12, 38], ['barracks', 16, 38], ['supplyDepot', 7, 38], ['supplyDepot', 9, 40], ['infantryLab', 12, 42]],
  mainTurrets: [[11, 28], [19, 31], [19, 35], [6, 28], [17, 29], [17, 35], [13, 28], [19, 33], [4, 29], [15, 29], [19, 37], [15, 33]],
  expansionTurrets: [[30, 28], [35, 28], [42, 35], [42, 40], [33, 30], [40, 37]],
  mainPost: { x: 18, y: 33 },
  expansionPost: { x: 36, y: 34 },
  expansionCenter: { x: 30, y: 40 },
  middle: 22,
  mainGuard: [{ x: 10, y: 30 }, { x: 19, y: 34 }],
  fullGuard: [{ x: 10, y: 30 }, { x: 33, y: 30 }, { x: 41, y: 38 }],
};

/** 4맵 호숫가 (12/24): 본진 뒷문 x8~9, 앞마당 북문 x33~35, 동문 y38~40. 본진과 앞마당 사이는 y36~41 로 열림 */
export const MAP4_LAYOUT: DefenseLayout = {
  rows: MAP4_ROWS,
  mainCenter: { x: 6, y: 36 },
  mainBuildings: [['barracks', 12, 39], ['barracks', 16, 39], ['supplyDepot', 11, 44], ['supplyDepot', 14, 44], ['infantryLab', 16, 43]],
  mainTurrets: [[10, 33], [19, 36], [19, 39], [12, 33], [17, 36], [4, 42], [14, 33], [6, 33], [15, 33], [15, 36]],
  expansionTurrets: [[32, 33], [36, 33], [43, 37], [43, 40], [34, 35], [41, 38]],
  mainPost: { x: 18, y: 38 },
  expansionPost: { x: 34, y: 37 },
  expansionCenter: { x: 30, y: 41 },
  middle: 22,
  mainGuard: [{ x: 9, y: 34 }, { x: 20, y: 38 }],
  // 뒷문에는 서쪽 괴물과 물이 찬 동안 돌아오는 북쪽 괴물이 같이 오므로 두 몫을 둔다
  fullGuard: [{ x: 9, y: 34 }, { x: 10, y: 34 }, { x: 34, y: 34 }, { x: 43, y: 39 }],
  flood: true,
};

/**
 * 5맵 설원 (12/24): 본진 북문 x31~32, 서문 x18~19 y36~38 (안쪽은 미네랄 옆 한 칸 길 x20), 앞마당 북문 x55~57. 본진과 앞마당은 y41~46 으로 이어짐.
 * 발전기를 북문·서문·앞마당 쪽 이음목 곁에 두어 지키는 병력이 혹한에 얼지 않게 한다 (발전기 값은 따로 빼지 않음)
 */
export const MAP5_LAYOUT: DefenseLayout = {
  rows: MAP5_ROWS,
  mainCenter: { x: 25, y: 38 },
  mainBuildings: [
    ['barracks', 28, 43], ['barracks', 34, 43], ['supplyDepot', 40, 44], ['supplyDepot', 42, 44], ['infantryLab', 38, 40],
    ['generator', 22, 33], ['generator', 33, 33], ['generator', 42, 42],
  ],
  mainTurrets: [[29, 33], [20, 43], [35, 33], [20, 33], [31, 35], [22, 45], [26, 33], [37, 35]],
  expansionTurrets: [[53, 33], [57, 35], [49, 41], [52, 35]],
  mainPost: { x: 34, y: 40 },
  expansionPost: { x: 54, y: 36 },
  expansionCenter: { x: 57, y: 38 },
  middle: 46,
  mainGuard: [{ x: 31, y: 34 }, { x: 20, y: 35 }, { x: 44, y: 43 }],
  fullGuard: [{ x: 31, y: 34 }, { x: 20, y: 35 }, { x: 56, y: 34 }],
  cold: true,
  mainAa: [[29, 36], [36, 37], [31, 44], [44, 40]],
  expansionAa: [[53, 41], [59, 44]],
  expansionBuildings: [['generator', 59, 33]],
};

/**
 * 8맵 산악 (12/26): 본진 길목 셋(북 x31~32 y28~29, 서 y37~38, 동 y37~38), 앞마당은 본진 북쪽 골짜기(길목 북·서·동).
 * 앞마당 북쪽 길목 바로 안은 미네랄 줄(y15)이라 괴물이 x26·x37 로 돌아 들어온다
 */
export const MAP8_LAYOUT: DefenseLayout = {
  rows: MAP8_ROWS,
  mainCenter: { x: 30, y: 41 },
  mainBuildings: [['barracks', 21, 42], ['barracks', 38, 42], ['supplyDepot', 24, 44], ['supplyDepot', 35, 44], ['infantryLab', 34, 38]],
  mainTurrets: [[29, 31], [33, 31], [21, 35], [41, 35], [21, 39], [41, 39], [26, 31], [36, 31], [23, 37], [39, 37]],
  expansionTurrets: [[21, 18], [41, 18], [25, 14], [37, 14], [21, 23], [41, 23]],
  mainPost: { x: 30, y: 34 },
  expansionPost: { x: 27, y: 22 },
  expansionCenter: { x: 30, y: 18 },
  middle: 28,
  northExpansion: true,
  mainGuard: [{ x: 31, y: 30 }, { x: 21, y: 37 }, { x: 42, y: 37 }],
  fullGuard: [{ x: 31, y: 14 }, { x: 21, y: 20 }, { x: 42, y: 20 }, { x: 21, y: 37 }, { x: 42, y: 37 }],
  night: true,
  mainAa: [[27, 35], [35, 35], [25, 40], [37, 40]],
  expansionAa: [[26, 21], [36, 21]],
};

/**
 * 9맵 빙하 (12/26): 본진으로 드는 길은 동쪽 얼음 절벽 틈(y24~26)·북쪽 틈(x8~10, 먼 확장 쪽)·남쪽 틈(x12~14, 앞마당 쪽).
 * 앞마당은 본진 남쪽, 앞마당을 먹으면 남쪽 틈 대신 앞마당의 동쪽 틈(y42~44)을 지킨다. 혹한이라 지키는 자리마다 발전기, 밤도 있음
 */
export const MAP9_LAYOUT: DefenseLayout = {
  rows: MAP9_ROWS,
  mainCenter: { x: 4, y: 23 },
  mainBuildings: [
    ['barracks', 4, 27], ['barracks', 4, 31], ['supplyDepot', 16, 18], ['supplyDepot', 16, 20], ['infantryLab', 3, 17],
    ['generator', 17, 24], ['generator', 12, 19], ['generator', 9, 31],
  ],
  mainTurrets: [[19, 21], [19, 28], [5, 16], [12, 16], [10, 33], [15, 33], [17, 21], [17, 28]],
  expansionTurrets: [[19, 40], [19, 45], [17, 40], [17, 45]],
  mainPost: { x: 12, y: 27 },
  expansionPost: { x: 15, y: 42 },
  expansionCenter: { x: 4, y: 41 },
  middle: 35,
  southExpansion: true,
  mainGuard: [{ x: 19, y: 25 }, { x: 9, y: 17 }, { x: 13, y: 34 }],
  fullGuard: [{ x: 19, y: 25 }, { x: 9, y: 17 }, { x: 19, y: 43 }],
  cold: true,
  night: true,
  mainAa: [[14, 24], [8, 21], [14, 29], [6, 19]],
  expansionAa: [[14, 38], [8, 38]],
  expansionBuildings: [['generator', 15, 44]],
};

/**
 * 12맵 폐광 (12/27): 본진은 가운데 굴, 서·동 곁방에서 3칸 굴 입구(x19 / x44, y17~19)로 들어온다.
 * 앞마당은 본진 남쪽 4칸 굴 아래. 앞마당을 먹으면 남쪽 굴 대신 앞마당 서·동 입구(y43~45)를 지킨다. 밤 + 운석
 */
export const MAP12_LAYOUT: DefenseLayout = {
  rows: MAP12_ROWS,
  mainCenter: { x: 30, y: 17 },
  mainBuildings: [
    ['barracks', 28, 24], ['barracks', 33, 24], ['supplyDepot', 23, 24], ['supplyDepot', 39, 24], ['infantryLab', 24, 26],
    ['generator', 37, 26],
  ],
  mainTurrets: [[22, 20], [40, 20], [22, 22], [40, 22], [28, 28], [35, 28], [24, 18], [38, 18]],
  expansionTurrets: [[22, 42], [40, 42], [24, 44], [38, 44]],
  mainPost: { x: 31, y: 22 },
  expansionPost: { x: 27, y: 43 },
  expansionCenter: { x: 30, y: 40 },
  middle: 33,
  southExpansion: true,
  mainGuard: [{ x: 21, y: 18 }, { x: 42, y: 18 }, { x: 31, y: 28 }],
  fullGuard: [{ x: 21, y: 18 }, { x: 42, y: 18 }, { x: 23, y: 44 }, { x: 40, y: 44 }],
  night: true,
  meteor: true,
  mainAa: [[27, 18], [35, 18], [29, 21], [34, 21]],
  expansionAa: [[26, 42], [36, 42]],
  expansionBuildings: [['generator', 34, 44]],
};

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

/** 본진과 앞마당은 붙어 있어 한 기지처럼 지킨다: 쉬는 병력은 구멍 안쪽에 서 있다가 기지 안으로 들어온 괴물을 친다 */
function rally(w: World, layout: DefenseLayout, expansionAlive: boolean): void {
  const threats = w.creatures.filter((c) => !c.retreating && w.buildings.some((b) => distanceToBuilding(b, c.x, c.y) <= CHASE));
  for (const u of w.units) {
    if (u.order.type !== 'idle' || u.engageId !== null) continue;
    const posts = expansionAlive ? layout.fullGuard : layout.mainGuard;
    const near = threats
      .map((c) => ({ c, d: Math.hypot(c.x - u.x, c.y - u.y) }))
      .sort((p, q) => p.d - q.d)[0];
    const to = near ? { x: Math.round(near.c.x), y: Math.round(near.c.y) } : posts[u.id % posts.length]!;
    if (Math.hypot(to.x - u.x, to.y - u.y) > 3) commandAttackMove(w, [u.id], to);
  }
}

export function simulateDefense(economy: Economy, seed: number, plan: WavePlan = STAGE2_WAVES, layout: DefenseLayout = MAP2_LAYOUT): DefenseResult {
  const w = createWorld(parseMap(layout.rows), seed, null, false);
  startWaves(w, plan);
  if (layout.flood) enableFlood(w);
  if (layout.cold) enableCold(w);
  if (layout.night) enableNight(w);
  if (layout.meteor) enableMeteors(w);
  const atExpansion = (b: Building): boolean =>
    layout.northExpansion ? b.y < layout.middle : layout.southExpansion ? b.y > layout.middle : b.x >= layout.middle;
  const MAIN_TURRETS = layout.mainTurrets;
  const EXPANSION_TURRETS = layout.expansionTurrets;
    // 첫 공격 30초 전부터 본다 (그 앞은 아무 일도 없음)
  w.tick = (plan.firstSeconds - 30) * TICKS_PER_SECOND;
  put(w, 'commandCenter', layout.mainCenter.x, layout.mainCenter.y);
  for (const [k, x, y] of layout.mainBuildings) put(w, k, x, y);
  let army = 0;
  let gas = 0;
  let turrets = 0;
  let aaGuns = 0;
  let spentUpgrades = 0;
  const add = (kind: TrainableKind, atExpansion: boolean): void => {
    const p = atExpansion ? layout.expansionPost : layout.mainPost;
    w.units.push(createTrainedUnit(w.nextId++, kind, { x: p.x + (w.nextId % 4), y: p.y + (w.nextId % 3) }));
  };
  put(w, 'turret', ...MAIN_TURRETS[0]!);
  put(w, 'turret', ...MAIN_TURRETS[1]!);
  turrets = 2;
  for (let i = 0; i < ARMY_AT_FIRST_WAVE; i++) add('rifleman', false);

  let trained = 0;
  while (w.outcome === 'playing' && elapsedSeconds(w) < (plan.surviveSeconds ?? Infinity)) {
    for (let t = 0; t < TICKS_PER_SECOND; t++) stepWorld(w);
    const now = elapsedSeconds(w);
    const mainAlive = w.buildings.some((b) => b.kind === 'commandCenter' && !atExpansion(b));
    // 본진 사령부를 잃으면 뚫린 것으로 본다 (12/23 전에는 본진 안 지휘관이 죽으면 패배였다)
    if (!mainAlive) break;
    if (economy.expandAt !== null && Math.abs(now - economy.expandAt) < 0.5) {
      put(w, 'commandCenter', layout.expansionCenter.x, layout.expansionCenter.y);
      put(w, 'turret', ...EXPANSION_TURRETS[0]!);
      for (const [k, x, y] of layout.expansionBuildings ?? []) put(w, k, x, y);
    }
    const expansionAlive = w.buildings.some((b) => b.kind === 'commandCenter' && atExpansion(b));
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
    const aaSpots = [...(layout.mainAa ?? []), ...(expansionAlive ? (layout.expansionAa ?? []) : [])];
    // 비행형이 나오기 한 번 전부터: 포탑 둘에 대공포 하나꼴
    const flyersSoon = plan.flyerFromWave !== null && w.waves.number >= plan.flyerFromWave - 1;
    const free = (list: readonly Spot[]): Spot | undefined => list.find(([x, y]) => !w.buildings.some((b) => b.x === x && b.y === y));
    while (army >= 100) {
      const aaSpot = flyersSoon && aaGuns * 2 < turrets ? free(aaSpots) : undefined;
      if (aaSpot && turrets * 100 + aaGuns * 100 < economy.turretShare * (trained * 55 + turrets * 100 + aaGuns * 100) + 100) {
        put(w, 'aaGun', aaSpot[0], aaSpot[1]);
        aaGuns += 1;
        army -= 100;
        continue;
      }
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
    rally(w, layout, expansionAlive);
  }
  return {
    survived: w.outcome !== 'defeat' && w.buildings.some((b) => b.kind === 'commandCenter' && !atExpansion(b)),
    seconds: Math.round(elapsedSeconds(w)),
    buildingsLost: w.stats.buildingsLost,
    unitsLost: w.stats.unitsLost,
    armyLeft: w.units.length,
  };
}
