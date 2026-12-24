import type Phaser from 'phaser';
import { TILE_SIZE } from '../data/constants.ts';
import { floodWarning } from '../sim/flood.ts';
import { elapsedSeconds, type World } from '../sim/world.ts';

const DEEP = 0x1f4f8f;
const CREST = 0x8fc7ff;

/**
 * 여울 칸 (4맵): 지형 그림은 마른 얕은 여울. 물이 차면 깊은 물빛으로 덮고 물결을 그린다 (미니맵 카메라에도 그대로 보임).
 * 잠기기 30초 전부터는 물빛이 깜박이며 차오른다
 */
export function drawFords(g: Phaser.GameObjects.Graphics, world: World): void {
  if (!world.flood || world.map.features.fords.length === 0) return;
  const now = elapsedSeconds(world);
  const soon = floodWarning(world, now);
  if (!world.flood.active && soon === null) return;
  const alpha = world.flood.active ? 0.85 : 0.2 + 0.25 * Math.abs(Math.sin(now * 3));
  const T = TILE_SIZE;
  g.fillStyle(DEEP, alpha);
  for (const p of world.map.features.fords) g.fillRect(p.x * T, p.y * T, T, T);
  if (!world.flood.active) return;
  // 물결: 칸마다 짧은 밝은 줄 (시간에 따라 조금씩 흐름)
  g.lineStyle(2, CREST, 0.5);
  for (const p of world.map.features.fords) {
    const off = ((now * 10 + p.y * 7) % T) - T / 2;
    const y = p.y * T + T / 2 + Math.sin(p.x + now) * 4;
    g.lineBetween(p.x * T + T / 2 + off - 8, y, p.x * T + T / 2 + off + 8, y);
  }
}
