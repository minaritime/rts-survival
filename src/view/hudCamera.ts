import Phaser from 'phaser';

/**
 * 화면 정보(HUD)만 그리는 카메라 (2026-12-21). 지도를 멀리서 보려고 주 카메라를 줄여도 글자·버튼은 그대로 있게 나눴다.
 * - 새로 만든 물체는 모두 지도 것으로 보고 이 카메라에서 뺀다. HUD 물체는 makeFixer(ui/widgets.ts)가 반대로 돌려놓는다
 * - 카메라 차례: 주 → HUD → 미니맵 (미니맵이 아래 판 위에 보이게). 그래서 미니맵보다 먼저 만들어야 한다
 */
const HUD_CAMERA = 'hud';

export function createHudCamera(scene: Phaser.Scene): Phaser.Cameras.Scene2D.Camera {
  const camera = scene.cameras.add(0, 0, scene.scale.width, scene.scale.height).setName(HUD_CAMERA);
  const hide = (obj: Phaser.GameObjects.GameObject): void => {
    camera.ignore(obj);
  };
  scene.children.list.forEach(hide);
  scene.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, hide);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, hide));
  return camera;
}

/** 이 물체를 HUD 카메라에만 보이게 */
export function showOnHudOnly(scene: Phaser.Scene, obj: Phaser.GameObjects.GameObject): void {
  const camera = scene.cameras.getCamera(HUD_CAMERA);
  if (!camera) return;
  obj.cameraFilter &= ~camera.id;
  scene.cameras.main.ignore(obj);
}
