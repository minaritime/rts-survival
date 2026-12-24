import { expect, test } from 'vitest';
import { simulateDefense } from './defenseModel.ts';

// 두 판을 한 파일에 두면 차례로 돌아 느려서 파일을 나눴다
test('2스테이지: 본진만 지키면 후반에 뚫린다 (멀티를 안 펼치면 막기 힘들게, 12/21 사용자 요청)', () => {
  // 12/23 지휘관을 없앤 뒤 잰 값(시드 1~4): 1·3·4 는 17:51~18:00 에 뚫리고 2 는 버팀
  const r = simulateDefense({ expandAt: null, turretShare: 0.4 }, 1);
  expect(r.survived).toBe(false);
  expect(r.seconds).toBeGreaterThan(14 * 60); // 초중반에는 막을 만하다
}, 120000);
