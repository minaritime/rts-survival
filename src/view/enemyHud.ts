import Phaser from 'phaser';
import { isSoldier } from '../data/units.ts';
import { countsAsBase, type World } from '../sim/world.ts';
import { iconKey } from './assets.ts';
import { DEPTH } from './palette.ts';
import { TOP_BAR_HEIGHT } from './ui/layout.ts';
import { COLOR, FONT, textStyle } from './ui/tokens.ts';
import { makeFixer } from './ui/widgets.ts';

/**
 * 섬멸형 표시 (글 없이 그림 + 숫자, waveAlert.ts 와 같은 방식).
 * - 위 가운데: 붉은 적 사령부 그림 + 남은 적 건물 수, 붉은 소총병 그림 + 적 병력 수
 * 섬멸형이 아니면 아무것도 안 보인다.
 */
export interface EnemyHud {
  update(world: World): void;
  layout(width: number, height: number): void;
}

const ROW_Y = TOP_BAR_HEIGHT + 8;

export function createEnemyHud(scene: Phaser.Scene, minimapCamera: Phaser.Cameras.Scene2D.Camera): EnemyHud {
  const fix = makeFixer(minimapCamera, DEPTH.hud + 1);
  const style = { ...textStyle(FONT.number, COLOR.text), fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 };
  const baseIcon = fix(scene.add.image(0, ROW_Y + 11, iconKey('commandCenter', true)).setDisplaySize(26, 26));
  const baseText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const armyIcon = fix(scene.add.image(0, ROW_Y + 11, iconKey('rifleman', true)).setDisplaySize(26, 26));
  const armyText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const parts = [baseIcon, baseText, armyIcon, armyText];
  for (const p of parts) p.setVisible(false);

  let centerX = scene.scale.width / 2;
  const place = (): void => {
    baseIcon.setX(centerX - 70);
    baseText.setX(centerX - 52);
    armyIcon.setX(centerX + 20);
    armyText.setX(centerX + 38);
  };
  place();

  return {
    update(world) {
      const on = world.objective === 'annihilate' && world.outcome === 'playing';
      for (const p of parts) p.setVisible(on);
      if (!on) return;
      baseText.setText(String(world.buildings.filter((b) => b.owner === 'enemy' && countsAsBase(b)).length));
      armyText.setText(String(world.units.filter((u) => u.owner === 'enemy' && u.hp > 0 && (isSoldier(u.kind) || u.kind === 'tank')).length));
    },
    layout(width) {
      centerX = width / 2;
      place();
    },
  };
}
