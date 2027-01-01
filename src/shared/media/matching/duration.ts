export const DISQUALIFY_DELTA_MS = 15_000;
export function durationDelta(left?:number|null,right?:number|null):number|undefined{
  return left&&right?Math.abs(left-right):undefined;
}
const SCORE_BANDS: Array<[number,number]> = [[3000,30],[5000,22],[8000,12],[12000,2],[DISQUALIFY_DELTA_MS,-20]];
export function durationScore(delta:number|undefined):number{
  if(delta===undefined) return 10;
  for(const [limit,score] of SCORE_BANDS) if(delta<=limit) return score;
  return -100;
}
