import { BUILD_CANCEL_REFUND, BUILDINGS, FIRST_COMMAND_CENTER, type BuildingKind } from '../../data/buildings.ts';
import { HEAL, UNITS, PRODUCTION_QUEUE_MAX, SIEGE_SHIFT_SECONDS, type TrainableKind } from '../../data/units.ts';
import {
  commandCancelBuild,
  commandCancelTrain,
  commandHold,
  commandStop,
  commandTrain,
  isFirstCommandCenter,
  missingRequirement,
  missingUnitRequirement,
} from '../../sim/commands.ts';
import { ARMOR_NAME, SIEGE_ATTACK, UNIT_ARMOR, UNIT_ATTACK } from '../../data/combat.ts';
import { canBuild, type Building, type Unit } from '../../sim/entities.ts';
import { commandSiege } from '../../sim/systems/siege.ts';
import { commandUnload } from '../../sim/systems/bunker.ts';
import { AUTO } from '../../data/autoControl.ts';
import { commandFollow, commandKeep, commandRecall, hasFollowers, isControllable, keptCount } from '../../sim/systems/autoControl.ts';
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
  /** false 면 흐리게 (미네랄이 모자라도 자리 고르기는 시작함: 스타처럼 놓을 때 막힘) */
  readonly enabled: boolean;
  /** 마우스를 올리면 버튼 위 말풍선 */
  readonly tooltip: SelectionText;
  /** 자리 글자(QWERT…) 대신 쓸 단축키. 예: 위치 지키기 H (스타식) */
  readonly hotkey?: string;
  /** 칸 오른쪽 아래 숫자 (자동 판의 유지 수) */
  readonly count?: number;
  run(ctx: CommandContext): void;
}

export type CommandSymbol = 'stop' | 'cancel' | 'attack' | 'hold' | 'more' | 'back' | 'unload' | 'follow' | 'recall' | 'minus' | UpgradeSymbol;

export const hotkeyOf = (row: number, col: number): string => COMMAND_HOTKEYS[row]![col]!;

/** 자리 글자가 아닌 단축키 목록 (CommandButton.hotkey 에 쓰는 글자를 여기에도 넣을 것) */
export const CUSTOM_HOTKEYS: readonly string[] = ['H'];

/**
 * 짓는 유닛(지휘관·일꾼)의 건물 버튼 자리.
 * 윗줄(QWER) = 맨손 건물과 포탑, 아랫줄(CVB) = 기지 건물. 가운뎃줄은 유닛 명령(A 공격, S 정지)
 */
const BUILD_BUTTONS: readonly { readonly row: number; readonly col: number; readonly kind: BuildingKind }[] = [
  { row: 0, col: 0, kind: 'campfire' },
  { row: 0, col: 1, kind: 'barricade' },
  { row: 0, col: 2, kind: 'scrapTurret' },
  { row: 0, col: 3, kind: 'turret' },
  { row: 2, col: 2, kind: 'commandCenter' },
  { row: 2, col: 3, kind: 'supplyDepot' },
  { row: 2, col: 4, kind: 'barracks' },
  { row: 2, col: 1, kind: 'infantryLab' },
  // 가스 분출구가 있는 맵에서만 보인다 (기획.md 10장: 2맵부터)
  { row: 2, col: 0, kind: 'refinery' },
  // 식량 건물: 2맵부터 (world.lockedBuildings). 가운뎃줄 빈 자리 F·G
  { row: 1, col: 3, kind: 'farm' },
  { row: 1, col: 4, kind: 'storage' },
];

/** 고급 건물 쪽 (가스가 나오는 맵부터 열림) */
const ADVANCED_BUTTONS: typeof BUILD_BUTTONS = [
  { row: 0, col: 0, kind: 'reinforcedWall' },
  { row: 0, col: 1, kind: 'bunker' },
  { row: 0, col: 2, kind: 'factory' },
  { row: 0, col: 3, kind: 'vehicleLab' },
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
};

const UNIT_ROLE: Readonly<Record<TrainableKind, string>> = {
  worker: '미네랄을 캐서 사령부로 나르고, 건물을 짓습니다',
  rifleman: `기본 보병. 공격 ${UNIT_ATTACK.rifleman.damage}, 사거리 ${UNIT_ATTACK.rifleman.range}`,
  assault: `근접 탱커. 체력 ${UNITS.assault.maxHp}, 공격 ${UNIT_ATTACK.assault.damage}, 붙어서 싸웁니다`,
  flamer: `가까이 불을 뿜어 곁의 적까지 태웁니다. 공격 ${UNIT_ATTACK.flamer.damage} 대경장(떼거리·경장에 1.5배), 사거리 ${UNIT_ATTACK.flamer.range}`,
  medic: `곁의 다친 아군을 초당 ${HEAL.perSecond} 고칩니다 (사거리 ${HEAL.range}). 공격은 못 합니다`,
  scout: `가장 빠르고 멀리 보는 경차. 공격 ${UNIT_ATTACK.scout.damage}, 사거리 ${UNIT_ATTACK.scout.range}`,
  tank: `공격 ${UNIT_ATTACK.tank.damage} 대중장(중장·건물에 1.5배), 사거리 ${UNIT_ATTACK.tank.range}\n땅에 고정하면 공격 ${SIEGE_ATTACK.damage} 범위, 사거리 ${SIEGE_ATTACK.range}`,
};

