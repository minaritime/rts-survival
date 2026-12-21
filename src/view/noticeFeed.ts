import Phaser from 'phaser';
import { TILE_SIZE } from '../data/constants.ts';
import type { Notice, World } from '../sim/world.ts';
import { iconKey } from './assets.ts';
import type { ScreenPoint } from './coords.ts';
import type { Minimap } from './minimap.ts';
import { DEPTH } from './palette.ts';
import { contains, type HudLayout, type Rect } from './ui/layout.ts';
import { FONT, textStyle } from './ui/tokens.ts';
import { drawUpgradeSymbol, UPGRADE_SYMBOLS } from './ui/upgradeSymbol.ts';
import { makeFixer } from './ui/widgets.ts';

/**
 * 완료 알림 (2026-12-21 사용자 요청: 유닛·건물·연구가 끝나도 알 수가 없음).
 * 미니맵 그 자리에 고리가 퍼지고, 미니맵 위에 무엇이 끝났는지 그림이 잠깐 뜬다.
 * 그림을 누르거나 스페이스바를 누르면 그 자리로 화면이 간다. 같은 것이 여럿이면 한 칸에 수로 묶는다
 */
export interface NoticeFeed {
  update(world: World): void;
  /** 그림 칸 위인지 (지도 클릭이 아님) */
  contains(p: ScreenPoint): boolean;
}

const CHIP = { size: 40, gap: 6, icon: 34, max: 5 } as const;
/** 그림이 떠 있는 시간과 사라지는 시간 (밀리초) */
const SHOW_MS = 6000;
const FADE_MS = 1200;
const COLORS: Readonly<Record<Notice['kind'], number>> = { unit: 0x73d13d, building: 0x40a9ff, research: 0xffc53d };

interface Chip {
  readonly notice: Notice;
  readonly count: number;
  readonly bornMs: number;
}

export function createNoticeFeed(
  scene: Phaser.Scene,
  minimap: Minimap,
  getLayout: () => HudLayout,
  cursorAt: () => ScreenPoint,
  isActive: () => boolean,
): NoticeFeed {
  const fix = makeFixer(minimap.camera, DEPTH.hud + 1);
  const frames = fix(scene.add.graphics());
  const icons = Array.from({ length: CHIP.max }, () => fix(scene.add.image(0, 0, iconKey('rifleman')).setVisible(false)));
  const counts = Array.from({ length: CHIP.max }, () =>
    fix(scene.add.text(0, 0, '', { ...textStyle(FONT.body), fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 }).setOrigin(1, 1).setVisible(false)),
  );
  let chips: Chip[] = [];
  let seenId = 0;
  let last: Notice | null = null;

  const rectOf = (i: number): Rect => {
    const layout = getLayout();
    return { x: layout.minimap.x + i * (CHIP.size + CHIP.gap), y: layout.bottomPanel.y - CHIP.size - 8, width: CHIP.size, height: CHIP.size };
  };
  const goTo = (n: Notice): void => {
    scene.cameras.main.centerOn((n.x + 0.5) * TILE_SIZE, (n.y + 0.5) * TILE_SIZE);
  };

  scene.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
    if (!isActive() || !pointer.leftButtonDown()) return;
    const at = cursorAt();
    const hit = chips.find((_c, i) => contains(rectOf(i), at));
    if (hit) goTo(hit.notice);
  });
  scene.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE).on('down', () => {
    if (isActive() && last) goTo(last);
  });

  /** 새 알림을 앞에 넣는다. 같은 그림이 떠 있으면 그 칸의 수를 올린다 */
  const push = (n: Notice, nowMs: number): void => {
    const same = chips.find((c) => c.notice.what === n.what && c.notice.kind === n.kind);
    const rest = chips.filter((c) => c !== same);
    chips = [{ notice: n, count: (same?.count ?? 0) + 1, bornMs: nowMs }, ...rest].slice(0, CHIP.max);
    last = n;
    minimap.ring((n.x + 0.5) * TILE_SIZE, (n.y + 0.5) * TILE_SIZE, COLORS[n.kind], 'notice');
  };

  return {
    update(world) {
      const nowMs = performance.now();
      for (const n of world.notices) {
        if (n.id <= seenId) continue;
        seenId = n.id;
        push(n, nowMs);
      }
      chips = chips.filter((c) => nowMs - c.bornMs < SHOW_MS);
      frames.clear();
      icons.forEach((icon, i) => {
        const chip = chips[i];
        const count = counts[i]!;
        icon.setVisible(chip !== undefined && chip.notice.kind !== 'research');
        count.setVisible(chip !== undefined && chip.count > 1);
        if (!chip) return;
        const r = rectOf(i);
        const alpha = Math.min(1, (SHOW_MS - (nowMs - chip.bornMs)) / FADE_MS);
        frames.fillStyle(0x141414, 0.8 * alpha);
        frames.fillRoundedRect(r.x, r.y, r.width, r.height, 6);
        frames.lineStyle(2, COLORS[chip.notice.kind], alpha);
        frames.strokeRoundedRect(r.x + 1, r.y + 1, r.width - 2, r.height - 2, 6);
        const cx = r.x + r.width / 2;
        const cy = r.y + r.height / 2;
        if (chip.notice.kind === 'research') drawUpgradeSymbol(frames, UPGRADE_SYMBOLS[chip.notice.what], cx, cy, alpha);
        else icon.setTexture(iconKey(chip.notice.what)).setDisplaySize(CHIP.icon, CHIP.icon).setPosition(cx, cy).setAlpha(alpha);
        count.setText(String(chip.count)).setPosition(r.x + r.width - 2, r.y + r.height).setAlpha(alpha);
      });
    },
    contains: (p) => chips.some((_c, i) => contains(rectOf(i), p)),
  };
}
