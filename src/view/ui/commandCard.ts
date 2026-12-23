import Phaser from 'phaser';
import type { World } from '../../sim/world.ts';
import { iconKey } from '../assets.ts';
import { DEPTH } from '../palette.ts';
import { commandsFor, CUSTOM_HOTKEYS, hotkeyOf, type BuildPage, type CommandButton, type CommandContext, type CommandSymbol } from './commandButtons.ts';
import { COMMAND_GRID, COMMAND_HOTKEYS, commandCellRect, contains, type HudLayout, type Rect } from './layout.ts';
import { COLOR, FONT, RADIUS, SPACE, textStyle } from './tokens.ts';
import { hotkeyBadge, makeFixer } from './widgets.ts';
import { drawUpgradeSymbol } from './upgradeSymbol.ts';

/** 버튼 실행. 공격 말고 다른 명령을 고르면 공격 대상 고르기는 푼다 */
function runButton(button: CommandButton, ctx: CommandContext): void {
  if (button.symbol !== 'attack') ctx.cancelAttack();
  button.run(ctx);
}

export interface CommandCard {
  update(world: World, selected: ReadonlySet<number>, cursor: { x: number; y: number }): void;
  layout(layout: HudLayout): void;
  /** 이 자리를 눌렀으면 명령을 실행하고 true */
  click(at: { x: number; y: number }): boolean;
}

const ICON_SIZE = 44;
const BUBBLE_WIDTH = 280;

/** 연구 기호 아래 단계 점 (마친 단계는 채움) */
function drawLevelPips(g: Phaser.GameObjects.Graphics, cx: number, y: number, done: number, alpha: number): void {
  for (let i = 0; i < 3; i++) {
    const x = cx - 10 + i * 10;
    if (i < done) {
      g.fillStyle(COLOR.quest, alpha);
      g.fillCircle(x, y, 3);
    } else {
      g.lineStyle(1, COLOR.border, alpha);
      g.strokeCircle(x, y, 3);
    }
  }
}

/** 칸 오른쪽 아래 숫자 (유지 수) */
const COUNT_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'sans-serif',
  fontSize: '16px',
  fontStyle: 'bold',
  color: '#ffffff',
  stroke: '#000000',
  strokeThickness: 4,
};

