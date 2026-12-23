import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../src/data/buildings.ts';
import { commandBuild, commandCancelBuild } from '../src/sim/commands.ts';
import { isWalkable } from '../src/sim/world.ts';
import { commander, newWorld, run } from './helpers.ts';

describe('짓는 중 취소', () => {
  it('자리를 비우고 미네랄 75% 를 돌려받고, 짓던 일꾼은 선다', () => {
    const w = newWorld();
    w.stock.mineral = 1000;
    const me = commander(w);
    const fire = commandBuild(w, [me.id], 'barricade', { x: 16, y: 20 })!;
    run(w, 3);
    const before = w.stock.mineral;
    expect(commandCancelBuild(w, fire.id)).toBe(true);
    expect(w.stock.mineral).toBe(before + Math.floor(BUILDINGS.barricade.mineral * 0.75));
    expect(w.buildings.includes(fire)).toBe(false);
    expect(isWalkable(w, 16, 20)).toBe(true);
    run(w, 1);
    expect(me.order.type).toBe('idle');
  });

  it('다 지은 건물은 취소 못 함', () => {
    const w = newWorld();
    w.stock.mineral = 1000;
    const me = commander(w);
    const again = commandBuild(w, [me.id], 'barricade', { x: 16, y: 20 })!;
    run(w, 30);
    expect(again.complete).toBe(true);
    expect(commandCancelBuild(w, again.id)).toBe(false);
  });
});
