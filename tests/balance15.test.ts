import { expect, test } from 'vitest';
import { FIFTEEN_MINUTES, holdsRecommended, report, runFed } from './stage1Model.ts';
import { newWorld } from './helpers.ts';

test('지휘관 혼자 (건물 없음): 15분 안에 죽는다', () => {
  const world = newWorld();
  world.waves.enabled = true;
  runFed(world, FIFTEEN_MINUTES);
  console.info(report('지휘관 혼자', world));
  expect(world.outcome).toBe('defeat');
});

// 다섯 판을 나눠 두 파일에서 함께 돌린다 (balance15b.test.ts). 전에는 5판 중 4판이면 됐는데 12/21 이동을 고친 뒤 다섯 판 다 버틴다
test('1맵 권장 수비: 15분 버틴다 (1, 2판)', () => {
  expect([0, 1].map(holdsRecommended)).toEqual([true, true]);
}, 15000);
