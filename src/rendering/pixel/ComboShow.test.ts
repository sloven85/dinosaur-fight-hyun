import { describe, expect, it } from 'vitest';
import { COMBO_ROUTES, comboLook, isFinisher } from '../../combat/combos';
import { EVERYONE as CHARACTERS, MOVES } from '../../data';
import type { MatchEvent } from '../../combat/Match';
import { BANNER_LIFE, ComboShow, countSize } from './ComboShow';

const hit = (over: Partial<MatchEvent>): MatchEvent =>
  ({ type: 'hit', x: 900, y: -200, direction: 1, kind: 'light', player: 1, attackerId: 'velociraptor', ...over });

describe('연속기 연출', () => {
  it('한 공룡의 끝내기 여덟 가지는 궤적이 여섯 가지가 넘고, 크게 끝내는 셋은 서로 다르다', () => {
    for (const id of CHARACTERS.map((c) => c.id)) {
      const look = (route: string) => comboLook(`${id}_${route}`);
      const looks = COMBO_ROUTES.filter(isFinisher).map(look);
      expect(looks).not.toContain(undefined);
      expect(new Set(looks).size, `${id}: ${looks}`).toBeGreaterThanOrEqual(6);
      expect(new Set(['LLL', 'LLH', 'LHH', 'HHL', 'HHH'].map(look)).size, id).toBe(5);
      expect(new Set(['LHH', 'HLH', 'HHH'].map(look)).size, id).toBe(3);
    }
  });

  it('공중 마무리에도 이름이 크게 뜬다', () => {
    const show = new ComboShow();
    show.add(hit({ combo: 'RL', moveId: 'velociraptor_RL', moveName: '한 번 더 쳐올리기', streak: 2 }), 900);
    expect(show.title).toBeUndefined();
    show.add(hit({ combo: 'RLH', moveId: 'velociraptor_RH', moveName: '공중 발차기', streak: 3 }), 900);
    expect(show.title).toBe('공중 발차기');
  });

  it('기술 이름은 끝내기에서만 뜨고 저절로 사라진다', () => {
    const move = { id: 'velociraptor_LLH', name: '낫발톱 걷어차기' };
    const show = new ComboShow();
    show.add(hit({ combo: 'LL', moveId: 'velociraptor_LL', moveName: '이음', streak: 2 }), 900);
    expect(show.title).toBeUndefined();
    show.add(hit({ combo: 'LLH', moveId: move.id, moveName: move.name, streak: 3 }), 900);
    expect(show.title).toBe(move.name);
    for (let i = 0; i < BANNER_LIFE; i++) show.tick();
    expect(show.title).toBeUndefined();
  });

  it('막힌 공격에는 뜨지 않고, 숫자는 이을수록 커진다', () => {
    const move = { id: 'velociraptor_HHH', name: '공중 두 발차기' };
    const show = new ComboShow();
    show.add({ ...hit({ combo: 'HHH', moveId: move.id, moveName: move.name }), type: 'guard' }, 900);
    expect(show.title).toBeUndefined();
    expect(countSize(3)).toBeGreaterThan(countSize(2));
  });
});

describe('첫 약공격의 궤적', () => {
  const fighter = (frame: number, attackId = 1) => ({ player: 0, facing: 1, data: { id: 'velociraptor' },
    attack: { attackId, frame, move: MOVES.find((m) => m.id === 'velociraptor_light')! } });
  const trails = (show: ComboShow) => (show as unknown as { trails: unknown[] }).trails.length;

  it('빗나가도 휘두를 때마다 하나씩 나오고, 멈춘 동안 거듭 나오지 않는다', () => {
    const show = new ComboShow(), at = () => ({ x: 500, y: -200 });
    const step = (frame: number, id = 1) => show.swings({ fighters: [fighter(frame, id)] } as never, at, 900);
    step(2);
    expect(trails(show)).toBe(0);
    for (const frame of [5, 5, 6, 7]) step(frame);
    expect(trails(show)).toBe(1);
    step(12);
    step(19);
    expect(trails(show)).toBe(3);
    step(5, 2);
    expect(trails(show)).toBe(4);
  });
});
