import type { Stock } from './world.ts';

/** 값 (미네랄 + 가스 + 결정). 결정은 없으면 0 */
export interface Cost {
  readonly mineral: number;
  readonly gas: number;
  readonly crystal?: number;
}

export function costOf(spec: { readonly mineral: number; readonly gas?: number; readonly crystal?: number }): Cost {
  return { mineral: spec.mineral, gas: spec.gas ?? 0, crystal: spec.crystal ?? 0 };
}

export function canAfford(stock: Stock, cost: Cost): boolean {
  return stock.mineral >= cost.mineral && stock.gas >= cost.gas && stock.crystal >= (cost.crystal ?? 0);
}

/** 값을 치른다 (모자라면 false, 아무것도 안 뺌) */
export function pay(stock: Stock, cost: Cost): boolean {
  if (!canAfford(stock, cost)) return false;
  stock.mineral -= cost.mineral;
  stock.gas -= cost.gas;
  stock.crystal -= cost.crystal ?? 0;
  return true;
}

/** 돌려준다. ratio 만큼 (내림) */
export function refund(stock: Stock, cost: Cost, ratio = 1): void {
  stock.mineral += Math.floor(cost.mineral * ratio);
  stock.gas += Math.floor(cost.gas * ratio);
  stock.crystal += Math.floor((cost.crystal ?? 0) * ratio);
}

/** 모자란 양 (없으면 0) */
export function shortfall(stock: Stock, cost: Cost): Cost {
  return {
    mineral: Math.max(0, cost.mineral - stock.mineral),
    gas: Math.max(0, cost.gas - stock.gas),
    crystal: Math.max(0, (cost.crystal ?? 0) - stock.crystal),
  };
}
