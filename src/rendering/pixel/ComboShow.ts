import { airArt } from '../../combat/air';
import { comboLook, isFinisher, type ComboLook } from '../../combat/combos';
import { contactWindows } from '../../combat/contactBeat';
import { bodyScale } from '../../combat/duel';
import type { Fighter } from '../../combat/Fighter';
import type { MatchEvent } from '../../combat/Match';
import { drawHit, hitColors } from './HitArt';
import { Ink } from './Ink';
import { PIXEL_ART_SCALE as S } from './PixelBackground';
import { DOT, DOT_K_BATTLE, DOT_K_UI, dotTextWidth, inDotGrid, inDotScale, slab, title } from './PixelStyle';

/**
 * 연속기가 눈에 보이게 하는 연출: 때린 쪽 옆의 연타 숫자와 기술 이름, 때린 자리의 기술별 궤적.
 * 화면에만 쓴다 — 판정과 피해는 건드리지 않는다.
 */
/** 첫 약공격의 궤적 모양. 빗나가도 휘두른 자리에 남는다. */
const LIGHT_LOOKS: Record<string, ComboLook> = {
  tyrannosaurus: 'bite', triceratops: 'stab', velociraptor: 'claw', spinosaurus: 'claw', ankylosaurus: 'push', stegosaurus: 'stab',
  carnotaurus: 'stab', pachycephalosaurus: 'push', therizinosaurus: 'claw', dilophosaurus: 'stab', brachiosaurus: 'kick', pteranodon: 'stab',
  parasaurolophus: 'stab',
};
/** 첫 강공격과 특수기. 돌진처럼 오래 밀고 가는 기술과 특수기는 맞은 자리에만 나온다. */
const HEAVY_LOOKS: Record<string, ComboLook> = {
  tyrannosaurus_heavy: 'bite', triceratops_heavy: 'rise', velociraptor_heavy: 'kick', spinosaurus_heavy: 'sweep', ankylosaurus_heavy: 'chop',
  carnotaurus_heavy: 'dash', pachycephalosaurus_heavy: 'push', therizinosaurus_heavy: 'claw', brachiosaurus_heavy: 'slam', pteranodon_heavy: 'dive',
  parasaurolophus_heavy: 'chop',
  triceratops_special: 'dash', velociraptor_special: 'claw', spinosaurus_special: 'bite', ankylosaurus_special: 'burst', carnotaurus_special: 'dash',
  pachycephalosaurus_special: 'burst', therizinosaurus_special: 'spin', dilophosaurus_special: 'stab', brachiosaurus_special: 'slam', pteranodon_special: 'sweep',
};
const onlyOnHit = (id: string, look: ComboLook): boolean => look === 'dash' || id.endsWith('_special');
/** 연타 숫자의 위·아래 색. 이을수록 뜨거워진다. */
const COUNT_INKS = [[DOT.white, '#ffd98a'], [DOT.gold, '#ff9a1e'], [DOT.gold, '#ff5a1e'], ['#ffd0f0', '#ff40a8']] as const;
export const TRAIL_LIFE = 20;
const COUNT_LIFE = 48;
const TAG_TOP = 345;
/** 머리 위가 아니라 벽에 뜨는 말의 번호는 여기서부터다. */
const WALL = 2;
export const BANNER_LIFE = 56;

interface Trail { x: number; y: number; dir: 1 | -1; look: ComboLook; size: number; id: string; owner: number; ground: number; age: number }
interface Count { n: number; age: number }
/** 막던 쪽이 뒤집은 순간 머리 위에 뜨는 말. */
interface Tag { x: number; y: number; word: string; ink: string; age: number }
interface Banner { name: string; big: boolean; fromLeft: boolean; age: number }

/** 연타 숫자의 글자 크기(아트 px). 많이 이을수록 커진다. */
export const countSize = (n: number): number => Math.min(74, 50 + (n - 2) * 8);

export class ComboShow {
  private trails: Trail[] = [];
  private readonly counts = new Map<number, Count>();
  private readonly tags = new Map<number, Tag>();
  private banner: Banner | null = null;
  private readonly swung = new Map<number, string>();

  clear(): void {
    this.trails = [];
    this.counts.clear();
    this.tags.clear();
    this.swung.clear();
    this.banner = null;
  }

