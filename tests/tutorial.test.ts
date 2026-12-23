import { describe, expect, test } from 'vitest';
import { TUTORIAL_RULES } from '../src/data/tutorial.ts';
import { MAP1_ROWS } from '../src/maps/map1.ts';
import { commandBuild, commandGather, commandTrain } from '../src/sim/commands.ts';
import { parseMap } from '../src/sim/mapLoader.ts';
import { createWorld } from '../src/sim/world.ts';
import {
  QUESTS,
  startTutorial,
  stepTutorial,
  viewTutorial,
  COMPLETE_SHOW_MS,
  FINAL_SHOW_MS,
  type TutorialInput,
  type TutorialState,
} from '../src/tutorial/quests.ts';
import { node, runUntil } from './helpers.ts';

/** 실제 튜토리얼과 같은 판: 1맵, 시작 기지(사령부 + 일꾼 4), 튜토리얼 규칙 */
function makeInput(): TutorialInput {
  const world = createWorld(parseMap(MAP1_ROWS));
  world.tutorialRules = true;
  return { world, selectedIds: new Set(), cameraTravelTiles: 0 };
}

const workerOf = (input: TutorialInput) => input.world.units.find((u) => u.kind === 'worker' && u.owner === 'player')!;

/** 지금 목표를 끝냈다고 보고 다음 목표로 넘어갈 때까지 시간을 흘린다 */
function advance(state: TutorialState, input: TutorialInput, now: number): { state: TutorialState; now: number } {
  const marked = stepTutorial(state, input, now);
  expect(marked.doneAtMs).toBe(now);
  const later = now + COMPLETE_SHOW_MS;
  return { state: stepTutorial(marked, input, later), now: later };
}

describe('튜토리얼 목표 순서', () => {
  test('일꾼 선택 → 미네랄 → 잔해 → 지도 → 일꾼 뽑기 → 병영 → 소총병', () => {
    expect(QUESTS.map((q) => q.id)).toEqual(['select', 'mineral', 'debris', 'camera', 'train-worker', 'build-barracks', 'train-rifleman']);
  });

  test('처음에는 1번 목표, 화살표는 일꾼', () => {
    const input = makeInput();
    const view = viewTutorial(startTutorial(input), input, 0);
    expect(view).toMatchObject({ index: 0, total: QUESTS.length, done: false, target: { kind: 'unit', id: workerOf(input).id } });
    expect(view?.title).toContain('일꾼');
  });

  test('해내기 전에는 넘어가지 않는다', () => {
    const input = makeInput();
    const state = stepTutorial(startTutorial(input), input, 5000);
    expect(state.index).toBe(0);
    expect(state.doneAtMs).toBeNull();
  });

  test('해내면 잠깐 완료를 보여 준 뒤 다음 목표로', () => {
    const input = makeInput();
    let state = startTutorial(input);
    input.selectedIds = new Set([workerOf(input).id]);
    state = stepTutorial(state, input, 1000);
    expect(viewTutorial(state, input, 1000)?.done).toBe(true);
    state = stepTutorial(state, input, 1000 + COMPLETE_SHOW_MS - 1);
    expect(state.index).toBe(0);
    state = stepTutorial(state, input, 1000 + COMPLETE_SHOW_MS);
    expect(state.index).toBe(1);
    expect(viewTutorial(state, input, 1000 + COMPLETE_SHOW_MS)?.done).toBe(false);
  });

  test('지금 목표 전에 해 둔 일은 세지 않는다 (목표가 시작될 때 기준)', () => {
    const input = makeInput();
    input.world.stats.workerMineral = 8; // 선택 목표 중에 미리 나른 미네랄
    const picked = { ...input, selectedIds: new Set([workerOf(input).id]) };
    let { state } = advance(startTutorial(picked), picked, 0);
    expect(state.index).toBe(1);
    state = stepTutorial(state, input, 99999);
    expect(state.doneAtMs).toBeNull();
    input.world.stats.workerMineral = 16;
    state = stepTutorial(state, input, 100000);
    expect(state.doneAtMs).toBe(100000);
  });
});

