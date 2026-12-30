import { BUILD_CANCEL_REFUND, BUILDINGS, type BuildingKind } from '../../data/buildings.ts';
import { batchSupply, HEAL, UNITS, PRODUCTION_QUEUE_MAX, SIEGE_SHIFT_SECONDS, type TrainableKind } from '../../data/units.ts';
import {
  commandCancelBuild,
  commandCancelTrain,
  commandHold,
  commandStop,
  commandTrain,
  missingRequirement,
  missingUnitRequirement,
  uniqueTaken,
} from '../../sim/commands.ts';
import { ARMOR_NAME, SIEGE_ATTACK, UNIT_ARMOR, UNIT_ATTACK } from '../../data/combat.ts';
import { canBuild, type Building, type Unit } from '../../sim/entities.ts';
import { commandSiege } from '../../sim/systems/siege.ts';
import { commandUnload } from '../../sim/systems/bunker.ts';
import type { World } from '../../sim/world.ts';
import { iconKey } from '../assets.ts';
import { buildingRole, type SelectionText } from './describe.ts';
import { COMMAND_HOTKEYS } from './layout.ts';
import { costLine, researchButtons, shortLine } from './researchButtons.ts';
import { costOf } from '../../sim/cost.ts';
import type { UpgradeSymbol } from './upgradeSymbol.ts';

/**
 * 고른 것에 맞는 명령 버튼 목록 (그리기는 commandCard.ts).
 */

/** 짓는 유닛의 건물 버튼 쪽: 기본 / 고급 (T 로 오감. 칸이 모자라 나눔, 2026-12-21) */
export type BuildPage = 'basic' | 'advanced';

/** 명령 버튼이 쓰는 것: 게임 상태 + 화면 쪽 동작(건물 자리 고르기 시작) */
export interface CommandContext {
  readonly world: World;
  readonly selected: ReadonlySet<number>;
  readonly startPlacement: (kind: BuildingKind) => void;
  /** 공격 대상 고르기 시작 (다음 왼쪽 클릭) */
  readonly startAttack: () => void;
  /** 다른 명령을 고르면 공격 대상 고르기를 푼다 */
  readonly cancelAttack: () => void;
  /** 건물 버튼 쪽 바꾸기 */
  readonly setPage: (page: BuildPage) => void;
  /** Shift 를 누른 채면 지금 일 뒤에 예약 */
  readonly queue: boolean;
}

/**
 * 명령 버튼 하나. 자리(줄, 칸)가 곧 단축키 (QWERT / ASDFG / ZXCVB).
 * 그림은 아이콘(건물·유닛, art/tools/make-icons.mjs) 또는 기호(정지·취소). 글자는 말풍선에만 (사용자 요청 11/24)
 */
export interface CommandButton {
  readonly row: number;
  readonly col: number;
  readonly icon?: string;
  readonly symbol?: CommandSymbol;
  /** 연구 버튼: 이미 마친 단계 (기호 아래 점으로) */
  readonly level?: number;
  /** 연구 버튼: 모두 몇 단계인지 (점 수, 없으면 3) */
  readonly levels?: number;
  /** false 면 흐리게 (미네랄이 모자라도 자리 고르기는 시작함: 스타처럼 놓을 때 막힘) */
  readonly enabled: boolean;
  /** 마우스를 올리면 버튼 위 말풍선 */
  readonly tooltip: SelectionText;
  /** 자리 글자(QWERT…) 대신 쓸 단축키. 예: 위치 지키기 H (스타식) */
  readonly hotkey?: string;
  run(ctx: CommandContext): void;
}

export type CommandSymbol = 'stop' | 'cancel' | 'attack' | 'hold' | 'more' | 'back' | 'unload' | UpgradeSymbol;

export const hotkeyOf = (row: number, col: number): string => COMMAND_HOTKEYS[row]![col]!;

/** 자리 글자가 아닌 단축키 목록 (CommandButton.hotkey 에 쓰는 글자를 여기에도 넣을 것) */
export const CUSTOM_HOTKEYS: readonly string[] = ['H'];

/**
 * 일꾼의 건물 버튼 자리.
 * 윗줄(WER) = 벽과 포탑, 아랫줄(CVB) = 기지 건물. 가운뎃줄은 유닛 명령(A 공격, S 정지)
 */