  tick(): void {
    this.trails = this.trails.filter((t) => ++t.age < TRAIL_LIFE);
    for (const [player, c] of this.counts) if (++c.age >= COUNT_LIFE) this.counts.delete(player);
    for (const [player, tag] of this.tags) if (++tag.age >= COUNT_LIFE) this.tags.delete(player);
    if (this.banner && ++this.banner.age >= BANNER_LIFE) this.banner = null;
  }

  /** 연속기 끝내기 이름(테스트·접근용). */
  get title(): string | undefined {
    return this.banner?.name;
  }

  /** 머리 위에 떠 있는 말(테스트·접근용). */
  tagOf(player: number): string | undefined {
    return this.tags.get(player)?.word;
  }

  add(e: MatchEvent, ground: number, contact?: { x: number; y: number }): void {
    if (e.perfect || e.type === 'shove') {
      // 막은 쪽 몸 위에 띄운다.
      this.tags.set(e.player, { x: e.x + (e.perfect ? e.direction : -e.direction) * 90, y: Math.max(TAG_TOP, ground + Math.min(-300, e.y * 1.8)),
        word: e.perfect ? '딱 막기!' : '밀쳐내기!', ink: e.perfect ? '#89eaff' : '#ffdf46', age: 0 });
      return;
    }
    if (e.fx === 'echo') {
      // 울음이 튕긴 벽 바로 안쪽에 띄운다.
      this.tags.set(WALL + e.player, { x: e.x + e.direction * 130, y: ground + e.y - 120, word: '텅!', ink: '#8ae8ff', age: 0 });
      return;
    }
    if (e.type === 'stun') {
      this.tags.set(e.player, { x: e.x, y: Math.max(TAG_TOP, ground + e.y - 190), word: '어질어질!', ink: '#ffe066', age: 0 });
      return;
    }
    if (e.type !== 'hit') return;
    const x = contact?.x ?? e.dot?.x ?? e.x, y = ground + (contact?.y ?? e.dot?.y ?? e.y);
    if ((e.streak ?? 0) > 1) this.counts.set(1 - e.player, { n: e.streak!, age: 0 });
    const look = e.moveId === 'rise' ? 'rise' : comboLook(e.moveId, e.opening) ?? airArt(e.moveId ?? '')?.look;
    const id = e.attackerId ?? '';
    if (!look || !e.combo) {
      const first = HEAVY_LOOKS[e.moveId ?? ''];
      // 물고 흔드는 동안은 흔들 때마다 다시 문다.
      if (first && (first === 'bite' || onlyOnHit(e.moveId!, first))) this.put({ x, y, dir: e.direction, look: first, id, owner: 1 - e.player, ground, size: 1.3, age: 4 });
      return;
    }
    const last = isFinisher(e.combo) && !e.opening, big = last && (e.combo === 'HHH' || e.combo[0] === 'R');
    // 멈춘 화면에서도 궤적이 이미 펼쳐져 있도록 조금 진행된 상태로 시작한다.
    this.put({ x, y, dir: e.direction, look, id, owner: 1 - e.player, ground, size: big ? 1.5 : last ? 1.25 : 0.95, age: 4 });
    if (last) this.banner = { name: e.moveName ?? '', big, fromLeft: e.player === 1, age: 0 };
  }

  /** 이번에 막 휘두른 첫 공격마다 궤적을 하나씩 남긴다. 여러 번 때리는 공격은 때마다 나온다. */
  swings(match: { fighters: readonly Fighter[] }, contact: (player: number) => { x: number; y: number } | undefined, ground: number): void {
    for (const f of match.fighters) {
      const a = f.attack, id = a?.move.id;
      const ward = a?.move.script?.counter;
      if (a && ward && a.frame >= ward.from && a.frame <= ward.to) {
        const turn = `${a.attackId}:w${Math.floor((a.frame - ward.from) / 15)}`;
        if (this.swung.get(f.player) !== turn) this.put({ x: f.x + f.facing * (f.bodyFront - 10), y: ground - f.bodyHeight * 0.5, dir: f.facing, look: 'ward', id: f.data.id, owner: f.player, ground, size: 1, age: 0 });
        this.swung.set(f.player, turn);
        continue;
      }
      const heavy = HEAVY_LOOKS[id ?? ''];
      if (!a || !id || (!id.endsWith('_light') && (!heavy || onlyOnHit(id, heavy)))) { this.swung.delete(f.player); continue; }
      const beat = contactWindows(a.move).findIndex((h) => a.frame >= h.from && a.frame <= h.to), at = contact(1 - f.player);
      const key = `${a.attackId}:${beat}`;
      if (beat < 0 || !at || this.swung.get(f.player) === key) continue;
      this.swung.set(f.player, key);
      this.swing(f.data.id, at.x, ground + at.y, f.data.id === 'therizinosaurus' && beat === 1 ? (-f.facing as 1 | -1) : f.facing, ground, f.player, heavy);
    }
  }

