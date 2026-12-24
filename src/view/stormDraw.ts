import Phaser from 'phaser';
import { STORM } from '../data/environment.ts';
import { stormWarning } from '../sim/storm.ts';
import { elapsedSeconds, type World } from '../sim/world.ts';
import { DEPTH } from './palette.ts';

/**
 * 폭풍 화면 (6맵, sim/storm.ts): 부는 동안 지도 위에 흙먼지 빛을 덮고 비스듬한 모래 줄기가 흘러간다.
 * 오기 직전(경고 동안)에는 옅게 시작해 점점 짙어진다. 미니맵에는 안 그린다.
 */
export interface StormDraw {
  update(world: World, timeMs: number): void;
}

const DUST = 0xb08a50;
const STREAK = 0xe8d2a0;
const DUST_ALPHA = 0.22;
const STREAKS = 70;

export function createStormDraw(scene: Phaser.Scene, minimapCamera: Phaser.Cameras.Scene2D.Camera): StormDraw {
  const g = scene.add.graphics().setDepth(DEPTH.fog + 1);
  minimapCamera.ignore(g);

  return {
    update(world, timeMs) {
      g.clear();
      if (!world.storm || world.outcome !== 'playing') return;
      const now = elapsedSeconds(world);
      const soon = stormWarning(world, now);
      // 경고 30초 동안 0 → 0.35, 부는 동안 1
      const strength = world.storm.active ? 1 : soon !== null ? 0.35 * (1 - soon / STORM.warnSeconds) : 0;
      if (strength <= 0) return;
      const view = scene.cameras.main.worldView;
      g.fillStyle(DUST, DUST_ALPHA * strength);
      g.fillRect(view.x, view.y, view.width, view.height);
      // 모래 줄기: 화면 안 고정된 자리에서 시간에 따라 오른쪽 아래로 흐른다 (난수 없이 i 로 자리를 정함)
      const span = view.width + view.height;
      g.lineStyle(2, STREAK, 0.45 * strength);
      for (let i = 0; i < STREAKS; i++) {
        const lane = ((i * 7919) % 1000) / 1000;
        const speed = 0.35 + ((i * 104729) % 100) / 250;
        const run = ((timeMs * speed) / 1000 + lane) % 1;
        const along = run * span;
        const x = view.x + ((lane * 1.7 + along / span) % 1) * view.width;
        const y = view.y + ((i * 0.6180339) % 1) * view.height;
        const len = 18 + (i % 5) * 6;
        g.lineBetween(x, y, x + len, y + len * 0.35);
      }
    },
  };
}
