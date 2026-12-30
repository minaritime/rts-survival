import Phaser from 'phaser';
import { TILE_SIZE } from '../data/constants.ts';
import { isGroundArmy } from '../data/units.ts';
import { elapsedSeconds, formatClock, type World } from '../sim/world.ts';
import { iconKey } from './assets.ts';
import { DEPTH } from './palette.ts';
import { TOP_BAR_HEIGHT } from './ui/layout.ts';
import { COLOR, FONT, textStyle } from './ui/tokens.ts';
import { makeFixer } from './ui/widgets.ts';

/**
 * 침략 모드 표시 (글 없이 그림 + 숫자, enemyHud.ts 와 같은 방식).
 * - 위 가운데: 정화 장치 그림 + 완성까지 남은 시간(2분 안이면 빨갛게 깜박임), 중계탑 그림 + 남은 수, 적 병력
 * - 보호막이 있는 동안: 방패 기호 + 걷히기까지 시간, 지도와 미니맵에는 적 고원을 덮는 푸른 막
 * 침략 모드가 아니면 아무것도 안 보인다.
 */
export interface InvaderHud {
  update(world: World, timeMs: number): void;
  layout(width: number, height: number): void;
}

const ROW_Y = TOP_BAR_HEIGHT + 8;
/** 남은 시간이 이보다 적으면 경고 (초) */
const PURGE_WARN = 120;
const SHIELD_COLOR = 0x5cdbd3;

export function createInvaderHud(scene: Phaser.Scene, minimapCamera: Phaser.Cameras.Scene2D.Camera): InvaderHud {
  const fix = makeFixer(minimapCamera, DEPTH.hud + 1);
  const style = { ...textStyle(FONT.number, COLOR.text), fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 };
  const purgeIcon = fix(scene.add.image(0, ROW_Y + 11, iconKey('purifier', true)).setDisplaySize(30, 30));
  const purgeText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const relayIcon = fix(scene.add.image(0, ROW_Y + 11, iconKey('relay', true)).setDisplaySize(26, 26));
  const relayText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const armyIcon = fix(scene.add.image(0, ROW_Y + 11, iconKey('rifleman', true)).setDisplaySize(26, 26));
  const armyText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const shieldMark = fix(scene.add.graphics());
  const shieldText = fix(scene.add.text(0, ROW_Y, '', style).setOrigin(0, 0));
  const parts = [purgeIcon, purgeText, relayIcon, relayText, armyIcon, armyText];
  for (const p of [...parts, shieldText]) p.setVisible(false);
  // 지도 위 보호막 (미니맵 카메라에도 보인다)
  const dome = scene.add.graphics().setDepth(DEPTH.fog + 1);

  let centerX = scene.scale.width / 2;
  const place = (): void => {
    purgeIcon.setX(centerX - 150);
    purgeText.setX(centerX - 130);
    relayIcon.setX(centerX - 30);
    relayText.setX(centerX - 12);
    armyIcon.setX(centerX + 40);
    armyText.setX(centerX + 58);
    shieldText.setX(centerX + 140);
  };
  place();

  const drawDome = (world: World, left: number, timeMs: number): void => {
    dome.clear();
    if (left <= 0 || !world.invader) return;
    const T = TILE_SIZE;
    const pulse = 0.5 + 0.5 * Math.sin(timeMs / 400);
    // 걷히기 30초 전부터 테두리가 깜박인다
    const edge = left < 30 ? 0.3 + 0.7 * Math.abs(Math.sin(timeMs / 180)) : 0.85;
    for (const { x0, y0, x1, y1 } of world.invader.plan.shield) {
      dome.fillStyle(SHIELD_COLOR, 0.08 + 0.04 * pulse);
      dome.fillRect(x0 * T, y0 * T, (x1 - x0 + 1) * T, (y1 - y0 + 1) * T);
      dome.lineStyle(6, SHIELD_COLOR, edge);
      dome.strokeRect(x0 * T, y0 * T, (x1 - x0 + 1) * T, (y1 - y0 + 1) * T);
    }
  };

  const drawShieldMark = (x: number): void => {
    shieldMark.clear();
    shieldMark.fillStyle(SHIELD_COLOR, 0.9);
    shieldMark.lineStyle(2, 0x000000, 0.8);
    const pts = [
      { x: x, y: ROW_Y + 1 },
      { x: x + 10, y: ROW_Y + 5 },
      { x: x + 9, y: ROW_Y + 15 },
      { x: x, y: ROW_Y + 22 },
      { x: x - 9, y: ROW_Y + 15 },
      { x: x - 10, y: ROW_Y + 5 },
    ];
    shieldMark.fillPoints(pts, true);
    shieldMark.strokePoints(pts, true);
  };

  return {
    update(world, timeMs) {
      const inv = world.invader;
      const on = inv !== null && world.outcome === 'playing' && world.finale === null;
      for (const p of parts) p.setVisible(on);
      if (!on || !inv) {
        shieldText.setVisible(false);
        shieldMark.clear();
        dome.clear();
        return;
      }
      const now = elapsedSeconds(world);
      const left = Math.max(0, inv.purgeAt - now);
      const warn = left < PURGE_WARN;
      const pulse = warn ? 0.45 + 0.55 * Math.abs(Math.sin(timeMs / 220)) : 1;
      purgeText.setText(formatClock(Math.ceil(left))).setColor(warn ? COLOR.danger : COLOR.text).setAlpha(pulse);
      purgeIcon.setAlpha(pulse);
      const relays = world.buildings.filter((b) => b.owner === 'enemy' && b.kind === 'relay' && b.complete && b.hp > 0).length;
      relayText.setText(String(relays));
      armyText.setText(String(world.units.filter((u) => u.owner === 'enemy' && u.hp > 0 && isGroundArmy(u.kind)).length));
      const shieldLeft = inv.shieldUntil - now;
      drawDome(world, shieldLeft, timeMs);
      if (shieldLeft > 0) {
        drawShieldMark(centerX + 125);
        shieldText.setText(formatClock(Math.ceil(shieldLeft))).setVisible(true);
      } else {
        shieldMark.clear();
        shieldText.setVisible(false);
      }
    },
    layout(width) {
      centerX = width / 2;
      place();
    },
  };
}
