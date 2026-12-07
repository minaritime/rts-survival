import Phaser from 'phaser';
import type { World } from '../sim/world.ts';
import { DEPTH } from './palette.ts';

/** 안 가 본 곳 / 가 봤지만 지금 안 보이는 곳의 어둡기 (0~255) */
const UNEXPLORED_ALPHA = 250;
const EXPLORED_ALPHA = 140;
/** 밤에 보이는 곳도 살짝 어둡게 (낮과 밤이 한눈에 갈리게) */
const NIGHT_VISIBLE_ALPHA = 70;
const FOG_KEY = 'fog';

export interface FogLayer {
  update(world: World): void;
}

/**
 * 안개 (sim/vision.ts 를 그림). 칸 하나 = 1 픽셀인 작은 그림을 지도 크기로 늘려 붙인다.
 * 늘릴 때 부드럽게 섞이므로 시야 끝이 칸 모양으로 각지지 않는다.
 * 미니맵은 같은 장면을 보는 카메라라서 안개도 같이 보인다.
 */
export function createFogLayer(scene: Phaser.Scene, world: World, worldWidth: number, worldHeight: number): FogLayer {
  const { width, height } = world.map.grid;
  if (scene.textures.exists(FOG_KEY)) scene.textures.remove(FOG_KEY);
  const texture = scene.textures.createCanvas(FOG_KEY, width, height);
  if (!texture) throw new Error('안개 그림을 만들 수 없음');
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  // 픽셀 x 의 가운데가 칸 x 의 가운데((x + 0.5) * 칸 크기)에 온다
  const image = scene.add.image(0, 0, FOG_KEY).setOrigin(0, 0).setDisplaySize(worldWidth, worldHeight).setDepth(DEPTH.fog);
  let drawn = -1;
  let drawnNight = false;

  const redraw = (w: World): void => {
    const v = w.vision!;
    const night = w.night?.active ?? false;
    const ctx = texture.getContext();
    const data = ctx.createImageData(width, height);
    for (let i = 0; i < width * height; i++) {
      const a = v.visible[i] ? (night ? NIGHT_VISIBLE_ALPHA : 0) : v.explored[i] ? EXPLORED_ALPHA : UNEXPLORED_ALPHA;
      data.data[i * 4 + 3] = a;
    }
    ctx.putImageData(data, 0, 0);
    texture.refresh();
    drawn = v.version;
    drawnNight = night;
  };

  return {
    update(w) {
      image.setVisible(w.vision !== null);
      if (!w.vision) return;
      if (w.vision.version !== drawn || (w.night?.active ?? false) !== drawnNight) redraw(w);
    },
  };
}
