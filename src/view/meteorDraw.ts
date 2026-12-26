import type Phaser from 'phaser';
import { TILE_SIZE } from '../data/constants.ts';
import { METEOR } from '../data/environment.ts';
import { METEOR_IMPACT_TICKS, visibleStrikes } from '../sim/meteor.ts';
import { isVisibleAt } from '../sim/vision.ts';
import { elapsedSeconds, type World } from '../sim/world.ts';

const MARK = 0xff4d4f;
const FIRE = 0xff7a45;
const ROCK = 0x5c4033;
const SCORCH = 0x140c08;
/** 바위가 하늘에서 보이기 시작하는 때 (떨어지기 몇 초 전) */
const FALL_SECONDS = 1.2;

/**
 * 운석 (11맵, sim/meteor.ts): 떨어질 3x3칸을 붉게 깜박이며 테두리 + 남은 초 대신 줄어드는 과녁,
 * 떨어지기 직전 불꼬리 바위가 비스듬히 내려오고, 떨어진 곳은 불빛이 번졌다가 그을음이 남아 옅어진다.
 * 미니맵 카메라에도 보인다 (떨어질 곳을 미니맵으로도 알 수 있게). 안개 속(내 시야 밖)은 안 그린다 (적 기지가 드러나지 않게).
 */
export function drawMeteors(ground: Phaser.GameObjects.Graphics, top: Phaser.GameObjects.Graphics, world: World): void {
  if (!world.meteor) return;
  const now = elapsedSeconds(world);
  const T = TILE_SIZE;
  const half = (METEOR.size / 2) * T;
  for (const s of world.meteor.impacts) {
    if (!isVisibleAt(world, Math.floor(s.x), Math.floor(s.y))) continue;
    const age = (world.tick - s.tick) / METEOR_IMPACT_TICKS;
    const cx = s.x * T;
    const cy = s.y * T;
    ground.fillStyle(SCORCH, 0.55 * (1 - age));
    ground.fillEllipse(cx, cy, half * 2.1, half * 1.6);
    if (age < 0.25) {
      const k = age / 0.25;
      top.fillStyle(FIRE, 0.7 * (1 - k));
      top.fillCircle(cx, cy, half * (0.6 + k * 0.9));
      top.fillStyle(0xffe58f, 0.8 * (1 - k));
      top.fillCircle(cx, cy, half * 0.45 * (1 - k * 0.5));
    }
  }
  for (const s of visibleStrikes(world, now)) {
    if (!isVisibleAt(world, Math.floor(s.x), Math.floor(s.y))) continue;
    const left = s.at - now;
    const cx = s.x * T;
    const cy = s.y * T;
    const pulse = 0.45 + 0.55 * Math.abs(Math.sin(now * (left < 2 ? 14 : 6)));
    ground.fillStyle(MARK, 0.22 * pulse);
    ground.fillRect(cx - half, cy - half, half * 2, half * 2);
    top.lineStyle(3, MARK, pulse);
    top.strokeRect(cx - half, cy - half, half * 2, half * 2);
    // 줄어드는 과녁: 떨어질 때가 가까울수록 작아진다
    const ring = half * Math.min(1, Math.max(0.15, left / METEOR.warnSeconds));
    top.lineStyle(2, MARK, 0.9);
    top.strokeCircle(cx, cy, ring);
    top.lineBetween(cx - 8, cy, cx + 8, cy);
    top.lineBetween(cx, cy - 8, cx, cy + 8);
    if (left < FALL_SECONDS) {
      // 왼쪽 위 하늘에서 비스듬히 내려오는 불꼬리 바위
      const k = 1 - left / FALL_SECONDS;
      const rx = cx - (1 - k) * T * 5;
      const ry = cy - (1 - k) * T * 9;
      top.fillStyle(FIRE, 0.75);
      top.fillTriangle(rx - T * 1.6, ry - T * 2.6, rx - 10, ry + 6, rx + 8, ry - 10);
      top.fillStyle(ROCK, 1);
      top.fillCircle(rx, ry, T * 0.45);
      top.fillStyle(0xffc069, 0.9);
      top.fillCircle(rx - 6, ry - 6, T * 0.15);
    }
  }
}
