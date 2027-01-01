import type { Match } from '../../combat/Match';
import type { DotSpritesApi } from './DotSprites';
import { PIXEL_ART_SCALE as S } from './PixelBackground';
import { DOT, box, title } from './PixelStyle';

/** 진짜가 사라지는 프레임과, 가짜가 남아 있는 시간·펑 터지는 시간(프레임). */
const VANISH = 8, STAY = 40, POP = 14;
const SMOKE = ['#fffbd0', '#ffe04a', '#e8dcb8'];

interface Fake { x: number; facing: 1 | -1; player: number; id: string; age: number; word?: { x: number; y: number; age: number } }

/**
 * 딜로포의 '분신 페이크': 제자리에 가짜를 남기고 진짜는 상대 등 뒤로 사라진다.
 * 화면에만 쓴다 — 가짜는 맞지도 때리지도 않는다.
 */
export class DecoyShow {
  private readonly fakes = new Map<number, Fake>();

  clear(): void {
    this.fakes.clear();
  }

  /** 지금 서 있는 가짜의 수(테스트용). */
  get count(): number {
    return this.fakes.size;
  }

  tick(match: Pick<Match, 'fighters'>): void {
    for (const [attack, fake] of this.fakes) {
      fake.age += 1;
      if (fake.word) fake.word.age += 1;
      if (fake.age > STAY + POP && (!fake.word || fake.word.age > 40)) this.fakes.delete(attack);
    }
    for (const f of match.fighters) {
      const a = f.attack;
      if (a?.move.id !== 'dilophosaurus_special' || !a.script) continue;
      const fake = this.fakes.get(a.attackId);
      if (!fake && a.frame >= VANISH && a.frame < VANISH + 6) {
        this.fakes.set(a.attackId, { x: a.script.startX, facing: a.script.startFacing, player: f.player, id: f.data.id, age: 0 });
      } else if (fake && !fake.word && a.script.landed.size > 0) {
        const foe = match.fighters[1 - f.player];
        fake.word = { x: foe.x, y: -foe.bodyHeight - 110, age: 0 };
      }
    }
  }

  /** 공룡보다 먼저 그린다. alternate는 그 선수가 다른 색을 쓰는지. */
  render(g: CanvasRenderingContext2D, sprites: DotSpritesApi, ground: number, alternate: (player: number) => boolean): void {
    for (const fake of this.fakes.values()) {
      const x = Math.round(fake.x / S), y = Math.round(ground / S), t = fake.age - STAY;
      g.save();
      g.scale(S, S);
      if (t < 0) {
        // 가짜 티가 살짝 나게 깜박이며 숨만 쉰다.
        g.globalAlpha = fake.age % 10 < 2 ? 0.45 : 0.9;
        sprites.drawState(g, fake.id, 'idle', Math.floor(fake.age / 9), x, y, fake.facing, alternate(fake.player));
      } else if (t <= POP) puff(g, x, y - 26, t / POP);
      g.restore();
    }
  }

  /** 속인 뒤의 말은 공룡보다 앞에 쓴다. */
  renderWords(g: CanvasRenderingContext2D, ground: number): void {
    for (const { word } of this.fakes.values()) {
      if (!word || word.age > 40) continue;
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
