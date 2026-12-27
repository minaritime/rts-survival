import { METEOR } from '../../data/environment.ts';
import { BUNKER_EXPANSION_SEATS, CRYSTAL_REFINING_BONUS, UPGRADES, type UpgradeKind } from '../../data/upgrades.ts';
import { BUILDINGS } from '../../data/buildings.ts';
import type { Cost } from '../../sim/cost.ts';
import type { Building } from '../../sim/entities.ts';
import { commandCancelResearch, commandResearch, levelSpec, nextLevel, researchBlock } from '../../sim/research.ts';
import type { World } from '../../sim/world.ts';
import type { CommandButton } from './commandButtons.ts';
import { COMMAND_HOTKEYS } from './layout.ts';
import { UPGRADE_SYMBOLS } from './upgradeSymbol.ts';

/** "미네랄 100, 가스 100" (가스가 없으면 미네랄만) */
/** 첫째 자원의 이름: 침략 모드에서는 식량 (world.stock.mineral 이 식량을 담음) */
export function mainResourceName(world: World | null): string {
  return world?.invader ? '식량' : '미네랄';
}

export function costLine(cost: Cost, world: World | null = null): string {
  const parts = [`${mainResourceName(world)} ${cost.mineral}`];
  if (cost.gas > 0) parts.push(`가스 ${cost.gas}`);
  if ((cost.crystal ?? 0) > 0) parts.push(`결정 ${cost.crystal}`);
  return parts.join(', ');
}

/** 모자란 것: "미네랄이 30 모자랍니다" / "가스가 20 모자랍니다". 넉넉하면 null */
export function shortLine(world: World, cost: Cost): string | null {
  const lines: string[] = [];
  const mineral = Math.ceil(cost.mineral - world.stock.mineral);
  const gas = Math.ceil(cost.gas - world.stock.gas);
  if (mineral > 0) lines.push(world.invader ? `식량이 ${mineral} 모자랍니다` : `미네랄이 ${mineral} 모자랍니다`);
  if (gas > 0) lines.push(`가스가 ${gas} 모자랍니다`);
  const crystal = Math.ceil((cost.crystal ?? 0) - world.stock.crystal);
  if (crystal > 0) lines.push(`결정이 ${crystal} 모자랍니다`);
  return lines.length > 0 ? lines.join('\n') : null;
}

/** 연구 버튼 자리 (보병·차량 연구소 모두 Q 공격, W 방어) */
const RESEARCH_BUTTONS: Readonly<Record<UpgradeKind, { readonly row: number; readonly col: number }>> = {
  infantryAttack: { row: 0, col: 0 },
  infantryArmor: { row: 0, col: 1 },
  vehicleAttack: { row: 0, col: 0 },
  vehicleArmor: { row: 0, col: 1 },
  crystalRefining: { row: 0, col: 0 },
  meteorDetection: { row: 0, col: 0 },
  bunkerExpansion: { row: 0, col: 2 },
};

const EFFECT: Readonly<Record<UpgradeKind, (level: number) => string>> = {
  infantryAttack: (n) => `소총병·돌격병 공격 +${n}`,
  infantryArmor: (n) => `소총병·돌격병이 맞을 때 피해 -${n}`,
  vehicleAttack: (n) => `정찰 차량·포격 전차 공격 +${n}`,
  vehicleArmor: (n) => `정찰 차량·포격 전차가 맞을 때 피해 -${n}`,
  crystalRefining: () => `결정 채굴기가 결정을 ${CRYSTAL_REFINING_BONUS}배 빠르게 냅니다`,
  bunkerExpansion: () => `벙커마다 ${BUNKER_EXPANSION_SEATS}명 더 탑니다 (${(BUILDINGS.bunker.holds ?? 0) + BUNKER_EXPANSION_SEATS}명)`,
  meteorDetection: () =>
    `운석이 떨어질 곳이 ${METEOR.detectedWarnSeconds}초 전에 보이고, 맞은 내 건물 피해가 ${METEOR.detectedBuildingScale * 100}%로 줄어듭니다`,
};

function researchButton(world: World, lab: Building, kind: UpgradeKind): CommandButton {
  const { row, col } = RESEARCH_BUTTONS[kind];
  const symbol = UPGRADE_SYMBOLS[kind];
  const spec = UPGRADES[kind];
  const level = nextLevel(world, 'player', kind);
  const hotkey = COMMAND_HOTKEYS[row]![col]!;
  if (level === null) {
    return {
      row,
      col,
      symbol,
      level: spec.levels.length,
      levels: spec.levels.length,
      enabled: false,
      tooltip: { title: `${spec.name} (${hotkey})`, status: `다 마쳤습니다. ${EFFECT[kind](spec.levels.length)}` },
      run: () => undefined,
    };
  }
  const cost = levelSpec(kind, level);
  const block = researchBlock(world, lab, kind);
  const lines = [`${costLine(cost)}, 연구 시간 ${cost.seconds}초`, EFFECT[kind](level)];
  if (block === 'busy') lines.push('이 건물에서 다른 연구를 하고 있습니다');
  else if (block === 'elsewhere') lines.push('다른 건물에서 연구하고 있습니다');
  else if (block === 'cost') lines.push(shortLine(world, cost) ?? '');
  return {
    row,
    col,
    symbol,
    level: level - 1,
    levels: spec.levels.length,
    enabled: block === null,
    tooltip: { title: `${spec.name} ${level}단계 (${hotkey})`, status: lines.join('\n') },
    run: (ctx) => commandResearch(ctx.world, lab.id, kind),
  };
}

function cancelResearchButton(lab: Building): CommandButton {
  const r = lab.research!;
  return {
    row: 2,
    col: 4,
    symbol: 'cancel',
    enabled: true,
    tooltip: {
      title: '연구 취소 (B)',
      status: `${UPGRADES[r.kind].name} ${r.level}단계 연구를 멈추고 ${costLine(levelSpec(r.kind, r.level))}을 다 돌려받습니다`,
    },
    run: (ctx) => commandCancelResearch(ctx.world, lab.id),
  };
}

/** 연구 건물 하나의 버튼들. 연구할 것이 없는 건물이면 빈 배열 */
export function researchButtons(world: World, lab: Building): CommandButton[] {
  const kinds = (Object.keys(UPGRADES) as UpgradeKind[]).filter((k) => UPGRADES[k].building === lab.kind && !world.lockedUpgrades.has(k));
  if (kinds.length === 0) return [];
  const buttons = kinds.map((k) => researchButton(world, lab, k));
  return lab.research ? [...buttons, cancelResearchButton(lab)] : buttons;
}
