import { expect, test } from 'vitest';
import { STAGE8_WAVES } from '../src/data/monsters.ts';
import { MAP8_LAYOUT, simulateDefense } from './defenseModel.ts';

// 8맵 산악 (12/26): 밤에도 본진 길목 셋(북·서·동)을 포탑·병력으로 지키면 20분을 버틴다 (시드 1~6 중 5판)
test('8스테이지: 본진 길목만 지켜도 20분을 버틴다', () => {
  const r = simulateDefense({ expandAt: null, turretShare: 0.25 }, 1, STAGE8_WAVES, MAP8_LAYOUT);
  expect(r.survived).toBe(true);
}, 120000);
