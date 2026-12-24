import { expect, test } from 'vitest';
import { simulateDefense } from './defenseModel.ts';

// 두 판을 한 파일에 두면 차례로 돌아 느려서 파일을 나눴다
// 2026-12-22 새 2맵: 앞마당이 본진에 붙어 세 방향 괴물이 한 전선으로 모인다. 병력만으로는 빠듯하고 구멍에 포탑을 세워야 넉넉하다
test('2스테이지: 9분에 앞마당을 먹고 구멍에 포탑을 세우면 18분을 버틴다', () => {
  const r = simulateDefense({ expandAt: 540, turretShare: 0.25 }, 2);
  expect(r.survived).toBe(true);
}, 120000);
