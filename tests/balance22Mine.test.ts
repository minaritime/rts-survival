import { expect, test } from 'vitest';
import { STAGE12_WAVES } from '../src/data/monsters.ts';
import { MAP12_LAYOUT, simulateDefense } from './defenseModel.ts';

// 12맵 폐광 (12/27): 밤·운석에도 5:30 에 앞마당을 먹고 서·동 굴 입구와 앞마당 서·동 입구를 지키면 22분을 버틴다 (시드 1~4 모두).
// 본진만 지키면 15:33~19:45 에 뚫린다
test('12스테이지: 앞마당까지 넓혀 지키면 22분을 버틴다', () => {
  const r = simulateDefense({ expandAt: 330, turretShare: 0.25 }, 1, STAGE12_WAVES, MAP12_LAYOUT);
  expect(r.survived).toBe(true);
}, 180000);

test('12스테이지: 본진만 지키면 뚫린다', () => {
  const r = simulateDefense({ expandAt: null, turretShare: 0.25 }, 1, STAGE12_WAVES, MAP12_LAYOUT);
  expect(r.survived).toBe(false);
}, 180000);