const BUILD_BUTTONS: readonly { readonly row: number; readonly col: number; readonly kind: BuildingKind }[] = [
  { row: 0, col: 1, kind: 'barricade' },
  { row: 0, col: 2, kind: 'scrapTurret' },
  { row: 0, col: 3, kind: 'turret' },
  { row: 2, col: 2, kind: 'commandCenter' },
  { row: 2, col: 3, kind: 'supplyDepot' },
  { row: 2, col: 4, kind: 'barracks' },
  { row: 2, col: 1, kind: 'infantryLab' },
  // 가스 분출구가 있는 맵에서만 보인다 (기획.md 10장: 2맵부터)
  { row: 2, col: 0, kind: 'refinery' },
];

/** 고급 건물 쪽 (가스가 나오는 맵부터 열림) */
const ADVANCED_BUTTONS: typeof BUILD_BUTTONS = [
  { row: 0, col: 0, kind: 'reinforcedWall' },
  { row: 0, col: 1, kind: 'bunker' },
  { row: 0, col: 2, kind: 'factory' },
  { row: 0, col: 3, kind: 'vehicleLab' },
  { row: 2, col: 0, kind: 'scoutTower' },
  { row: 2, col: 1, kind: 'generator' },
  { row: 2, col: 2, kind: 'aaGun' },
  { row: 2, col: 3, kind: 'airfield' },
  // 결정 단계 (9맵부터): 채굴기 B, 고등 연구소 F. 채굴기는 결정 광맥이 있는 맵에서만 보인다
  { row: 2, col: 4, kind: 'crystalExtractor' },
  { row: 1, col: 3, kind: 'advancedLab' },
];

/** 침략 모드 사냥꾼의 건물 (쪽 하나): 둥지 C, 영양 주머니 V, 진화 굴 B, 횃대 X */
const INVADER_BUILD_BUTTONS: typeof BUILD_BUTTONS = [
  { row: 2, col: 2, kind: 'nest' },
  { row: 2, col: 3, kind: 'sac' },
  { row: 2, col: 4, kind: 'den' },
  { row: 2, col: 1, kind: 'roost' },
];

function pageButton(to: BuildPage): CommandButton {
  const title = to === 'advanced' ? '고급 건물 (T)' : '기본 건물 (T)';
  const names = (to === 'advanced' ? ADVANCED_BUTTONS : BUILD_BUTTONS).map((b) => BUILDINGS[b.kind].name).join(', ');
  return {
    row: 0,
    col: 4,
    symbol: to === 'advanced' ? 'more' : 'back',
    enabled: true,
    tooltip: { title, status: names },
    run: (ctx) => ctx.setPage(to),
  };
}

/** 건물이 뽑는 유닛의 버튼 자리 (스타처럼 일꾼 S, 소총병 A, 돌격병 D) */
const TRAIN_BUTTONS: Readonly<Record<TrainableKind, { readonly row: number; readonly col: number }>> = {
  worker: { row: 1, col: 1 },
  rifleman: { row: 1, col: 0 },
  assault: { row: 1, col: 2 },
  flamer: { row: 1, col: 3 },
  medic: { row: 1, col: 4 },
  scout: { row: 1, col: 0 },
  tank: { row: 1, col: 1 },
  fighter: { row: 1, col: 0 },
  bomber: { row: 1, col: 1 },
  walker: { row: 1, col: 2 },
  titan: { row: 1, col: 3 },
  // 침략 모드 둥지: 떼거리 A, 사냥꾼 S, 돌진형 D, 침 뱉기 F, 자폭형 G, 비행형 Q
  brood: { row: 1, col: 0 },
  hunter: { row: 1, col: 1 },
  ram: { row: 1, col: 2 },
  spewer: { row: 1, col: 3 },
  burster: { row: 1, col: 4 },
  glider: { row: 0, col: 0 },
};