/** 기호: 정지(네모), 취소(X), 공격(조준경), 쪽 넘기기, 내리기, 연구(upgradeSymbol + 단계 점) */
function drawSymbol(g: Phaser.GameObjects.Graphics, symbol: CommandSymbol, cell: Rect, enabled: boolean, level = 0): void {
  const cx = cell.x + cell.width / 2;
  const cy = cell.y + cell.height / 2 + 4;
  const alpha = enabled ? 1 : 0.35;
  if (symbol === 'weapon' || symbol === 'shield' || symbol === 'cannon' || symbol === 'plate') {
    drawUpgradeSymbol(g, symbol, cx, cy - 4, alpha);
    drawLevelPips(g, cx, cell.y + cell.height - 7, level, alpha);
    return;
  }
  if (symbol === 'attack') {
    g.lineStyle(3, 0xff7a45, alpha);
    g.strokeCircle(cx, cy, 11);
    g.lineBetween(cx - 17, cy, cx - 6, cy);
    g.lineBetween(cx + 6, cy, cx + 17, cy);
    g.lineBetween(cx, cy - 17, cx, cy - 6);
    g.lineBetween(cx, cy + 6, cx, cy + 17);
    return;
  }
  if (symbol === 'hold') {
    // 땅에 박은 말뚝: 세로 기둥 + 가로대 + 바닥판
    g.fillStyle(0x69b1ff, alpha);
    g.fillRect(cx - 2, cy - 15, 4, 24);
    g.fillRect(cx - 9, cy - 9, 18, 4);
    g.fillRect(cx - 13, cy + 9, 26, 5);
    return;
  }
  if (symbol === 'more' || symbol === 'back') {
    // 쪽 넘기기: 네모 넷 중 고른 쪽 줄이 밝다 (고급 = 윗줄, 기본 = 아랫줄) + 화살표
    const up = symbol === 'more';
    for (const [dx, dy] of [[-15, -9], [-15, 2]] as const) {
      const bright = up === (dy < 0);
      g.fillStyle(bright ? COLOR.quest : 0x8c8c8c, alpha);
      g.fillRect(cx + dx, cy + dy, 8, 8);
      g.fillRect(cx + dx + 10, cy + dy, 8, 8);
    }
    g.fillStyle(COLOR.quest, alpha);
    const tip = up ? -11 : 11;
    g.fillTriangle(cx + 6, cy, cx + 18, cy, cx + 12, cy + tip);
    g.fillRect(cx + 10, up ? cy : cy - 9, 4, 9);
    return;
  }
  if (symbol === 'unload') {
    // 벙커 지붕 아래로 나오는 화살표
    g.fillStyle(0x8c8c8c, alpha);
    g.fillRect(cx - 14, cy - 13, 28, 5);
    g.fillRect(cx - 14, cy - 13, 5, 14);
    g.fillRect(cx + 9, cy - 13, 5, 14);
    g.fillStyle(0x73d13d, alpha);
    g.fillRect(cx - 3, cy - 5, 6, 12);
    g.fillTriangle(cx - 9, cy + 5, cx + 9, cy + 5, cx, cy + 14);
    return;
  }
  if (symbol === 'follow' || symbol === 'recall') {
    // 따라와 = 깃발 쪽에서 지휘관 쪽으로 오는 화살표 셋, 돌아가 = 깃발로 가는 화살표
    const color = symbol === 'follow' ? 0x73d13d : 0x69b1ff;
    g.fillStyle(color, alpha);
    const dir = symbol === 'follow' ? -1 : 1;
    for (const dy of [-9, 0, 9]) {
      const x0 = cx - dir * 4;
      g.fillTriangle(x0 + dir * 10, cy + dy, x0 - dir * 2, cy + dy - 4, x0 - dir * 2, cy + dy + 4);
    }
    g.fillRect(dir > 0 ? cx + 9 : cx - 12, cy - 15, 3, 28);
    g.fillTriangle(dir > 0 ? cx + 12 : cx - 9, cy - 15, dir > 0 ? cx + 21 : cx, cy - 11, dir > 0 ? cx + 12 : cx - 9, cy - 7);
    return;
  }
  if (symbol === 'minus') {
    g.fillStyle(0x8c8c8c, alpha);
    g.fillRoundedRect(cx - 12, cy - 3, 24, 6, 2);
    return;
  }
  if (symbol === 'stop') {
    g.fillStyle(COLOR.dangerNum, alpha);
    g.fillRoundedRect(cx - 11, cy - 11, 22, 22, 3);
    return;
  }
  g.lineStyle(4, COLOR.dangerNum, alpha);
  g.lineBetween(cx - 10, cy - 10, cx + 10, cy + 10);
  g.lineBetween(cx + 10, cy - 10, cx - 10, cy + 10);
}

