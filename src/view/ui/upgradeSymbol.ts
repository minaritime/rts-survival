import type Phaser from 'phaser';
import type { UpgradeKind } from '../../data/upgrades.ts';

/** 연구 기호 (연구 단추, 완료 알림) */
export type UpgradeSymbol = 'weapon' | 'shield';

export const UPGRADE_SYMBOLS: Readonly<Record<UpgradeKind, UpgradeSymbol>> = {
  infantryAttack: 'weapon',
  infantryArmor: 'shield',
};

/** 보병 공격 연구: 위로 선 총신 둘 / 보병 방어 연구: 방패 */
export function drawUpgradeSymbol(g: Phaser.GameObjects.Graphics, symbol: UpgradeSymbol, cx: number, cy: number, alpha: number): void {
  if (symbol === 'weapon') {
    g.fillStyle(0xff7a45, alpha);
    for (const dx of [-6, 6]) {
      g.fillRect(cx + dx - 2, cy - 15, 4, 20);
      g.fillRect(cx + dx - 4, cy + 3, 8, 6);
    }
    return;
  }
  g.fillStyle(0x69b1ff, alpha);
  g.fillTriangle(cx - 12, cy - 2, cx + 12, cy - 2, cx, cy + 14);
  g.fillRect(cx - 12, cy - 14, 24, 12);
  g.lineStyle(2, 0xe6f4ff, alpha);
  g.lineBetween(cx, cy - 12, cx, cy + 10);
}