const UNIT_ROLE: Readonly<Record<TrainableKind, string>> = {
  worker: '미네랄을 캐서 사령부로 나르고, 건물을 짓습니다',
  rifleman: `기본 보병. 공격 ${UNIT_ATTACK.rifleman.damage}, 사거리 ${UNIT_ATTACK.rifleman.range}`,
  assault: `근접 탱커. 체력 ${UNITS.assault.maxHp}, 공격 ${UNIT_ATTACK.assault.damage}, 붙어서 싸웁니다`,
  flamer: `가까이 불을 뿜어 곁의 적까지 태웁니다. 공격 ${UNIT_ATTACK.flamer.damage} 대경장(떼거리·경장에 1.5배), 사거리 ${UNIT_ATTACK.flamer.range}`,
  medic: `곁의 다친 아군을 초당 ${HEAL.perSecond} 고칩니다 (사거리 ${HEAL.range}). 공격은 못 합니다`,
  scout: `가장 빠르고 멀리 보는 경차. 공격 ${UNIT_ATTACK.scout.damage}, 사거리 ${UNIT_ATTACK.scout.range}`,
  tank: `공격 ${UNIT_ATTACK.tank.damage} 대중장(중장·건물에 1.5배), 사거리 ${UNIT_ATTACK.tank.range}\n땅에 고정하면 공격 ${SIEGE_ATTACK.damage} 범위, 사거리 ${SIEGE_ATTACK.range}`,
  fighter: `나는 것만 쏘는 비행 유닛. 공격 ${UNIT_ATTACK.fighter.damage}, 사거리 ${UNIT_ATTACK.fighter.range}\n폭풍에는 내려앉습니다`,
  bomber: `땅만 범위로 폭격하는 비행 유닛. 공격 ${UNIT_ATTACK.bomber.damage}, 사거리 ${UNIT_ATTACK.bomber.range}, ${UNIT_ATTACK.bomber.cooldown}초마다\n폭풍에는 내려앉습니다`,
  walker: `중장 보행 병기. 공격 ${UNIT_ATTACK.walker.damage} 대중장(중장·건물에 1.5배), 사거리 ${UNIT_ATTACK.walker.range}, 땅과 공중 모두`,
  titan: `최종 병기. 공격 ${UNIT_ATTACK.titan.damage} 범위, 사거리 ${UNIT_ATTACK.titan.range}, 땅만\n한 번에 한 기만 둘 수 있습니다`,
  hunter: `들짐승을 잡아 고기를 둥지로 나르고, 괴물 건물을 짓습니다. 공격 ${UNIT_ATTACK.hunter.damage}`,
  brood: `한 번에 둘씩 나오는 싸고 빠른 떼. 공격 ${UNIT_ATTACK.brood.damage}, 붙어서 싸웁니다`,
  ram: `단단한 돌격 괴물. 체력 ${UNITS.ram.maxHp}, 공격 ${UNIT_ATTACK.ram.damage}, 건물에 ${UNIT_ATTACK.ram.buildingFactor}배`,
  spewer: `멀리서 산을 뱉습니다. 공격 ${UNIT_ATTACK.spewer.damage}, 사거리 ${UNIT_ATTACK.spewer.range}`,
  burster: `적에게 닿으면 터져 둘레를 함께 부수고 죽습니다. 공격 ${UNIT_ATTACK.burster.damage} 범위`,
  glider: `벽을 넘어 날아갑니다. 공격 ${UNIT_ATTACK.glider.damage}, 사거리 ${UNIT_ATTACK.glider.range}, 땅만\n대공포와 소총병에게 맞습니다`,
};

const ATTACK: CommandButton = {
  row: 1,
  col: 0,
  symbol: 'attack',
  enabled: true,
  tooltip: {
    title: '공격 (A)',
    status: '괴물을 누르면 그 괴물을 공격합니다\n땅을 누르면 가는 길에 만나는 괴물과 싸우며 이동합니다\n내 건물을 누르면 그 건물을 부숩니다',
  },
  run: (ctx) => ctx.startAttack(),
};

const STOP: CommandButton = {
  row: 1,
  col: 1,
  symbol: 'stop',
  enabled: true,
  tooltip: { title: '정지 (S)', status: '하던 일을 멈춥니다' },
  run: (ctx) => commandStop(ctx.world, [...ctx.selected]),
};

function buildButton(row: number, col: number, kind: BuildingKind, world: World): CommandButton {
  const spec = BUILDINGS[kind];
  const missing = missingRequirement(world, kind);
  const cost = costOf(spec);
  const short = shortLine(world, cost);
  const lines = [`${costLine(cost, world)}, 짓는 시간 ${spec.buildSeconds}초`, buildingRole(world, kind)];
  if (missing) lines.push(`${BUILDINGS[missing].name}가 있어야 지을 수 있습니다`);
  else if (short) lines.push(short);
  return {
    row,
    col,
    icon: iconKey(kind),
    enabled: missing === null && short === null,
    tooltip: { title: `${spec.name} (${hotkeyOf(row, col)})`, status: lines.join('\n') },
    run: (ctx) => {
      if (missingRequirement(ctx.world, kind) !== null) return;
      ctx.startPlacement(kind);
      ctx.setPage('basic');
    },
  };
}

