import Phaser from 'phaser';
import type { Cursor } from './cursor.ts';
import { HUB_LABEL, openHub } from './hub.ts';
import { DEPTH } from './palette.ts';
import { COLOR, FONT, RADIUS, textStyle } from './ui/tokens.ts';
import { makeFixer } from './ui/widgets.ts';

/**
 * 시작 화면과 일시정지 화면.
 * - 처음: "시작" 을 누르면 마우스를 가두고 게임 시작 (브라우저 규칙상 잠금은 클릭이 있어야 걸림)
 * - ESC: 브라우저가 잠금을 풀면 일시정지. 이때만 마우스가 화면 밖으로 나갈 수 있다
 * - 메뉴 버튼·F10: 잠금을 풀고 일시정지
 * - "계속하기" 를 누르면 다시 가두고 이어서
 * - 아래 줄: 판 고르기 (지금 판은 강조, 다른 판을 누르면 그 판으로 새로 시작)
 * - 맨 아래: 메인화면(게임 모음)으로 나가기
 */
export interface PauseMenu {
  /** 게임 시간이 흐르는 중인지 */
  readonly running: boolean;
  /** 메뉴 버튼·F10 */
  requestPause(): void;
  layout(width: number, height: number): void;
}

export const PAUSE_BUTTON_NAME = 'pause-button';
export const HUB_BUTTON_NAME = 'hub-button';
const DIALOG = { width: 440, height: 344 } as const;

/** 판 고르기 줄의 한 칸 */
export interface StageChoice {
  readonly label: string;
  readonly current: boolean;
  readonly pick: () => void;
}
const BUTTON_COLOR = '#1677ff';
const BUTTON_HOVER = '#4096ff';

/** 너비 목록을 한 줄 maxWidth 안에 들도록 고르게 줄로 나눈다 */
export function stageRows(widths: readonly number[], gap: number, maxWidth: number): number[][] {
  const total = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
  const count = Math.max(1, Math.ceil(total / Math.max(1, maxWidth)));
  const perRow = Math.ceil(widths.length / count);
  const rows: number[][] = [];
  for (let i = 0; i < widths.length; i += perRow) rows.push(widths.slice(i, i + perRow));
  return rows;
}

