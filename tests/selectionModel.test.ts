import { describe, expect, test } from 'vitest';
import { createCreature, createTrainedUnit } from '../src/sim/entities.ts';
import { gaugeColor, gaugeRatio, pickedItems } from '../src/view/ui/selectionModel.ts';
import { iconKey, needsEnemyIconTint } from '../src/view/assets.ts';
import { newWorld } from './helpers.ts';

describe('선택 정보 그림 (11/25 사용자 요청: 체력을 막대로)', () => {
  test('내 유닛 → 괴물(foe) → 자원(체력 없음) 순서', () => {
    const world = newWorld();
    const first = world.units[0]!;
    const w = createTrainedUnit(world.nextId++, 'rifleman', { x: 14, y: 25 });
    world.units.push(w);
    const grazer = createCreature(world.nextId++, 'swarm', { x: 20, y: 20 });
    world.creatures.push(grazer);
    const mineral = world.nodes.find((n) => n.kind === 'mineral')!;
    const items = pickedItems(world, new Set([w.id, mineral.id, grazer.id, first.id]));
    expect(items.map((i) => i.id)).toEqual([first.id, w.id, grazer.id, mineral.id]);
    expect(items[0]!.icon).toBe('icon_worker');
    expect(items[2]!.foe).toBe(true);
    expect(items[3]!.hp).toBeNull();
    expect(items[3]!.icon).toBe('icon_mineral_0');
    // 붉은 아이콘은 거울 적만 (괴물은 제 그림)
    expect(items.map((i) => i.tinted)).toEqual([false, false, false, false]);
    // 장갑은 글 대신 정보 칸 아이콘 (11/29 사용자 요청). 자원은 없음
    expect(items.map((i) => i.armor)).toEqual(['light', 'light', 'light', null]);
  });

  test('거울 적 유닛은 적 전용 아이콘 (붉은 색 곱하기 없음)', () => {
    const world = newWorld();
    const foe = createTrainedUnit(world.nextId++, 'rifleman', { x: 14, y: 25 }, 'enemy');
    world.units.push(foe);
    const [item] = pickedItems(world, new Set([foe.id]));
    expect(item!.foe).toBe(true);
    expect(item!.icon).toBe('icon_rifleman_enemy');
    expect(item!.tinted).toBe(false);
  });

  test('적 건물도 전용 아이콘, 전용 그림이 없는 것(지휘관)만 붉은 색 곱하기', () => {
    expect(iconKey('commandCenter', true)).toBe('icon_command_center_enemy');
    expect(needsEnemyIconTint('commandCenter', true)).toBe(false);
    expect(iconKey('commander', true)).toBe('icon_commander');
    expect(needsEnemyIconTint('commander', true)).toBe(true);
    expect(needsEnemyIconTint('commander', false)).toBe(false);
  });

  test('막대 비율·색: 60% 넘으면 초록, 30% 넘으면 노랑, 그 아래 빨강. 음수·넘침은 자름', () => {
    expect(gaugeRatio({ value: -5, max: 100 })).toBe(0);
    expect(gaugeRatio({ value: 150, max: 100 })).toBe(1);
    expect(gaugeColor({ value: 80, max: 100 })).toBe(0x52c41a);
    expect(gaugeColor({ value: 50, max: 100 })).toBe(0xfaad14);
    expect(gaugeColor({ value: 10, max: 100 })).toBe(0xff4d4f);
  });
});
