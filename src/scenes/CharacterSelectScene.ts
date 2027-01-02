import { tr, voiceLanguage } from '../i18n';
import { nameCall } from '../audio/tracks';
import type { GameContext } from '../core/GameContext';
import { CHARACTERS, PACK, getStage, isPack, packOpen, type CharacterData } from '../data';
import { DEX } from '../data/dex';
import { RIVALS, SKINS, SKIN_GOALS, skinKey } from '../data/skins';
import { ROUTES, SHORT_NAMES } from '../data/story';
import type { Action } from '../input/actions';
import { PLAYERS } from '../input/InputManager';
import type { TouchButton } from '../input/TouchPad';
import { BaseScene } from './BaseScene';
import { guideKeys } from './guideKeys';
import { ModeScene } from './ModeScene';
import { StageSelectScene } from './StageSelectScene';
import { SHOW_PICK, moveListIndex, randomIndex } from '../ui/menu';
import { drawMovesScreen } from '../rendering/pixel/MovesScreen';
import { drawSelectScreen, type SelectPickView } from '../rendering/pixel/PixelScreens';

interface PlayerPick {
  cursor: number;
  locked: boolean;
  /** 공룡을 정하고 색을 고르는 중인지. 색까지 정하면 locked. */
  coloring: boolean;
  skin: number;
}


/** 진행자가 이름 하나를 부르는 시간(초). 둘이 한꺼번에 골라도 차례로 부른다. */
const CALL_SECONDS = { ko: 1.3, en: 1.8, es: 1.6, pt: 1.6, de: 1.7, fr: 1.6, ja: 1.6, zh: 1.6 };

