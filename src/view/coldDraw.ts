import type Phaser from 'phaser';
import { COLD } from '../data/environment.ts';
import { TILE_SIZE } from '../data/constants.ts';
import { coldWarning, isFreezing, isHeater } from '../sim/cold.ts';
import { isVisibleAt } from '../sim/vision.ts';
import { elapsedSeconds, type World } from '../sim/world.ts';

const WARM = 0xffa940;
const FROST = 0xbae0ff;

/**
 * 혹한 (5맵): 오기 30초 전부터 끝날 때까지 내 따뜻한 곳(다 지은 사령부·발전기 둘레)을 바닥에 주황 둘레로 보이고,
 * 혹한 중 따뜻한 곳 밖에서 다치는 내 생물 유닛 머리 위에 서리 표시
 */
export function drawCold(ground: Phaser.GameObjects.Graphics, top: Phaser.GameObjects.Graphics, world: World): void {
  if (!world.cold) return;
  const now = elapsedSeconds(world);
  const soon = coldWarning(world, now);
  if (!world.cold.active && soon === null) return;
  const T = TILE_SIZE;
  const pulse = world.cold.active ? 1 : 0.5 + 0.5 * Math.abs(Math.sin(now * 3));
  for (const b of world.buildings) {
    if (b.owner !== 'player' || !isHeater(b)) continue;
    // 건물 사각형에서 warmRange 칸 = 둥근 모서리 사각형
    const r = COLD.warmRange * T;
    const x = b.x * T - r;
    const y = b.y * T - r;
    const w = b.width * T + r * 2;
    const h = b.height * T + r * 2;
    ground.fillStyle(WARM, 0.07 * pulse);
    ground.fillRoundedRect(x, y, w, h, r);
    ground.lineStyle(2, WARM, 0.45 * pulse);
    ground.strokeRoundedRect(x, y, w, h, r);
  }
  if (!world.cold.active) return;
  for (const u of world.units) {
    if (u.owner !== 'player' || !isFreezing(world, u) || !isVisibleAt(world, u.x, u.y)) continue;
    const cx = (u.x + 0.5) * T;
    const cy = (u.y + 0.5) * T - T * 1.3;
    // 머리 위 눈송이 (진한 테두리 + 옅은 푸른 빛, 밝은 눈밭에서도 보이게)
    for (const [width, color, a] of [[6, 0x0a2a4a, 0.85], [3, FROST, 1]] as const) {
      top.lineStyle(width, color, a);
      for (let i = 0; i < 3; i++) {
        const t = (i / 3) * Math.PI;
        top.lineBetween(cx - Math.cos(t) * 11, cy - Math.sin(t) * 11, cx + Math.cos(t) * 11, cy + Math.sin(t) * 11);
      }
    }
  }
}
