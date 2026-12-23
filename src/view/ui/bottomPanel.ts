import Phaser from 'phaser';
import type { Point } from '../../sim/grid.ts';
import type { World } from '../../sim/world.ts';
import type { ControlGroups } from '../controlGroups.ts';
import { describeGroups, type SelectionText } from './describe.ts';
import type { HudLayout } from './layout.ts';
import { ALPHA, COLOR, FONT, SPACE, textStyle } from './tokens.ts';
import { drawPanel, makeFixer } from './widgets.ts';

export interface BottomPanel {
  update(
    world: World,
    selected: ReadonlySet<number>,
    groups: ControlGroups,
    inspected: Point | null,
    tip: SelectionText | null,
  ): void;
  layout(layout: HudLayout): void;
}

/**
 * 아래 판: 바탕 + 부대 번호. 선택 정보는 selectionCard.ts.
 * 미니맵은 minimap.ts, 명령 버튼은 commandCard.ts 가 그린다.
 */
export function createBottomPanel(scene: Phaser.Scene, minimapCamera: Phaser.Cameras.Scene2D.Camera): BottomPanel {
  const fix = makeFixer(minimapCamera);
  const bg = fix(scene.add.graphics());
  const groupLine = fix(scene.add.text(0, 0, '', textStyle(FONT.body, COLOR.questText)).setOrigin(0, 1));

  /** 좁은 화면에서는 layout 이 선택 정보 칸을 너비 0 으로 숨긴다 */
  let selectionShown = true;
  return {
    update(world, selected, groups, inspected, tip) {
      void world;
      void selected;
      void inspected;
      void tip;
      groupLine.setVisible(selectionShown).setText(describeGroups(groups));
    },
    layout(layout) {
      const panel = layout.bottomPanel;
      bg.clear();
      bg.fillStyle(COLOR.panel, ALPHA.fixedPanel);
      bg.fillRect(panel.x, panel.y, panel.width, panel.height);
      bg.lineStyle(1, COLOR.border, 1);
      bg.lineBetween(panel.x, panel.y + 0.5, panel.x + panel.width, panel.y + 0.5);
      // 미니맵 테두리
      const m = layout.minimap;
      bg.lineStyle(2, COLOR.border, 1);
      bg.strokeRect(m.x - 1, m.y - 1, m.width + 2, m.height + 2);

      const sel = layout.selection;
      selectionShown = sel.width > 0;
      if (selectionShown) drawPanel(bg, sel);
      groupLine.setPosition(sel.x + SPACE.lg, sel.y + sel.height - SPACE.md);
    },
  };
}
