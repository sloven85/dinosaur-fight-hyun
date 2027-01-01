import type { Look } from '../../data/skins';
import type { Match } from '../../combat/Match';
import type { DotSpritesApi } from './DotSprites';
import { PIXEL_ART_SCALE as S } from './PixelBackground';
import { DOT, box, title } from './PixelStyle';

/** 마지막으로 문 뒤 가짜가 남아 있는 시간, 펑 터지는 시간, 말이 떠 있는 시간(프레임). */
const STAY = 12, POP = 14, WORD = 44;
/** 진짜가 이만큼 가까이 나타나면 그 자리의 가짜는 치운다. */
const SAME_SPOT = 260;
const SMOKE = ['#fffbd0', '#ffe04a', '#e8dcb8'];

interface Fake { attack: number; x: number; facing: 1 | -1; player: number; id: string; age: number; pop: number }
interface Word { x: number; y: number; age: number }

/**
 * 딜로포의 '분신 페이크': 제자리에 가짜를 남기고 진짜는 상대 등 뒤로 사라진다. 상대가 돌아보면 또 반대쪽이다.
 * 화면에만 쓴다 — 가짜는 맞지도 때리지도 않는다.
 */
export class DecoyShow {
  private fakes: Fake[] = [];
  private words: Word[] = [];
  private readonly seen = new Map<number, { left: number; told: boolean }>();

  clear(): void {
    this.fakes = [];
    this.words = [];
    this.seen.clear();
  }

  /** 지금 서 있는 가짜의 수(테스트용). */
  get count(): number {
    return this.fakes.filter((f) => f.pop === 0).length;
  }

  tick(match: Pick<Match, 'fighters'>): void {
    for (const word of this.words) word.age += 1;
    this.words = this.words.filter((w) => w.age < WORD);
    for (const f of match.fighters) {
      const a = f.attack, run = a?.script, script = a?.move.script;
      if (!a || !run || !script?.blinks) continue;
      const seen = this.seen.get(a.attackId) ?? { left: 0, told: false };
      this.seen.set(a.attackId, seen);
      for (; seen.left < run.decoys.length; seen.left++) {
        this.fakes = this.fakes.filter((fake) => fake.pop > 0 || fake.attack !== a.attackId || Math.abs(fake.x - f.x) > SAME_SPOT);
        this.fakes.push({ ...run.decoys[seen.left], attack: a.attackId, player: f.player, id: f.data.id, age: 0, pop: 0 });
      }
      if (!seen.told && run.landed.size === script.hits?.length) {
        seen.told = true;
        const foe = match.fighters[1 - f.player];
        this.words.push({ x: foe.x, y: -foe.bodyHeight - 110, age: 0 });
      }
    }
    for (const fake of this.fakes) {
      fake.age += 1;
      const a = match.fighters[fake.player].attack;
      const over = a?.attackId !== fake.attack || a.frame > (a.move.script?.hits?.at(-1)?.to ?? 0) + STAY;
      if (over || fake.pop > 0) fake.pop += 1;
    }
    this.fakes = this.fakes.filter((f) => f.pop <= POP);
    for (const id of this.seen.keys()) if (!match.fighters.some((f) => f.attack?.attackId === id)) this.seen.delete(id);
  }

  /** 공룡보다 먼저 그린다. lookOf는 그 선수의 공룡 색. */
  render(g: CanvasRenderingContext2D, sprites: DotSpritesApi, ground: number, lookOf: (player: number) => Look): void {
    for (const fake of this.fakes) {
      const x = Math.round(fake.x / S), y = Math.round(ground / S);
      g.save();
      g.scale(S, S);
      if (fake.pop === 0) {
        // 가짜 티가 살짝 나게 깜박이며 숨만 쉰다.
        g.globalAlpha = fake.age % 10 < 2 ? 0.45 : 0.9;
        sprites.drawState(g, fake.id, 'idle', Math.floor(fake.age / 9), x, y, fake.facing, lookOf(fake.player));
      } else puff(g, x, y - 26, fake.pop / POP);
      g.restore();
    }
  }

  /** 속인 뒤의 말은 공룡보다 앞에 쓴다. */
  renderWords(g: CanvasRenderingContext2D, ground: number): void {
    for (const word of this.words) {
      g.save();
      g.scale(S, S);
      title(g, '속았지!', Math.round(word.x / S), Math.round((ground + word.y) / S - Math.min(8, word.age / 3)), 22 + Math.max(0, 4 - word.age) * 2, DOT.gold, { align: 'center' });
      g.restore();
    }
  }
}

/** '펑' 하고 흩어지는 연기. */
function puff(g: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  for (let i = 0; i < 16; i++) {
    const angle = i * 2.4, far = (8 + (i % 4) * 7) * (0.5 + t * 1.3), size = Math.max(1, Math.round((11 - (i % 3) * 3) * (1 - t)));
    box(g, Math.round(x + Math.cos(angle) * far * 1.3 - size / 2), Math.round(y + Math.sin(angle) * far * 0.8 - t * 8 - size / 2), size, size, SMOKE[i % 3]);
  }
}
