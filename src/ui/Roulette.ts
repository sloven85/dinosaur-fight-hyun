/** 랜덤 칸을 골랐을 때 여러 칸을 빠르게 넘기다가 점점 느려지며 하나에 멈춘다. */
export class Roulette {
  /** 지금 보여 줄 칸. */
  current: number;
  private time = 0;
  private next = 0;
  private readonly target: number;

  constructor(private readonly pool: readonly number[], private readonly random: () => number = Math.random) {
    this.target = this.draw();
    this.current = this.draw();
  }

  /** 멈추면 true. 보여 주는 칸이 바뀐 순간에는 onTick을 부른다. */
  step(dt: number, onTick?: () => void): boolean {
    this.time += dt;
    if (this.time >= ROULETTE_SECONDS) {
      this.current = this.target;
      return true;
    }
    if (this.time < this.next) return false;
    this.next = this.time + 0.04 + 0.12 * (this.time / ROULETTE_SECONDS) ** 2;
    // 같은 칸이 잇달아 나오면 멈춘 것처럼 보이니 다음 칸으로 넘긴다.
    const spot = this.draw();
    this.current = spot === this.current ? this.pool[(this.pool.indexOf(spot) + 1) % this.pool.length] : spot;
    onTick?.();
    return false;
  }

  private draw(): number {
    return this.pool[Math.floor(this.random() * this.pool.length)];
  }
}

export const ROULETTE_SECONDS = 0.9;