describe('튜토리얼 끝까지', () => {
  test('실제 게임 상태로 전부 해내면 마지막 안내를 보여 주고 사라진다', () => {
    const input = makeInput();
    const world = input.world;
    const worker = workerOf(input);
    let state = startTutorial(input);
    let now = 0;

    // 1. 일꾼 선택
    input.selectedIds = new Set([worker.id]);
    ({ state, now } = advance(state, input, now));

    // 2. 미네랄: 화살표가 가리키는 덩어리를 캐서 사령부까지 나른다
    const mineralTarget = viewTutorial(state, input, now)?.target;
    if (mineralTarget?.kind !== 'tile') throw new Error('미네랄 화살표 없음');
    expect(node(world, mineralTarget.x, mineralTarget.y).kind).toBe('mineral');
    commandGather(world, [worker.id], node(world, mineralTarget.x, mineralTarget.y).id);
    runUntil(world, () => world.stats.workerMineral > 0, 30);
    ({ state, now } = advance(state, input, now));

    // 3. 잔해
    const debrisTarget = viewTutorial(state, input, now)?.target;
    if (debrisTarget?.kind !== 'tile') throw new Error('잔해 화살표 없음');
    commandGather(world, [worker.id], node(world, debrisTarget.x, debrisTarget.y).id);
    runUntil(world, () => world.stats.debrisLooted > 0, 60);
    ({ state, now } = advance(state, input, now));

    // 4. 지도 둘러보기: 화살표는 미니맵
    expect(viewTutorial(state, input, now)?.target).toEqual({ kind: 'minimap' });
    input.cameraTravelTiles = 5;
    expect(stepTutorial(state, input, now).doneAtMs).toBeNull();
    input.cameraTravelTiles = 13;
    const beforeGrant = world.stock.mineral;
    ({ state, now } = advance(state, input, now));

    // 5. 일꾼 뽑기: 들어가면 미네랄을 준다 (튜토리얼은 빠르게), 화살표는 사령부
    expect(world.stock.mineral).toBe(beforeGrant + TUTORIAL_RULES.chapterTwoMineral);
    const cc = world.buildings.find((b) => b.kind === 'commandCenter')!;
    expect(viewTutorial(state, input, now)?.target).toEqual({ kind: 'tile', x: cc.x + 1, y: cc.y + 1 });
    expect(commandTrain(world, cc.id, 'worker')).toBe(true);
    runUntil(world, () => world.stats.unitsTrained > 0, 30);
    ({ state, now } = advance(state, input, now));

    // 6. 병영: 화살표가 가리키는 자리에 짓는다
    const barracksTarget = viewTutorial(state, input, now)?.target;
    if (barracksTarget?.kind !== 'tile') throw new Error('병영 자리 화살표 없음');
    const barracks = commandBuild(world, [worker.id], 'barracks', { x: barracksTarget.x - 1, y: barracksTarget.y - 1 });
    expect(barracks).not.toBeNull();
    runUntil(world, () => barracks!.complete, 60);
    ({ state, now } = advance(state, input, now));

    // 7. 소총병
    expect(commandTrain(world, barracks!.id, 'rifleman')).toBe(true);
    runUntil(world, () => world.units.some((u) => u.kind === 'rifleman'), 30);
    ({ state, now } = advance(state, input, now));

    expect(state.finishedAtMs).not.toBeNull();
    expect(viewTutorial(state, input, now)?.title).toContain('완료');
    expect(viewTutorial(state, input, now + FINAL_SHOW_MS)).toBeNull();
  });

  test('잔해가 하나도 없으면 화살표가 없다', () => {
    const input = makeInput();
    for (const n of input.world.nodes) if (n.kind === 'debris') n.amount = 0;
    const state = { ...startTutorial(input), index: 2 };
    expect(viewTutorial(state, input, 0)?.target).toBeNull();
  });

  test('사령부가 없으면 가장 가까운 대상을 못 정해 화살표가 없다', () => {
    const input = makeInput();
    input.world.buildings.length = 0;
    const state = { ...startTutorial(input), index: 1 };
    expect(viewTutorial(state, input, 0)?.target).toBeNull();
  });
});
