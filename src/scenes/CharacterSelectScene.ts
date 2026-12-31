import { CHARACTERS, getMove, type CharacterData } from '../data';
import { ROUTES, SHORT_NAMES } from '../data/story';
import type { Action } from '../input/actions';
import { PLAYERS } from '../input/InputManager';
import { BaseScene } from './BaseScene';
import { guideKeys } from './guideKeys';
import { ModeScene } from './ModeScene';
import { StageSelectScene } from './StageSelectScene';
import { moveGridIndex } from '../ui/menu';
import { drawMovesScreen } from '../rendering/pixel/MovesScreen';
import { drawSelectScreen } from '../rendering/pixel/PixelScreens';

/** 아티스트 도트 보드의 빈 슬롯 배치(6열 2행)와 같은 격자. */
const ROWS = 2;
const COLS = 6;
interface PlayerPick {
  cursor: number;
  locked: boolean;
}

/** 계획서 1절: 3행 4열 공룡 카드, 1P와 2P 표시. */
export class CharacterSelectScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'CharacterSelectScene';
  private readonly picks: [PlayerPick, PlayerPick] = [
    { cursor: 0, locked: false },
    { cursor: 1, locked: false },
  ];
  private cpuTimer = 0;
  private cpuPicked = false;
  /** 특수 단추로 펼치는 기술표. 펼친 동안에는 고르기가 멈춘다. */
  private showingMoves = false;
  protected tick(dt: number): void {
    const input = this.context.input;
    const session = this.context.session;
    const anyLocked = this.picks[0].locked || this.picks[1].locked;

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
      this.showingMoves = true;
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

      if (input.isPressed(player, 'left')) pick.cursor = moveGridIndex(pick.cursor, ROWS, COLS, 'left');
      if (input.isPressed(player, 'right')) pick.cursor = moveGridIndex(pick.cursor, ROWS, COLS, 'right');
      if (input.isPressed(player, 'up')) pick.cursor = moveGridIndex(pick.cursor, ROWS, COLS, 'up');
      if (input.isPressed(player, 'down')) pick.cursor = moveGridIndex(pick.cursor, ROWS, COLS, 'down');

      if (input.isPressed(player, 'confirm')) {
        const character = CHARACTERS[pick.cursor];
        if (character && this.isLocked(character.id)) this.context.audio.playSfx('ui_cancel');
        else if (character) {
          session.characters[player] = character.id;
          pick.locked = true;
        }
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

  /** 보드 슬롯에 초상을 1:1로 넣고 하단 띠에 정보를 그린다. */
  render(g: CanvasRenderingContext2D): void {
    const settings = this.context.settings.value;
    const cpuMode = this.context.session.mode === 'cpu';
    const hovered = CHARACTERS[this.picks[0].cursor];
    drawSelectScreen(g, {
      loader: this.context.assets,
      picks: [
        { cursor: this.picks[0].cursor, locked: this.picks[0].locked },
        { cursor: this.picks[1].cursor, locked: this.picks[1].locked },
      ],
      hovered: hovered ? {
        name: hovered.name,
        archetype: hovered.archetypeLabel,
        cardNote: hovered.cardNote,
        description: hovered.description,
        special: getMove(hovered.moves.special).name,
        speed: statLevel(hovered.speedScale, 0.68, 1.24),
        power: statLevel(hovered.damageScale, 0.9, 1.2),
        toughness: statLevel(hovered.baseHealth, 158, 228),
      } : null,
      settings: [
        `난이도 ${settings.cpuDifficulty === 'easy' ? '쉬움' : '보통'}`,
        `도움 ${settings.assist ? '켜짐' : '꺼짐'}`,
        cpuMode ? '1인 대전' : '2인 대전',
      ],
      twoPlayer: !cpuMode,
      locked: CHARACTERS.map((character) => this.isLocked(character.id)),
      lockNote: hovered && this.isLocked(hovered.id) ? unlockHint(hovered.id) : undefined,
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

  /** 1인 대전에서는 아케이드로 연 공룡만 고를 수 있다. 2인 대전은 모두 열려 있다. */
  private isLocked(id: string): boolean {
    const { session, settings, progress } = this.context;
    return session.mode === 'cpu' && !settings.value.unlockAll && !progress.characters().has(id);
  }

  private resetPicks(): void {
    for (const pick of this.picks) pick.locked = false;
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
  return route ? `아케이드에서 ${SHORT_NAMES[route.hero]}의 「${route.title}」을 찾으면 열려요` : '';
}

function pickCpuCharacter(excludeIndex: number, open: (id: string) => boolean): CharacterData {
  const others = CHARACTERS.filter((character, index) => index !== excludeIndex && open(character.id));
  const pool = others.length > 0 ? others : CHARACTERS;
  return pool[Math.floor(Math.random() * pool.length)];
}
