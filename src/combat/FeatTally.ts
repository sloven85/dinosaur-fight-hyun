import type { Feat } from '../data/skins';
import type { MatchEvent } from './Match';

/** 한 판에서 [1P, 2P]가 해낸 것을 센다. 전투에는 영향을 주지 않는다. */
export class FeatTally {
  readonly done: [Partial<Record<Feat, number>>, Partial<Record<Feat, number>>] = [{}, {}];

  did(player: number, feat: Feat): void {
    this.done[player][feat] = (this.done[player][feat] ?? 0) + 1;
  }

  add(event: MatchEvent): void {
    // 맞거나 막은 사건의 player는 당한 쪽이다.
    if (event.type === 'special') this.did(event.player, 'specials');
    else if (event.type === 'guard') {
      this.did(event.player, 'guards');
      if (event.perfect) this.did(event.player, 'perfects');
    } else if (event.thrown) this.did(1 - event.player, 'throws');
  }
}
