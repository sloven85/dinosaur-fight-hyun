import { CHARACTERS, type CharacterData } from '../data';
import { ROUTES, SHORT_NAMES } from '../data/story';
import type { Action } from '../input/actions';
import { PLAYERS } from '../input/InputManager';
import { BaseScene } from './BaseScene';
import { guideKeys } from './guideKeys';
import { ModeScene } from './ModeScene';
import { StageSelectScene } from './StageSelectScene';
import { moveListIndex } from '../ui/menu';
import { Roulette } from '../ui/Roulette';
import { drawMovesScreen } from '../rendering/pixel/MovesScreen';
import { drawSelectScreen, type SelectPickView } from '../rendering/pixel/PixelScreens';

interface PlayerPick {
  cursor: number;
  locked: boolean;
  /** 랜덤 칸을 골라 돌아가는 중. */
  spin?: Roulette;
}

/** 공룡 줄 맨 앞에 놓이는 랜덤 칸(번호로는 공룡들 다음). */
const RANDOM = CHARACTERS.length;

/** 공룡 고르기. 아래 얼굴 줄에서 고르면 위에 크게 마주 선다. */
export class CharacterSelectScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'CharacterSelectScene';
  private readonly picks: [PlayerPick, PlayerPick] = [
    { cursor: RANDOM, locked: false },
    { cursor: RANDOM, locked: false },
  ];
  private cpuTimer = 0;
  private cpuPicked = false;
  /** 특수 단추로 펼치는 기술표. 펼친 동안에는 고르기가 멈춘다. */
  private showingMoves = false;
  private time = 0;

  protected tick(dt: number): void {
    this.time += dt;
    const input = this.context.input;
    const session = this.context.session;
    const anyLocked = this.picks.some((pick) => pick.locked || pick.spin);

    if (this.showingMoves) {
      if (['confirm', 'cancel', 'heavy', 'special', 'pause'].some((key) => input.anyPressed(key as Action))) {
        this.showingMoves = false;
        return;
      }
      // 표를 펼친 채 좌우로 다른 공룡을 넘겨 본다.
      for (const player of PLAYERS) {
        const pick = this.picks[player];
        if (pick.locked || (session.mode === 'cpu' && player === 1)) continue;
        const step = Number(input.isPressed(player, 'right')) - Number(input.isPressed(player, 'left'));
        pick.cursor = (pick.cursor + step + CHARACTERS.length) % CHARACTERS.length;
      }
      return;
    }
    // 패드에서는 특수와 취소가 같은 단추라서 위쪽(강) 단추로 연다. 취소로도 읽히는 입력은 언제나 '뒤로'다.
    if (!input.anyPressed('cancel') && (input.anyPressed('special') || input.anyPressed('heavy'))) {
      // 랜덤 칸에는 보여 줄 기술표가 없고, 돌아가는 동안에는 펼치지 않는다.
      this.showingMoves = (session.mode === 'cpu' ? [this.picks[0]] : this.picks).every((pick) => pick.cursor !== RANDOM && !pick.spin);
      return;
    }

    // 난이도·도움 설정은 이 화면에서 보여만 주고, 바꾸기는 제목 화면의 '어른 설정'에서 한다.
    // (확인·취소가 F·G로 바뀌어 예전의 약·강공격 버튼 단축키와 겹치기 때문.)

    if (input.anyPressed('cancel')) {
      if (anyLocked) {
        this.resetPicks();
      } else {
        this.context.setScene(new ModeScene());
      }
      return;
    }

    for (const player of PLAYERS) {
      if (session.mode === 'cpu' && player === 1) continue;
      const pick = this.picks[player];
      if (pick.locked) continue;
      if (pick.spin) {
        const done = pick.spin.step(dt, () => this.context.audio.playSfx('ui_move', 0.5));
        pick.cursor = pick.spin.current;
        if (done) {
          pick.spin = undefined;
          this.lockIn(player);
        }
        continue;
      }

      if (input.isPressed(player, 'left')) pick.cursor = moveListIndex(pick.cursor, RANDOM + 1, -1);
      if (input.isPressed(player, 'right')) pick.cursor = moveListIndex(pick.cursor, RANDOM + 1, 1);

      if (input.isPressed(player, 'confirm')) {
        if (pick.cursor === RANDOM) pick.spin = new Roulette(CHARACTERS.flatMap((one, i) => this.isLocked(one.id) ? [] : [i]));
        else if (this.isLocked(CHARACTERS[pick.cursor].id)) this.context.audio.playSfx('ui_cancel');
        else this.lockIn(player);
      }
    }

    if (session.mode === 'cpu' && this.picks[0].locked && !this.cpuPicked) {
      this.cpuTimer += dt;
      if (this.cpuTimer >= 0.6) {
        const choice = pickCpuCharacter(this.picks[0].cursor, (id) => !this.isLocked(id));
        session.characters[1] = choice.id;
        this.picks[1].cursor = CHARACTERS.indexOf(choice);
        this.picks[1].locked = true;
        this.cpuPicked = true;
      }
    }

    if (this.picks[0].locked && this.picks[1].locked) {
      this.context.setScene(new StageSelectScene());
    }
  }

  private lockIn(player: 0 | 1): void {
    const pick = this.picks[player];
    this.context.session.characters[player] = CHARACTERS[pick.cursor].id;
    pick.locked = true;
  }

  private pickView(player: 0 | 1): SelectPickView {
    const { cursor, locked } = this.picks[player], one = CHARACTERS[cursor] ?? CHARACTERS[0];
    return {
      cursor, locked, random: cursor === RANDOM, spinning: !!this.picks[player].spin,
      speed: statLevel(one.speedScale, 0.68, 1.24), power: statLevel(one.damageScale, 0.9, 1.2), toughness: statLevel(one.baseHealth, 158, 228),
    };
  }

  render(g: CanvasRenderingContext2D): void {
    const settings = this.context.settings.value;
    const cpuMode = this.context.session.mode === 'cpu';
    // 잠긴 공룡을 가리킨 쪽의 여는 방법을 적는다. 둘 다면 1P 것.
    const shut = (cpuMode ? [this.picks[0]] : this.picks).map((pick) => CHARACTERS[pick.cursor]?.id).find((id) => id && this.isLocked(id));
    drawSelectScreen(g, {
      loader: this.context.assets,
      picks: [this.pickView(0), { ...this.pickView(1), hidden: cpuMode && !this.picks[1].locked }],
      time: this.time,
      settings: [
        `난이도 ${settings.cpuDifficulty === 'easy' ? '쉬움' : '보통'}`,
        `도움 ${settings.assist ? '켜짐' : '꺼짐'}`,
        cpuMode ? '1인 대전' : '2인 대전',
      ],
      twoPlayer: !cpuMode,
      locked: CHARACTERS.map((character) => this.isLocked(character.id)),
      lockNote: shut ? unlockHint(shut) : undefined,
      guides: guideKeys(this.context),
    });
    if (this.showingMoves) {
      const players = cpuMode ? [0 as const] : [0 as const, 1 as const];
      drawMovesScreen(g, {
        loader: this.context.assets,
        cards: players.map((player) => ({ player, id: CHARACTERS[this.picks[player].cursor].id })),
        keys: this.context.input.currentKeyMapping,
        footer: '좌우로 다른 공룡 보기 · 확인 또는 취소로 닫기',
      });
    }
  }

  /** 1인·2인 대전 모두 아케이드로 연 공룡만 고를 수 있다. */
  private isLocked(id: string): boolean {
    const { settings, progress } = this.context;
    return !settings.value.unlockAll && !progress.characters().has(id);
  }

  private resetPicks(): void {
    for (const pick of this.picks) {
      pick.locked = false;
      pick.spin = undefined;
    }
    this.cpuPicked = false;
    this.cpuTimer = 0;
  }
}

function statLevel(value: number, min: number, max: number): number {
  const ratio = (value - min) / (max - min);
  return Math.max(1, Math.min(5, Math.round(1 + ratio * 4)));
}

/** 이 공룡을 여는 방법. */
function unlockHint(id: string): string {
  const route = ROUTES.find((one) => one.unlocks.includes(id));
  return route ? `스토리 모드에서 ${SHORT_NAMES[route.hero]}의 「${route.title}」을 찾으면 열려요` : '';
}

function pickCpuCharacter(excludeIndex: number, open: (id: string) => boolean): CharacterData {
  const others = CHARACTERS.filter((character, index) => index !== excludeIndex && open(character.id));
  const pool = others.length > 0 ? others : CHARACTERS;
  return pool[Math.floor(Math.random() * pool.length)];
}