function trainButton(kind: TrainableKind, buildings: readonly Building[], world: World): CommandButton {
  const spec = UNITS[kind];
  const { row, col } = TRAIN_BUTTONS[kind];
  const cost = costOf(spec);
  const short = shortLine(world, cost);
  const full = buildings.every((b) => b.trainQueue.length >= PRODUCTION_QUEUE_MAX);
  const missing = missingUnitRequirement(world, kind);
  const taken = uniqueTaken(world, kind);
  const lines = [`${costLine(cost, world)}, 만드는 시간 ${spec.trainSeconds}초, 보급 ${batchSupply(kind)}`, `${UNIT_ROLE[kind]}
장갑 ${ARMOR_NAME[UNIT_ARMOR[kind]]}`];
  if (missing) lines.push(`${BUILDINGS[missing].name}가 있어야 뽑을 수 있습니다`);
  else if (taken) lines.push('이미 한 기가 있습니다');
  else if (full) lines.push(`예약은 ${PRODUCTION_QUEUE_MAX}개까지입니다`);
  else if (short) lines.push(short);
  return {
    row,
    col,
    icon: iconKey(kind),
    enabled: missing === null && !taken && !full && short === null,
    tooltip: { title: `${spec.name} (${hotkeyOf(row, col)})`, status: lines.join('\n') },
    // 여러 건물을 골랐으면 줄이 가장 짧은 곳에 (스타처럼 나눠 뽑기)
    run: (ctx) => {
      const target = [...buildings].sort((a, b) => a.trainQueue.length - b.trainQueue.length)[0];
      if (target) commandTrain(ctx.world, target.id, kind);
    },
  };
}

function cancelButton(buildings: readonly Building[]): CommandButton {
  return {
    row: 2,
    col: 4,
    symbol: 'cancel',
    enabled: buildings.some((b) => b.trainQueue.length > 0),
    tooltip: { title: '취소 (B)', status: '마지막 예약을 취소하고 값을 돌려받습니다' },
    run: (ctx) => {
      const target = [...buildings].sort((a, b) => b.trainQueue.length - a.trainQueue.length)[0];
      if (target) commandCancelTrain(ctx.world, target.id);
    },
  };
}

const HOLD: CommandButton = {
  row: 1,
  col: 2,
  symbol: 'hold',
  enabled: true,
  hotkey: 'H',
  tooltip: { title: '위치 지키기 (H)', status: '그 자리에 서서 움직이지 않습니다\n사거리 안에 들어온 적만 공격합니다' },
  run: (ctx) => commandHold(ctx.world, [...ctx.selected], ctx.queue),
};

/** 전차 고정·풀기 (E). 하나라도 안 박힌 전차가 있으면 고정, 모두 박혔으면 풀기 */
function siegeButton(tanks: readonly Unit[]): CommandButton {
  const on = tanks.some((u) => !u.sieged);
  return {
    row: 0,
    col: 2,
    icon: iconKey(on ? 'tankSiege' : 'tank'),
    enabled: tanks.some((u) => u.shiftSeconds <= 0),
    tooltip: on
      ? {
          title: '땅에 고정 (E)',
          status: `${SIEGE_SHIFT_SECONDS}초 뒤 고정됩니다. 움직이지 못하는 대신 공격 ${SIEGE_ATTACK.damage} 범위, 사거리 ${SIEGE_ATTACK.range}\n보이는 적만 쏩니다`,
        }
      : { title: '고정 풀기 (E)', status: `${SIEGE_SHIFT_SECONDS}초 뒤 다시 움직일 수 있습니다` },
    run: (ctx) => commandSiege(ctx.world, tanks.map((u) => u.id), on),
  };
}

