import type Phaser from 'phaser';
import type { ScreenPoint } from './coords.ts';

/** 멀리 보기 (2026-12-21 사용자 요청: 시점이 너무 가까워 전체 현황을 보기 힘듦). 1 = 그림 원래 크기 */
const DEFAULT_ZOOM = 0.7;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.1;
/** 휠 한 칸에 바뀌는 비율 */
const WHEEL_STEP = 1.1;

/** 고른 확대율은 판을 새로 시작해도 이어진다 */
let chosen = DEFAULT_ZOOM;

export interface ZoomControl {
  /** 창 크기가 바뀌었을 때 확대율·카메라 경계를 다시 맞춘다 */
  layout(): void;
}

/**
 * 마우스 휠로 멀리·가까이. 커서가 가리키던 땅이 그대로 커서 밑에 남는다.
 * 지도보다 넓게는 줄이지 않는다 (옆이 검게 비지 않게).
 */
export function createZoomControl(
  scene: Phaser.Scene,
  world: { readonly width: number; readonly height: number },
  bottomPanelHeight: number,
  cursorAt: () => ScreenPoint,
  isActive: () => boolean,
): ZoomControl {
  const cam = scene.cameras.main;

  const apply = (zoom: number): void => {
    const min = Math.max(MIN_ZOOM, cam.width / world.width);
    const z = Math.min(Math.max(MAX_ZOOM, min), Math.max(min, zoom));
    cam.setZoom(z);
    // 아래 판이 지도 끝을 가리지 않게 그 높이만큼 더 내려갈 수 있게 한다 (위 줄은 바탕이 없어 안 가림)
    cam.setBounds(0, 0, world.width, world.height + bottomPanelHeight / z);
  };

  scene.input.on('wheel', (_p: unknown, _over: unknown, _dx: number, dy: number) => {
    if (!isActive() || dy === 0) return;
    const at = cursorAt();
    const before = toWorld(cam, at);
    apply(cam.zoom * (dy > 0 ? 1 / WHEEL_STEP : WHEEL_STEP));
    chosen = cam.zoom;
    const after = toWorld(cam, at);
    cam.scrollX += before.x - after.x;
    cam.scrollY += before.y - after.y;
  });

  apply(chosen);
  return { layout: () => apply(chosen) };
}

/** 화면 좌표 → 지도 픽셀. cam.getWorldPoint 는 한 프레임 전 확대율로 셈하므로 직접 센다 */
function toWorld(cam: Phaser.Cameras.Scene2D.Camera, p: ScreenPoint): { x: number; y: number } {
  return {
    x: cam.scrollX + cam.width / 2 + (p.x - cam.width / 2) / cam.zoom,
    y: cam.scrollY + cam.height / 2 + (p.y - cam.height / 2) / cam.zoom,
  };
}