/** 공룡 고르기. 아래 얼굴 줄에서 고르면 위에 크게 마주 선다. */
export class CharacterSelectScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'CharacterSelectScene';
  readonly touchButtons: readonly TouchButton[] = [['confirm', '확인'], ['cancel', '뒤로'], ['special', '기술표']];
  /** 고를 수 있는 공룡. 온라인은 두 기기의 번호가 같아야 하므로 언제나 원래 열둘이다. */
  private roster: readonly CharacterData[] = CHARACTERS;
  private readonly picks: [PlayerPick, PlayerPick] = [
    { cursor: 0, locked: false, coloring: false, skin: 0 },
    { cursor: 0, locked: false, coloring: false, skin: 0 },
  ];
  /** 둘 다 고른 뒤 흐른 시간. 누가 골라졌는지 보고 넘어가게 잠깐 머문다. */
  private readyTime = 0;
  /** 특수 단추로 펼치는 기술표. 펼친 동안에는 고르기가 멈춘다. */
  private showingMoves = false;
  private movesPage = 0;
  private time = 0;
  /** 두 기기로 할 때, 이때까지 뒤로를 또 누르면 나간다. */
  private leaveUntil = -1;
  /** 아직 부르지 않은 이름과, 지금 부르는 이름이 끝나는 때. */
  private calls: string[] = [];
  private callUntil = 0;

  /** 공룡 줄 맨 앞에 놓이는 랜덤 칸(번호로는 공룡들 다음). */
  private get random(): number { return this.roster.length; }

  enter(context: GameContext): void {
    super.enter(context);
    if (packOpen && !context.net) this.roster = [...CHARACTERS, ...PACK];
    for (const pick of this.picks) pick.cursor = this.random;
    context.audio.playBgm('title');
  }

  protected tick(dt: number): void {
    this.time += dt;
    if (this.calls.length && this.time >= this.callUntil) {
      this.context.audio.playSfx(nameCall(this.calls.shift()!));
      this.callUntil = this.time + CALL_SECONDS[voiceLanguage()];
    }
    const input = this.context.input;
    const session = this.context.session;
    const anyLocked = this.picks[0].locked || this.picks[1].locked;
    const active = this.active();
    const coloring = this.picks.some((pick) => pick.coloring && !pick.locked);

    if (this.showingMoves) {
      if (['confirm', 'cancel', 'heavy', 'special', 'pause'].some((key) => input.anyPressed(key as Action))) {
        this.showingMoves = false;
        return;
      }
      if (input.anyPressed('up') || input.anyPressed('down')) this.movesPage = 1 - this.movesPage;
      // 표를 펼친 채 좌우로 다른 공룡을 넘겨 본다.
      for (const player of active) {
        const pick = this.picks[player], hand = this.handOf(player);
        if (pick.locked) continue;
        const step = Number(input.isPressed(hand, 'right')) - Number(input.isPressed(hand, 'left'));
        pick.cursor = (pick.cursor + step + this.roster.length) % this.roster.length;
      }
      return;
    }
    // 패드에서는 특수와 취소가 같은 단추라서 위쪽(강) 단추로 연다. 취소로도 읽히는 입력은 언제나 '뒤로'다.
    if (!coloring && !input.anyPressed('cancel') && (input.anyPressed('special') || input.anyPressed('heavy'))) {
      // 랜덤 칸에는 보여 줄 기술표가 없다.
      this.movesPage = 0;
      this.showingMoves = active.every((player) => this.picks[player].cursor !== this.random);
      return;
    }

    // 난이도·도움 설정은 이 화면에서 보여만 주고, 바꾸기는 메인 메뉴의 '설정'에서 한다.
    // (확인·취소가 F·G로 바뀌어 예전의 약·강공격 버튼 단축키와 겹치기 때문.)

    // 색을 고르던 사람의 뒤로는 자기 공룡 고르기로 돌아간다.
    const undo = PLAYERS.filter((player) => this.picks[player].coloring && !this.picks[player].locked && input.isPressed(player, 'cancel'));
    for (const player of undo) this.picks[player].coloring = false;
    if (undo.length) return;

    if (this.context.net) {
      if (this.undoOnline()) return;
    } else if (input.anyPressed('cancel')) {
      if (session.mode === 'cpu' && anyLocked) {
        // 혼자 둘 다 고르므로 한 걸음씩 물러난다: 상대 다시 고르기 → 내 색 다시 고르기.
        this.picks[this.picks[1].locked ? 1 : 0].locked = false;
        this.readyTime = 0;
        this.calls = [];
      } else if (anyLocked) {
        this.resetPicks();
      } else {
        this.context.setScene(new ModeScene(this.context.session.mode));
      }
      return;
    }

    for (const player of active) {
      const pick = this.picks[player], hand = this.handOf(player);
      if (pick.locked) continue;

      if (pick.coloring) {
        this.color(player);
        continue;
      }
      if (input.isPressed(hand, 'left')) pick.cursor = moveListIndex(pick.cursor, this.random + 1, -1);
      if (input.isPressed(hand, 'right')) pick.cursor = moveListIndex(pick.cursor, this.random + 1, 1);

      if (input.isPressed(hand, 'confirm')) {
        const foe = hand !== player;
        if (pick.cursor === this.random) {
          pick.cursor = foe ? this.roster.indexOf(pickCpuCharacter(this.roster, this.picks[0].cursor, (id) => !this.isLocked(id)))
            : randomIndex(this.roster, (id) => this.isLocked(id));
        }
        if (this.isLocked(this.roster[pick.cursor].id)) this.context.audio.playSfx('ui_cancel');
        else {
          pick.skin = 0;
          // 컴퓨터 공룡은 색까지 고르지 않는다.
          if (foe) this.lockIn(player);
          else pick.coloring = true;
          this.calls.push(this.roster[pick.cursor].id);
        }
      }
    }

    if (this.picks[0].locked && this.picks[1].locked && (this.readyTime += dt) >= SHOW_PICK && !this.calls.length) {
      this.context.setScene(new StageSelectScene());
    }
  }

  /** 지금 고르는 쪽. 1인 대전에서는 내 공룡을 정한 다음 컴퓨터 공룡을 고른다. */
  private active(): readonly (0 | 1)[] {
    if (this.context.session.mode !== 'cpu') return PLAYERS;
    return [this.picks[0].locked ? 1 : 0];
  }

  /** 그 쪽을 고르는 사람. 컴퓨터 공룡도 1P가 고른다. */
  private handOf(player: 0 | 1): 0 | 1 {
    return this.context.session.mode === 'cpu' ? 0 : player;
  }

  /** 두 기기로 할 때의 뒤로: 자기가 고른 것만 무르고, 무를 게 없으면 두 번 눌러야 나간다. */
  private undoOnline(): boolean {
    for (const player of PLAYERS) {
      if (!this.context.input.isPressed(player, 'cancel')) continue;
      if (this.picks[player].locked) {
        this.picks[player].locked = false;
        this.readyTime = 0;
      } else if (this.time < this.leaveUntil) {
        this.context.setScene(new ModeScene('online'));
        return true;
      } else this.leaveUntil = this.time + 2.5;
    }
    return false;
  }

  private color(player: 0 | 1): void {
    const { input, audio } = this.context, pick = this.picks[player];
    if (input.isPressed(player, 'left')) pick.skin = moveListIndex(pick.skin, SKINS.length, -1);
    if (input.isPressed(player, 'right')) pick.skin = moveListIndex(pick.skin, SKINS.length, 1);
    if (!input.isPressed(player, 'confirm')) return;
    if (this.isSkinLocked(pick, SKINS[pick.skin].id)) audio.playSfx('ui_cancel');
    else this.lockIn(player);
  }

  private lockIn(player: 0 | 1): void {
    const pick = this.picks[player];
    this.context.session.characters[player] = this.roster[pick.cursor].id;
    this.context.session.skins[player] = SKINS[pick.skin].id;
    pick.locked = true;
  }

  private pickView(player: 0 | 1): SelectPickView {
    const { cursor, locked, coloring, skin } = this.picks[player], one = this.roster[cursor] ?? this.roster[0];
    return {
      cursor, locked, skin: coloring ? skin : undefined,
      lockedSkins: coloring ? SKINS.map(({ id }) => this.isSkinLocked(this.picks[player], id)) : undefined, random: cursor === this.random,
      speed: statLevel(one.speedScale, 0.68, 1.24), power: statLevel(one.damageScale, 0.9, 1.2), toughness: statLevel(one.baseHealth, 214, 320),
    };
  }

  render(g: CanvasRenderingContext2D): void {
    const settings = this.context.settings.value, { net } = this.context;
    const cpuMode = this.context.session.mode === 'cpu';
    // 잠긴 공룡을 가리킨 쪽의 여는 방법을 적는다. 둘 다면 1P 것.
    const active = this.active();
    const shut = active.map((player) => this.roster[this.picks[player].cursor]?.id).find((id) => id && this.isLocked(id));
    drawSelectScreen(g, {
      loader: this.context.assets,
      roster: this.roster,
      picks: [this.pickView(0), { ...this.pickView(1), hidden: cpuMode && !this.picks[0].locked }],
      choosing: cpuMode ? active[0] : undefined,
      time: this.time,
      settings: [
        settings.cpuDifficulty === 'easy' ? '난이도 쉬움' : '난이도 보통',
        settings.assist ? '도움 켜짐' : '도움 꺼짐',
        cpuMode ? '1인 대전' : this.context.net ? '온라인 대전' : '2인 대전',
      ],
      twoPlayer: !cpuMode,
      locked: this.roster.map((character) => this.isLocked(character.id)),
      lockNote: this.time < this.leaveUntil ? '뒤로를 한 번 더 누르면 대전을 끝내고 나가요' : this.skinHint() ?? (shut ? unlockHint(shut) : undefined),
      guides: guideKeys(this.context),
      online: net ? { names: [net.nameOf(0), net.nameOf(1)], me: net.me } : undefined,
    });
    if (this.showingMoves) {
      drawMovesScreen(g, {
        loader: this.context.assets,
        cards: active.map((player) => ({ player, hand: this.handOf(player), id: this.roster[this.picks[player].cursor].id })),
        keys: this.context.input.currentKeyMapping,
        page: this.movesPage,
        footer: '좌우: 다른 공룡 · 위아래: 다음 장 · 확인: 닫기',
      });
    }
  }

  /** 1인·2인 대전 모두 아케이드로 연 공룡만 고를 수 있다. */
  private isLocked(id: string): boolean {
    if (isPack(id)) return false;
    const { settings, progress, net } = this.context;
    // 둘 중 한 사람만 열었어도 함께 쓴다.
    if (net) return !net.isOpen(id);
    return !settings.value.unlockAll && !progress.characters().has(id);
  }

  private isSkinLocked(pick: PlayerPick, skin: string): boolean {
    const { id } = this.roster[pick.cursor];
    if (isPack(id)) return false;
    const { progress, net } = this.context;
    // 색은 '모두 열기'와 상관없이 도전과제로만 열린다.
    return net ? !net.isOpen(skinKey(id, skin)) : !progress.skins(id).has(skin);
  }

  /** 잠긴 색을 가리킬 때, 여는 방법과 지금까지 한 횟수. 온라인에서는 이 기기 사람 것을 먼저 본다. */
  private skinHint(): string | undefined {
    const { net, progress } = this.context, order = net?.me === 1 ? [1, 0] : [0, 1];
    for (const player of order) {
      const pick = this.picks[player], skin = SKINS[pick.skin];
      if (!pick.coloring || pick.locked || !this.isSkinLocked(pick, skin.id)) continue;
      const { id } = this.roster[pick.cursor], { feat, need, text, secret } = SKIN_GOALS[skin.id], count = `(${progress.times(id, feat)}/${need})`;
      const goal = feat === 'rivals' ? tr('라이벌 {0}와 {1}번 싸우기', SHORT_NAMES[RIVALS[id]], need)
        : feat === 'homes' ? tr('고향 {0}에서 {1}번 싸우기', getStage(DEX[id].stage).name, need) : text;
      return secret ? tr('숨은 색: {0} {1}', text, count) : tr('{0}: {1}로 {2} {3}', skin.name, SHORT_NAMES[id], goal, count);
    }
    return undefined;
  }

  private resetPicks(): void {
    for (const pick of this.picks) pick.locked = pick.coloring = false;
    this.readyTime = 0;
    this.calls = [];
  }
}

function statLevel(value: number, min: number, max: number): number {
  const ratio = (value - min) / (max - min);
  return Math.max(1, Math.min(5, Math.round(1 + ratio * 4)));
}

/** 이 공룡을 여는 방법. */
function unlockHint(id: string): string {
  const route = ROUTES.find((one) => one.unlocks.includes(id));
  return route ? tr('스토리 모드에서 {0}의 「{1}」을 찾으면 열려요', SHORT_NAMES[route.hero], route.title) : '';
}

function pickCpuCharacter(roster: readonly CharacterData[], excludeIndex: number, open: (id: string) => boolean): CharacterData {
  // 셋에 한 번은 라이벌이 나온다.
  const rival = roster.find((character) => character.id === RIVALS[roster[excludeIndex].id]);
  if (rival && open(rival.id) && Math.random() < 1 / 3) return rival;
  const others = roster.filter((character, index) => index !== excludeIndex && open(character.id));
  const pool = others.length > 0 ? others : roster;
  return pool[Math.floor(Math.random() * pool.length)];
}