export function createPauseMenu(
  scene: Phaser.Scene,
  cursor: Cursor,
  minimapCamera: Phaser.Cameras.Scene2D.Camera,
  heading: string,
  stages: readonly StageChoice[] = [],
): PauseMenu {
  let running = false;
  const fix = makeFixer(minimapCamera, DEPTH.pause);

  const shade = fix(scene.add.rectangle(0, 0, 10, 10, 0x000000, 0.55).setOrigin(0, 0));
  const dialog = fix(scene.add.graphics());
  const title = fix(scene.add.text(0, 0, '', { ...textStyle(FONT.large), fontStyle: 'bold' }).setOrigin(0.5));
  const button = fix(
    scene.add
      .text(0, 0, '', {
        ...textStyle(FONT.number, '#ffffff'),
        fontStyle: 'bold',
        backgroundColor: BUTTON_COLOR,
        padding: { x: 32, y: 10 },
      })
      .setOrigin(0.5)
      .setName(PAUSE_BUTTON_NAME)
      .setInteractive({ useHandCursor: true }),
  );
  const note = fix(
    scene.add
      .text(0, 0, '게임 중에는 마우스가 화면 밖으로 나가지 않습니다.\nESC 를 누르면 일시정지하고 마우스를 꺼낼 수 있습니다', {
        ...textStyle(FONT.body, COLOR.textSecondary),
        align: 'center',
        lineSpacing: 4,
      })
      .setOrigin(0.5),
  );
  const stageButtons = stages.map((s) => {
    const t = fix(
      scene.add
        .text(0, 0, s.label, {
          ...textStyle(FONT.body, s.current ? '#ffffff' : COLOR.textSecondary),
          fontStyle: s.current ? 'bold' : 'normal',
          backgroundColor: s.current ? '#262626' : '#1a1a1a',
          padding: { x: 12, y: 6 },
        })
        .setOrigin(0.5),
    );
    if (!s.current) {
      t.setInteractive({ useHandCursor: true });
      t.on('pointerover', () => t.setColor('#ffffff'));
      t.on('pointerout', () => t.setColor(COLOR.textSecondary));
      t.on('pointerup', (pointer: Phaser.Input.Pointer) => {
        if (pointer.leftButtonReleased() && !running) s.pick();
      });
    }
    return t;
  });
  const hubButton = fix(
    scene.add
      .text(0, 0, `← ${HUB_LABEL}`, { ...textStyle(FONT.body, COLOR.textSecondary), padding: { x: 12, y: 6 } })
      .setOrigin(0.5)
      .setName(HUB_BUTTON_NAME)
      .setInteractive({ useHandCursor: true }),
  );
  hubButton.on('pointerover', () => hubButton.setColor('#ffffff'));
  hubButton.on('pointerout', () => hubButton.setColor(COLOR.textSecondary));
  hubButton.on('pointerup', (pointer: Phaser.Input.Pointer) => {
    if (pointer.leftButtonReleased() && !running) openHub();
  });
  const parts = [shade, dialog, title, button, note, ...stageButtons, hubButton];

  const show = (heading: string, label: string): void => {
    title.setText(heading);
    button.setText(label);
    for (const p of parts) p.setVisible(true);
  };
  const hide = (): void => {
    for (const p of parts) p.setVisible(false);
  };

  const resume = (): void => {
    running = true;
    hide();
    cursor.lock(); // 못 가두는 곳(?nolock, 거절)이면 그냥 마우스를 풀어 둔 채 진행
  };
  const pause = (): void => {
    if (!running) return;
    running = false;
    show('일시정지', '계속하기');
  };

  button.on('pointerover', () => button.setBackgroundColor(BUTTON_HOVER));
  button.on('pointerout', () => button.setBackgroundColor(BUTTON_COLOR));
  // 누를 때 재개하면 같은 클릭이 지도 클릭(선택 해제)으로도 처리된다. 뗄 때 재개한다 (떼기도 잠금에 필요한 사용자 동작)
  button.on('pointerup', (pointer: Phaser.Input.Pointer) => {
    if (pointer.leftButtonReleased() && !running) resume();
  });

  cursor.onLockChange((locked) => {
    if (!locked) pause();
  });
  // 잠금이 없는 때(?nolock 등)에도 ESC 로 일시정지
  scene.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC).on('down', () => {
    if (!cursor.locked) pause();
  });
  // 진행 중인데 잠금이 풀려 있으면(재잠금이 거절된 경우) 화면을 누를 때 다시 가둔다
  scene.input.on('pointerdown', () => {
    if (running && !cursor.locked) cursor.lock();
  });

  const menu: PauseMenu = {
    get running() {
      return running;
    },
    requestPause() {
      // 잠겨 있으면 풀기만 한다. 풀리면 onLockChange 가 일시정지를 건다
      if (cursor.locked) document.exitPointerLock();
      else pause();
    },
    layout(width, height) {
      shade.setSize(width, height);
      const x = (width - DIALOG.width) / 2;
      const y = (height - DIALOG.height) / 2;
      dialog.clear();
      dialog.fillStyle(COLOR.panelRaised, 0.96);
      dialog.fillRoundedRect(x, y, DIALOG.width, DIALOG.height, RADIUS.dialog);
      dialog.lineStyle(1, COLOR.border, 1);
      dialog.strokeRoundedRect(x + 0.5, y + 0.5, DIALOG.width - 1, DIALOG.height - 1, RADIUS.dialog);
      title.setPosition(width / 2, y + 48);
      button.setPosition(width / 2, y + 120);
      note.setPosition(width / 2, y + 190);
      // 판 고르기 버튼: 창 너비를 넘으면 여러 줄로 (판이 늘어 한 줄이 1000px 를 넘음)
      const gap = 8;
      const rows = stageRows(stageButtons.map((t) => t.width), gap, width - 40);
      const rowHeight = 36;
      const top = y + 256 - ((rows.length - 1) * rowHeight) / 2;
      let index = 0;
      rows.forEach((rowWidths, r) => {
        const total = rowWidths.reduce((sum, w) => sum + w, 0) + gap * (rowWidths.length - 1);
        let left = width / 2 - total / 2;
        for (const w of rowWidths) {
          stageButtons[index]!.setPosition(left + w / 2, top + r * rowHeight);
          left += w + gap;
          index += 1;
        }
      });
      hubButton.setPosition(width / 2, top + (rows.length - 1) * rowHeight + 50);
    },
  };
  menu.layout(scene.scale.width, scene.scale.height);
  show(heading, '시작');
  return menu;
}