/** 고른 것 중 직접 명령할 수 있는 유닛 (자동 판이면 지휘관만) */
function controlled(ctx: CommandContext): number[] {
  return ctx.world.units.filter((u) => ctx.selected.has(u.id) && isControllable(ctx.world, u)).map((u) => u.id);
}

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
  run: (ctx) => commandStop(ctx.world, controlled(ctx)),
};

function buildButton(row: number, col: number, kind: BuildingKind, world: World): CommandButton {
  const spec = BUILDINGS[kind];
  const missing = missingRequirement(world, kind);
  const cost = costOf(spec);
  const short = shortLine(world, cost);
  const lines = isFirstCommandCenter(world, kind)
    ? [`${costLine(cost)}, 짓는 시간 ${FIRST_COMMAND_CENTER.buildSeconds}초`, '첫 사령부는 놓으면 혼자 지어집니다. 그동안 지휘관은 자유롭게 움직입니다', buildingRole(kind)]
    : [`${costLine(cost)}, 짓는 시간 ${spec.buildSeconds}초`, buildingRole(kind)];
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
  const lines = [`${costLine(cost)}, 만드는 시간 ${spec.trainSeconds}초, 보급 ${spec.supply}`, `${UNIT_ROLE[kind]}
장갑 ${ARMOR_NAME[UNIT_ARMOR[kind]]}`];
  if (missing) lines.push(`${BUILDINGS[missing].name}가 있어야 뽑을 수 있습니다`);
  else if (full) lines.push(`예약은 ${PRODUCTION_QUEUE_MAX}개까지입니다`);
  else if (short) lines.push(short);
  return {
    row,
    col,
    icon: iconKey(kind),
    enabled: missing === null && !full && short === null,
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
  run: (ctx) => commandHold(ctx.world, controlled(ctx)),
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
function cancelBuildButton(buildings: readonly Building[]): CommandButton {
  const refund = buildings.reduce((sum, b) => sum + Math.floor(BUILDINGS[b.kind].mineral * BUILD_CANCEL_REFUND), 0);
  const refundGas = buildings.reduce((sum, b) => sum + Math.floor((BUILDINGS[b.kind].gas ?? 0) * BUILD_CANCEL_REFUND), 0);
  return {
    row: 2,
    col: 4,
    symbol: 'cancel',
    enabled: true,
    tooltip: { title: '짓기 취소 (B)', status: `짓기를 멈추고 ${costLine({ mineral: refund, gas: refundGas })}을 돌려받습니다 (${Math.round(BUILD_CANCEL_REFUND * 100)}%)` },
    run: (ctx) => {
      for (const b of buildings) commandCancelBuild(ctx.world, b.id);
    },
  };
}

/** 자동 판 지휘관의 따라와 / 돌아가 (D). 따라오는 병사가 있으면 돌아가 */
function followButton(world: World): CommandButton {
  const back = hasFollowers(world);
  return {
    row: 1,
    col: 2,
    symbol: back ? 'recall' : 'follow',
    enabled: true,
    tooltip: back
      ? { title: '돌아가 (D)', status: '따라오던 병사가 모두 자기 깃발로 돌아갑니다' }
      : { title: '따라와 (D)', status: '지휘관 둘레의 병사가 지휘관을 따라다니며 싸웁니다' },
    run: (ctx) => {
      if (hasFollowers(ctx.world)) commandRecall(ctx.world);
      else commandFollow(ctx.world);
    },
  };
}

/** 자동 판 사령부의 일꾼: 미네랄 수 + 덤으로 정해져 바꿀 수 없음 (숫자만 보임) */
function workerKeepButton(b: Building, world: World): CommandButton {
  const { row, col } = TRAIN_BUTTONS.worker;
  const target = b.keep.worker ?? 0;
  return {
    row,
    col,
    icon: iconKey('worker'),
    count: target,
    enabled: true,
    tooltip: {
      title: `${UNITS.worker.name} (${hotkeyOf(row, col)})`,
      status: [
        `유지 ${target}명 = 곁의 미네랄 ${target - AUTO.workerExtra}개 + ${AUTO.workerExtra}, 지금 ${keptCount(world, b, 'worker')}명`,
        `덤 ${AUTO.workerExtra}명은 가스 ${AUTO.gasWorkersPerRefinery}명(정제소를 지은 뒤)과 짓기·고치기 ${AUTO.crewPerBase}명`,
        `${costLine(costOf(UNITS.worker))}, 만드는 시간 ${UNITS.worker.trainSeconds}초, 보급 ${UNITS.worker.supply}`,
      ].join('\n'),
    },
    run: () => undefined,
  };
}

/** 자동 판 생산 건물: 누르면 유지 수 +1 (모자란 만큼 알아서 뽑음) */
function keepButton(kind: TrainableKind, b: Building, world: World): CommandButton {
  if (b.kind === 'commandCenter' && kind === 'worker') return workerKeepButton(b, world);
  const spec = UNITS[kind];
  const { row, col } = TRAIN_BUTTONS[kind];
  const missing = missingUnitRequirement(world, kind);
  const keep = b.keep[kind] ?? 0;
  const lines = [
    `유지 ${keep}명, 지금 ${keptCount(world, b, kind)}명`,
    `${costLine(costOf(spec))}, 만드는 시간 ${spec.trainSeconds}초, 보급 ${spec.supply}`,
    `${UNIT_ROLE[kind]}\n장갑 ${ARMOR_NAME[UNIT_ARMOR[kind]]}`,
  ];
  if (missing) lines.push(`${BUILDINGS[missing].name}가 있어야 뽑을 수 있습니다`);
  return {
    row,
    col,
    icon: iconKey(kind),
    count: keep,
    enabled: missing === null,
    tooltip: { title: `${spec.name} 유지 +1 (${hotkeyOf(row, col)})`, status: lines.join('\n') },
    run: (ctx) => {
      if (missingUnitRequirement(ctx.world, kind) === null) commandKeep(ctx.world, b.id, kind, 1);
    },
  };
}

/** 유지 수 -1 (유지 버튼 바로 아랫줄). 아직 안 나온 예약은 취소하고 값을 돌려받는다 */
function keepLessButton(kind: TrainableKind, b: Building): CommandButton {
  const { row, col } = TRAIN_BUTTONS[kind];
  return {
    row: row + 1,
    col,
    symbol: 'minus',
    enabled: true,
    tooltip: { title: `${UNITS[kind].name} 유지 -1 (${hotkeyOf(row + 1, col)})`, status: '아직 안 나온 예약은 취소하고 값을 돌려받습니다' },
    run: (ctx) => commandKeep(ctx.world, b.id, kind, -1),
  };
}

/**
 * 지금 고른 것에 맞는 명령들.
 * - 지휘관·일꾼이 있으면: 정지 + 건물
 * - 다른 유닛만: 정지 (전차가 있으면 고정·풀기)
 * - 짓는 중인 내 건물: 짓기 취소
 * - 생산 건물만(첫 건물과 같은 종류, 다 지은 것): 유닛 + 취소
 */
export function commandsFor(world: World, selected: ReadonlySet<number>, page: BuildPage = 'basic'): readonly CommandButton[] {
  const units = world.units.filter((u) => selected.has(u.id) && u.hp > 0 && isControllable(world, u));
  if (units.some(canBuild)) {
    const hasGeysers = world.map.features.geysers.length > 0;
    const isOpen = (b: { readonly kind: BuildingKind }): boolean =>
      (hasGeysers || !BUILDINGS[b.kind].onGeyser) && !world.lockedBuildings.has(b.kind);
    const advanced = ADVANCED_BUTTONS.filter(isOpen);
    const onAdvanced = page === 'advanced' && advanced.length > 0;
    const shown = onAdvanced ? advanced : BUILD_BUTTONS.filter(isOpen);
    const turn = advanced.length > 0 ? [pageButton(onAdvanced ? 'basic' : 'advanced')] : [];
    const third = world.autoControl ? followButton(world) : HOLD;
    return [ATTACK, STOP, third, ...turn, ...shown.map((b) => buildButton(b.row, b.col, b.kind, world))];
  }
  if (units.length > 0) {
    const tanks = units.filter((u) => u.kind === 'tank');
    return tanks.length > 0 ? [ATTACK, STOP, HOLD, siegeButton(tanks)] : [ATTACK, STOP, HOLD];
  }
  const unfinished = world.buildings.filter((b) => selected.has(b.id) && !b.complete && b.owner === 'player');
  if (unfinished.length > 0) return [cancelBuildButton(unfinished)];
  const first = world.buildings.find((b) => selected.has(b.id) && b.complete && b.owner === 'player');
  if (!first) return [];
  const same = world.buildings.filter((b) => selected.has(b.id) && b.complete && b.kind === first.kind && b.owner === 'player');
  if (BUILDINGS[first.kind].holds) return [unloadButton(same)];
  const trains = BUILDINGS[first.kind].trains ?? [];
  if (trains.length === 0) return researchButtons(world, first);
  if (world.autoControl) {
    const fixed = (k: TrainableKind): boolean => first.kind === 'commandCenter' && k === 'worker';
    const less = trains.filter((k) => !fixed(k) && (first.keep[k] ?? 0) > 0).map((k) => keepLessButton(k, first));
    return [...trains.map((k) => keepButton(k, first, world)), ...less];
  }
  return [...trains.map((k) => trainButton(k, same, world)), cancelButton(same)];
}
