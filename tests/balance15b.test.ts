import { expect, test } from 'vitest';
import { holdsRecommended } from './stage1Model.ts';

test('1맵 권장 수비: 15분 버틴다 (3, 4, 5판)', () => {
  expect([2, 3, 4].map(holdsRecommended)).toEqual([true, true, true]);
}, 15000);
