/**
 * 이펙트용 작은 도트 판. 도형을 칸에 채운 뒤 공룡 그림처럼 어두운 테두리를 자동으로 둘러 찍는다.
 * 색 번호(1부터)는 그릴 때 넘기는 색 목록의 순서다.
 */
export type Pt = readonly [number, number];
export const RIM = '#120a1c';
const ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export class Ink {
  private readonly cells: Uint8Array;
  /** 이 줄 아래(땅속)로는 그리지 않는다. */
  floor = 1e9;
  /** poly 도형을 기울이는 각도. */
  tilt = 0;
  private x0 = 1e9; private y0 = 1e9; private x1 = -1; private y1 = -1;

  /** ox·oy = 판 안에서 (0, 0)이 놓일 칸. */
  constructor(readonly w: number, readonly h: number, readonly ox = w >> 1, readonly oy = h >> 1) {
    this.cells = new Uint8Array(w * h);
  }

  get blank(): boolean { return this.x1 < 0; }

  /** 채운 칸 수(테스트용). */
  get filled(): number { return this.cells.reduce((n, c) => n + (c ? 1 : 0), 0); }

  clear(): void {
    if (!this.blank) this.cells.fill(0);
    this.x0 = this.y0 = 1e9;
    this.x1 = this.y1 = -1;
    this.floor = 1e9;
    this.tilt = 0;
  }

  private row(y: number, a: number, b: number, tone: number): void {
    // 테두리가 들어갈 한 칸을 남긴다.
    const from = Math.max(1, a), to = Math.min(this.w - 2, b);
    if (y < 1 || y > this.h - 2 || y - this.oy > this.floor || from > to) return;
    this.cells.fill(tone, y * this.w + from, y * this.w + to + 1);
    this.x0 = Math.min(this.x0, from); this.x1 = Math.max(this.x1, to);
    this.y0 = Math.min(this.y0, y); this.y1 = Math.max(this.y1, y);
  }

  poly(shape: readonly Pt[], tone: number): void {
    const c = Math.cos(this.tilt), s = Math.sin(this.tilt);
    const points = this.tilt ? shape.map(([x, y]): Pt => [x * c - y * s, x * s + y * c]) : shape;
    let top = 1e9, low = -1e9;
    for (const [, y] of points) { top = Math.min(top, y); low = Math.max(low, y); }
    for (let y = Math.max(1, Math.floor(top + this.oy)); y <= Math.min(this.h - 2, Math.ceil(low + this.oy)); y++) {
      const at = y + 0.5 - this.oy, cuts: number[] = [];
      points.forEach(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length];
        if (ay <= at !== by <= at) cuts.push(ax + (at - ay) * (bx - ax) / (by - ay));
      });
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) this.row(y, Math.ceil(cuts[i] + this.ox - 0.5), Math.ceil(cuts[i + 1] + this.ox - 0.5) - 1, tone);
    }
  }

  oval(x: number, y: number, rx: number, ry: number, tone: number): void {
    for (let j = Math.floor(y - ry); j <= Math.ceil(y + ry); j++) {
      const k = 1 - ((j + 0.5 - y) / ry) ** 2;
      if (k > 0) this.row(j + this.oy, Math.round(x - rx * Math.sqrt(k)) + this.ox, Math.round(x + rx * Math.sqrt(k)) + this.ox - 1, tone);
    }
  }

  /** 휘어진 날. 가운데가 굵고 양끝이 뾰족하며, 밝은 쪽·가운데·그늘 세 색으로 나눠 칠한다. */
  blade(at: (t: number) => Pt, width: number, from: number, to: number, tones: readonly [number, number, number], fat = 0.6): void {
    if (to - from < 0.03) return;
    const N = 18, strip = (a: number, b: number, tone: number) => {
      const up: Pt[] = [], down: Pt[] = [];
      for (let i = 0; i <= N; i++) {
        const k = i / N, t = from + (to - from) * k, [x, y] = at(t);
        const [px, py] = at(t - 0.01), [qx, qy] = at(t + 0.01), d = Math.hypot(qx - px, qy - py) || 1;
        const w = width / 2 * Math.sin(Math.PI * k ** (fat < 0.5 ? 0.75 : 1.35)) ** 0.8;
        const nx = (qy - py) / d * w, ny = -(qx - px) / d * w;
        up.push([x + nx * a, y + ny * a]); down.push([x + nx * b, y + ny * b]);
      }
      this.poly([...up, ...down.reverse()], tone);
    };
    strip(1, -1, tones[2]);
    strip(1, -0.45, tones[1]);
    strip(0.95, 0.1, tones[0]);
  }

  /** 뾰족뾰족한 별. hole을 주면 가운데가 빈다. */
  star(x: number, y: number, n: number, out: number, inner: number, tone: number, turn = 0, hole = 0): void {
    this.poly(Array.from({ length: n * 2 }, (_, i): Pt => {
      const a = turn + i * Math.PI / n, r = i % 2 ? inner : out * (i % 4 ? 0.78 : 1);
      return [x + Math.cos(a) * r, y + Math.sin(a) * r];
    }), tone);
    if (hole > 0) this.oval(x, y, hole, hole, 0);
  }

  /** 기준점에 맞춰 찍는다. fade(0~1)만큼 두 칸씩 성기게 사라진다. */
  paint(g: CanvasRenderingContext2D, colors: readonly string[], fade = 0, rims: readonly string[] = []): void {
    if (this.blank) return;
    const { w, cells } = this;
    for (let y = this.y0 - 1; y <= this.y1 + 1; y++) {
      let ink = '', from = 0;
      for (let x = this.x0 - 1; x <= this.x1 + 2; x++) {
        let next = '';
        if (x <= this.x1 + 1) {
          const i = y * w + x, tone = cells[i];
          const near = tone ? 0 : cells[i - 1] || cells[i + 1] || (y > 0 ? cells[i - w] : 0) || (y < this.h - 1 ? cells[i + w] : 0);
          if (tone || near) next = tone ? colors[tone - 1] : rims[near - 1] ?? RIM;
          if (fade > 0 && ORDER[(y >> 1 & 3) * 4 + (x >> 1 & 3)] < fade * 16) next = '';
        }
        if (next === ink) continue;
        if (ink) { g.fillStyle = ink; g.fillRect(from - this.ox, y - this.oy, x - from, 1); }
        ink = next; from = x;
      }
    }
  }
}