export function createCommandCard(
  scene: Phaser.Scene,
  minimapCamera: Phaser.Cameras.Scene2D.Camera,
  isActive: () => boolean,
  getState: () => Omit<CommandContext, 'setPage'>,
): CommandCard {
  /** 건물 버튼 쪽. 고른 것이 바뀌면 기본으로 */
  let page: BuildPage = 'basic';
  let pageOwner = '';
  const setPage = (next: BuildPage): void => {
    page = next;
  };
  const getContext = (): CommandContext => ({ ...getState(), setPage });
  const fix = makeFixer(minimapCamera);
  const fixTop = makeFixer(minimapCamera, DEPTH.hud + 2);
  const bg = fix(scene.add.graphics());
  const icons: Phaser.GameObjects.Image[][] = [];
  const badges: Phaser.GameObjects.Text[][] = [];
  const counts: Phaser.GameObjects.Text[][] = [];
  for (let r = 0; r < COMMAND_GRID.rows; r++) {
    icons.push([]);
    badges.push([]);
    counts.push([]);
    for (let c = 0; c < COMMAND_GRID.cols; c++) {
      icons[r]!.push(fix(scene.add.image(0, 0, iconKey('worker')).setVisible(false)));
      badges[r]!.push(fix(hotkeyBadge(scene, hotkeyOf(r, c))).setDepth(DEPTH.hud + 1));
      counts[r]!.push(fix(scene.add.text(0, 0, '', COUNT_STYLE)).setOrigin(1, 1).setDepth(DEPTH.hud + 1).setVisible(false));
    }
  }
  // 말풍선 (버튼 위)
  const bubble = fixTop(scene.add.graphics());
  const bubbleTitle = fixTop(scene.add.text(0, 0, '', { ...textStyle(FONT.number), fontStyle: 'bold' }));
  const bubbleBody = fixTop(
    scene.add.text(0, 0, '', {
      ...textStyle(FONT.body, COLOR.textSecondary),
      wordWrap: { width: BUBBLE_WIDTH - SPACE.md * 2 },
      lineSpacing: 3,
    }),
  );

  let current: HudLayout | undefined;
  /** 마지막으로 그린 상태. 같으면 다시 그리지 않는다 */
  let drawnKey = '';

  const buttonAt = (world: World, selected: ReadonlySet<number>, at: { x: number; y: number }): CommandButton | undefined => {
    if (!current) return undefined;
    const card = current.commandCard;
    return commandsFor(world, selected, page).find((b) => contains(commandCellRect(card, b.row, b.col), at));
  };

  const drawBubble = (button: CommandButton | undefined): void => {
    bubble.clear();
    const show = button !== undefined && current !== undefined;
    bubbleTitle.setVisible(show);
    bubbleBody.setVisible(show);
    if (!show || !current || !button) return;
    bubbleTitle.setText(button.tooltip.title);
    bubbleBody.setText(button.tooltip.status);
    const cell = commandCellRect(current.commandCard, button.row, button.col);
    const height = SPACE.md * 2 + bubbleTitle.height + SPACE.xs + bubbleBody.height;
    const screenW = scene.scale.width;
    const x = Phaser.Math.Clamp(cell.x + cell.width / 2 - BUBBLE_WIDTH / 2, SPACE.sm, screenW - BUBBLE_WIDTH - SPACE.sm);
    const y = current.commandCard.y - SPACE.md - height;
    bubble.fillStyle(COLOR.panelRaised, 0.97);
    bubble.fillRoundedRect(x, y, BUBBLE_WIDTH, height, RADIUS.panel);
    bubble.lineStyle(1, button.enabled ? COLOR.accentNum : COLOR.border, 1);
    bubble.strokeRoundedRect(x + 0.5, y + 0.5, BUBBLE_WIDTH - 1, height - 1, RADIUS.panel);
    // 꼬리: 버튼 쪽을 가리키는 삼각형
    const tx = cell.x + cell.width / 2;
    bubble.fillStyle(COLOR.panelRaised, 0.97);
    bubble.fillTriangle(tx - 8, y + height - 1, tx + 8, y + height - 1, tx, y + height + 9);
    bubbleTitle.setPosition(x + SPACE.md, y + SPACE.md);
    bubbleBody.setPosition(x + SPACE.md, bubbleTitle.y + bubbleTitle.height + SPACE.xs);
  };

  // 단축키: 버튼 자리의 글자. Ctrl·Alt·Meta 와 같이 누르면 무시 (브라우저 단축키와 겹치지 않게)
  const keyboard = scene.input.keyboard;
  COMMAND_HOTKEYS.forEach((row, r) =>
    row.forEach((letter, c) => {
      keyboard?.addKey(letter, false).on('down', (_key: Phaser.Input.Keyboard.Key, event: KeyboardEvent) => {
        if (!isActive() || event.ctrlKey || event.altKey || event.metaKey) return;
        const ctx = getContext();
        const button = commandsFor(ctx.world, ctx.selected, page).find((b) => b.row === r && b.col === c && b.hotkey === undefined);
        if (button) runButton(button, ctx);
      });
    }),
  );
  // 자기 단축키가 따로 있는 버튼 (자리 글자와 겹치지 않는 글자만)
  for (const letter of CUSTOM_HOTKEYS) {
    keyboard?.addKey(letter, false).on('down', (_key: Phaser.Input.Keyboard.Key, event: KeyboardEvent) => {
      if (!isActive() || event.ctrlKey || event.altKey || event.metaKey) return;
      const ctx = getContext();
      const button = commandsFor(ctx.world, ctx.selected, page).find((b) => b.hotkey === letter);
      if (button) runButton(button, ctx);
    });
  }

  return {
    update(world, selected, cursor) {
      if (!current) return;
      const card = current.commandCard;
      const owner = [...selected].join(',');
      if (owner !== pageOwner) {
        pageOwner = owner;
        page = 'basic';
      }
      const buttons = commandsFor(world, selected, page);
      const hovered = isActive() ? buttonAt(world, selected, cursor) : undefined;
      const key = `${buttons.map((b) => `${b.row}${b.col}${b.icon ?? b.symbol}${b.enabled}${b.level ?? ''}${b.count ?? ''}`).join(',')}|${hovered?.tooltip.title ?? ''}|${hovered?.tooltip.status ?? ''}`;
      if (key === drawnKey) return;
      drawnKey = key;
      bg.clear();
      for (let r = 0; r < COMMAND_GRID.rows; r++) {
        for (let c = 0; c < COMMAND_GRID.cols; c++) {
          const cell = commandCellRect(card, r, c);
          const button = buttons.find((b) => b.row === r && b.col === c);
          const fill = button === undefined ? COLOR.panel : button === hovered ? 0x2b3a55 : COLOR.panelRaised;
          bg.fillStyle(fill, button ? 1 : 0.6);
          bg.fillRoundedRect(cell.x, cell.y, cell.width, cell.height, RADIUS.button);
          const border = button ? (button === hovered ? COLOR.quest : button.enabled ? COLOR.accentNum : COLOR.border) : COLOR.border;
          bg.lineStyle(button === hovered ? 2 : 1, border, button ? 0.95 : 0.6);
          bg.strokeRoundedRect(cell.x + 0.5, cell.y + 0.5, cell.width - 1, cell.height - 1, RADIUS.button);
          const icon = icons[r]![c]!;
          if (button?.icon) {
            icon
              .setTexture(button.icon)
              .setDisplaySize(ICON_SIZE, ICON_SIZE)
              .setPosition(cell.x + cell.width / 2, cell.y + cell.height / 2 + 3)
              .setAlpha(button.enabled ? 1 : 0.35)
              .setVisible(true);
          } else icon.setVisible(false);
          if (button?.symbol) drawSymbol(bg, button.symbol, cell, button.enabled, button.level);
          counts[r]![c]!
            .setText(String(button?.count ?? ''))
            .setVisible(button?.count !== undefined)
            .setPosition(cell.x + cell.width - 3, cell.y + cell.height - 1);
          badges[r]![c]!
            .setText(button?.hotkey ?? hotkeyOf(r, c))
            .setVisible(button !== undefined)
            .setPosition(cell.x + 2, cell.y + 1);
        }
      }
      drawBubble(hovered);
    },
    layout(layout) {
      current = layout;
      drawnKey = ''; // 자리가 바뀌었으니 다시 그리기
    },
    click(at) {
      const ctx = getContext();
      const button = buttonAt(ctx.world, ctx.selected, at);
      if (!button) return false;
      runButton(button, ctx);
      return true;
    },
  };
}
