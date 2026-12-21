import { expect, test } from 'vitest';
import { simulateDefense } from './defenseModel.ts';

// 두 판을 한 파일에 두면 차례로 돌아 느려서 파일을 나눴다
test('2스테이지: 9분에 확장하고 병력을 늘리면 18분을 버틴다', () => {
  const r = simulateDefense({ expandAt: 540, turretShare: 0.05 }, 1);
  expect(r.survived).toBe(true);
}, 30000);
