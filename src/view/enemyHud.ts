import Phaser from 'phaser';
import { isGroundArmy } from '../data/units.ts';
import { countsAsBase, type World } from '../sim/world.ts';
import { iconKey } from './assets.ts';
import { DEPTH } from './palette.ts';
import { TOP_BAR_HEIGHT } from './ui/layout.ts';
import { COLOR, FONT, textStyle } from './ui/tokens.ts';
import { makeFixer } from './ui/widgets.ts';

/**
 * 섬멸형 표시 (글 없이 그림 + 숫자, waveAlert.ts 와 같은 방식).
 * - 위 가운데: 붉은 적 사령부 그림 + 남은 적 건물 수, 붉은 소총병 그림 + 적 병력 수
 * - 신전 우두머리가 있는 판(13맵): 그 왼쪽에 우두머리 그림 + 남은 체력 %, 쓰러지면 흐리게 0%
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
  const guardIcon = fix(scene.add.image(0, ROW_Y + 11, iconKey('guardian')).setDisplaySize(30, 30));
  const guardText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const parts = [baseIcon, baseText, armyIcon, armyText];
  for (const p of [...parts, guardIcon, guardText]) p.setVisible(false);
  /** 이 판에 신전 우두머리가 있었는지 (쓰러진 뒤에도 흐리게 남긴다) */
  let hadGuardian = false;

  let centerX = scene.scale.width / 2;
  const place = (): void => {
    baseIcon.setX(centerX - 70);
    baseText.setX(centerX - 52);
    armyIcon.setX(centerX + 20);
    armyText.setX(centerX + 38);
    guardIcon.setX(centerX - 170);
    guardText.setX(centerX - 150);
  };
  place();

  return {
    update(world) {
      const on = world.objective === 'annihilate' && world.outcome === 'playing';
      for (const p of parts) p.setVisible(on);
      const guardian = world.creatures.find((c) => c.home !== null && c.hp > 0);
      if (guardian) hadGuardian = true;
      guardIcon.setVisible(on && hadGuardian).setAlpha(guardian ? 1 : 0.35);
      guardText.setVisible(on && hadGuardian).setText(guardian ? `${Math.ceil((guardian.hp / guardian.maxHp) * 100)}%` : '0%');
      if (!on) return;
      baseText.setText(String(world.buildings.filter((b) => b.owner === 'enemy' && countsAsBase(b)).length));
      armyText.setText(String(world.units.filter((u) => u.owner === 'enemy' && u.hp > 0 && isGroundArmy(u.kind)).length));
    },
    layout(width) {
      centerX = width / 2;
      place();
    },
  };
}