  /** 첫 공격을 휘두르는 순간의 궤적. x·y는 때리는 끝점(무대 좌표). */
  swing(id: string, x: number, y: number, dir: 1 | -1, ground: number, owner = 0, heavy?: ComboLook): void {
    this.put({ x, y, dir, look: heavy ?? LIGHT_LOOKS[id] ?? 'stab', id, owner, ground, size: heavy ? 1.25 : 1, age: 3 });
  }

  /** 같은 공룡의 이빨은 한 쌍만 보이게 앞의 것을 지운다. */
  private put(trail: Trail): void {
    if (trail.look === 'bite') this.trails = this.trails.filter((t) => t.owner !== trail.owner || t.look !== 'bite');
    // 몸이 작은 공룡은 궤적도 조금 작다.
    this.trails.push({ ...trail, size: trail.size * Math.sqrt(bodyScale(trail.id)) });
  }

  /** 캐릭터 앞, 무대 좌표. */
  renderWorld(g: CanvasRenderingContext2D): void {
    for (const t of this.trails) drawTrail(g, t);
    if (this.tags.size) inDotScale(g, DOT_K_BATTLE, () => {
      for (const t of this.tags.values()) {
        g.globalAlpha = Math.min(1, (COUNT_LIFE - t.age) / 8);
        title(g, t.word, Math.round(t.x / S), Math.round(t.y / S - Math.min(10, t.age / 3)) - 9, 20 + Math.max(0, 4 - t.age) * 2, t.ink, { align: 'center' });
      }
    });
  }

  /** 화면 고정. 연타 수와 기술 이름은 때린 쪽 가장자리에 모아 공룡을 가리지 않는다. */
  renderScreen(g: CanvasRenderingContext2D, width: number): void {
    if (!this.counts.size && !this.banner) return;
    inDotGrid(g, DOT_K_UI, (c) => {
      const W = width / DOT_K_UI;
      for (const [attacker, { n, age }] of this.counts) {
        const left = attacker === 0, size = countSize(n) + Math.max(0, 4 - age) * 7;
        const [top, low] = COUNT_INKS[Math.min(COUNT_INKS.length - 1, n - 2)];
        const digits = `${n}`, digitsW = dotTextWidth(digits, countSize(n)), wordW = dotTextWidth('연타', 28);
        c.globalAlpha = Math.min(1, (COUNT_LIFE - age) / 8);
        const x = left ? 20 : W - 20 - wordW - 10 - digitsW;
        title(c, digits, x + digitsW / 2, 112, size, top, { align: 'center', two: low, rim: 3 });
        title(c, '연타', x + digitsW + 10, 125, 28, DOT.white);
      }
      const b = this.banner;
      if (!b) return;
      const slide = b.age < 6 ? Math.round((1 - b.age / 6) ** 2 * 160) : 0;
      const size = b.big ? 24 : 19, h = b.big ? 32 : 26, w = dotTextWidth(b.name, size) + 46;
      const x = b.fromLeft ? 10 - slide : W - 10 - w + slide, color = b.fromLeft ? DOT.p1 : DOT.p2;
      c.globalAlpha = Math.min(1, (BANNER_LIFE - b.age) / 10);
      slab(c, x, 154, w, h, DOT.ink);
      slab(c, b.fromLeft ? x : x + w - 7, 154, 7, h, color);
      title(c, b.name, x + w / 2 + h * 0.18, 154 + h / 2, size, b.big ? DOT.gold : DOT.white, { align: 'center', rim: 0 });
    });
  }
}

const page = new Ink(300, 260);

function drawTrail(g: CanvasRenderingContext2D, t: Trail): void {
  const life = t.age / TRAIL_LIFE;
  page.clear();
  drawHit(page, t.look, t.id, life, t.size, Math.max(8, (t.ground - t.y) / S));
  g.save();
  g.translate(Math.round(t.x / S) * S, Math.round(t.y / S) * S);
  g.scale(S * t.dir, S);
  page.paint(g, hitColors(t.id), Math.max(0, (life - 0.6) / 0.4));
  g.restore();
}
