import data from '../data/scoring.json';

/** Team score with a kill chain that raises the multiplier. */
export class Score {
  value = 0;
  chain = 0;
  chainTicksLeft = 0;

  get multiplier(): number {
    return Math.min(data.maxMultiplier, 1 + Math.floor(this.chain / data.killsPerMultiplier));
  }

  /** Scores a kill at the current multiplier, then extends the chain. */
  kill(points: number): number {
    const gained = points * this.multiplier;
    this.value += gained;
    this.chain++;
    this.chainTicksLeft = data.chainTicks;
    return gained;
  }

  /** Flat points that ignore the multiplier. */
  add(points: number): void {
    this.value += points;
  }

  tick(): void {
    if (this.chainTicksLeft > 0 && --this.chainTicksLeft === 0) this.chain = 0;
  }

  breakChain(): void {
    this.chain = 0;
    this.chainTicksLeft = 0;
  }

  /** Every continue, solo or co-op, costs the team the same share of its score. */
  payForContinue(): void {
    this.value = Math.floor((this.value * data.continueScoreScale) / 10) * 10;
    this.breakChain();
  }
}

export interface ClearBonus {
  clear: number;
  lives: number;
  time: number;
  total: number;
}

export function clearBonus(livesLeft: number, seconds: number, par = data.parSeconds): ClearBonus {
  const clear = data.clearPoints;
  const lives = livesLeft * data.lifePoints;
  const time = Math.max(0, Math.floor(par - seconds)) * data.pointsPerSecondUnderPar;
  return { clear, lives, time, total: clear + lives + time };
}