/** 벙커에서 모두 내리기 (D) */
function unloadButton(bunkers: readonly Building[]): CommandButton {
  return {
    row: 1,
    col: 2,
    symbol: 'unload',
    enabled: bunkers.some((b) => b.garrison.length > 0),
    tooltip: { title: '모두 내리기 (D)', status: '타고 있는 보병이 모두 밖으로 나옵니다' },
    run: (ctx) => {
      for (const b of bunkers) commandUnload(ctx.world, b.id);
    },
  };
}

/** 짓는 중인 건물 취소 (B). 여럿 골랐으면 모두 */
function cancelBuildButton(buildings: readonly Building[], world: World): CommandButton {
  const refund = buildings.reduce((sum, b) => sum + Math.floor(BUILDINGS[b.kind].mineral * BUILD_CANCEL_REFUND), 0);
  const refundGas = buildings.reduce((sum, b) => sum + Math.floor((BUILDINGS[b.kind].gas ?? 0) * BUILD_CANCEL_REFUND), 0);
  return {
    row: 2,
    col: 4,
    symbol: 'cancel',
    enabled: true,
    tooltip: { title: '짓기 취소 (B)', status: `짓기를 멈추고 ${costLine({ mineral: refund, gas: refundGas }, world)}을 돌려받습니다 (${Math.round(BUILD_CANCEL_REFUND * 100)}%)` },
    run: (ctx) => {
      for (const b of buildings) commandCancelBuild(ctx.world, b.id);
    },
  };
}

/**
 * 지금 고른 것에 맞는 명령들.
 * - 일꾼이 있으면: 정지 + 건물
 * - 다른 유닛만: 정지 (전차가 있으면 고정·풀기)
 * - 짓는 중인 내 건물: 짓기 취소
 * - 생산 건물만(첫 건물과 같은 종류, 다 지은 것): 유닛 + 취소
 */
export function commandsFor(world: World, selected: ReadonlySet<number>, page: BuildPage = 'basic'): readonly CommandButton[] {
  const units = world.units.filter((u) => selected.has(u.id) && u.hp > 0 && u.owner === 'player');
  if (units.some(canBuild)) {
    const hasGeysers = world.map.features.geysers.length > 0;
    const hasCrystals = world.map.features.crystals.length > 0;
    const isOpen = (b: { readonly kind: BuildingKind }): boolean =>
      (hasGeysers || !BUILDINGS[b.kind].onGeyser) && (hasCrystals || !BUILDINGS[b.kind].onCrystal) && !world.lockedBuildings.has(b.kind);
    if (world.invader) {
      const nests = INVADER_BUILD_BUTTONS.filter(isOpen).map((b) => buildButton(b.row, b.col, b.kind, world));
      return [ATTACK, STOP, HOLD, ...nests];
    }
    const advanced = ADVANCED_BUTTONS.filter(isOpen);
    const onAdvanced = page === 'advanced' && advanced.length > 0;
    const shown = onAdvanced ? advanced : BUILD_BUTTONS.filter(isOpen);
    const turn = advanced.length > 0 ? [pageButton(onAdvanced ? 'basic' : 'advanced')] : [];
    return [ATTACK, STOP, HOLD, ...turn, ...shown.map((b) => buildButton(b.row, b.col, b.kind, world))];
  }
  if (units.length > 0) {
    const tanks = units.filter((u) => u.kind === 'tank');
    return tanks.length > 0 ? [ATTACK, STOP, HOLD, siegeButton(tanks)] : [ATTACK, STOP, HOLD];
  }
  const unfinished = world.buildings.filter((b) => selected.has(b.id) && !b.complete && b.owner === 'player');
  if (unfinished.length > 0) return [cancelBuildButton(unfinished, world)];
  const first = world.buildings.find((b) => selected.has(b.id) && b.complete && b.owner === 'player');
  if (!first) return [];
  const same = world.buildings.filter((b) => selected.has(b.id) && b.complete && b.kind === first.kind && b.owner === 'player');
  if (BUILDINGS[first.kind].holds) return [unloadButton(same)];
  // 조건 건물이 이 판에서 잠긴 유닛은 버튼도 안 보인다 (중장 보행기는 9맵부터)
  const trains = (BUILDINGS[first.kind].trains ?? []).filter(
    (k) => !world.lockedUnits.has(k) && !(UNITS[k].requires ?? []).some((r) => world.lockedBuildings.has(r)),
  );
  if (trains.length === 0) return researchButtons(world, first);
  return [...trains.map((k) => trainButton(k, same, world)), cancelButton(same)];
}
