import type { GameContext } from '../core/GameContext';
import { CHARACTERS, getMove, type CharacterData } from '../data';
import { PLAYERS } from '../input/InputManager';
import { BaseScene } from './BaseScene';
import { ModeScene } from './ModeScene';
import { StageSelectScene } from './StageSelectScene';
import { drawText, fillRoundRect } from '../ui/draw';
import { moveGridIndex } from '../ui/menu';
import { COLORS, FONTS } from '../ui/theme';
import { dotUiEnabled } from '../rendering/pixel/pilotFlag';
import { drawSelectScreen } from '../rendering/pixel/PixelScreens';

/** 아티스트 도트 보드의 빈 슬롯 배치(6열 2행)와 같은 격자. */
const ROWS = 2;
const COLS = 6;
const CELL_COUNT = ROWS * COLS;

const CELL_W = 240;
const CELL_H = 180;
const GAP_X = 28;
const GAP_Y = 24;
const GRID_Y = 210;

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
  private readonly portraits = new Map<string, HTMLImageElement>();

  enter(context: GameContext): void {
    super.enter(context);
    if (!dotUiEnabled(import.meta.env.DEV, typeof location === 'undefined' ? '' : location.search)) void this.preloadPortraits(context);
  }

  private async preloadPortraits(context: GameContext): Promise<void> {
    await Promise.all(
      CHARACTERS.map(async (character) => {
        const rig = await context.assets.loadJson<{
          portrait?: { usable?: boolean };
          master?: { usable?: boolean };
        }>(character.rigPath);
        if (rig?.portrait?.usable === false) return;
        const image = await context.assets.loadImage(character.portraitPath);
        if (image) this.portraits.set(character.id, image);
      }),
    );
  }

  protected tick(dt: number): void {
    const input = this.context.input;
    const session = this.context.session;
    const anyLocked = this.picks[0].locked || this.picks[1].locked;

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
        if (character) {
          session.characters[player] = character.id;
          pick.locked = true;
        }
      }
    }

    if (session.mode === 'cpu' && this.picks[0].locked && !this.cpuPicked) {
      this.cpuTimer += dt;
      if (this.cpuTimer >= 0.6) {
        const choice = pickCpuCharacter(this.picks[0].cursor);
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

  render(g: CanvasRenderingContext2D, width: number, height: number): void {
    if (dotUiEnabled(import.meta.env.DEV, typeof location === 'undefined' ? '' : location.search)) {
      this.renderDot(g);
      return;
    }
    g.fillStyle = COLORS.bg;
    g.fillRect(0, 0, width, height);

    drawText(g, '공룡을 고르세요', width / 2, 110, { font: FONTS.heading, color: COLORS.text });
    this.renderSettingsHint(g, width);

    const gridW = COLS * CELL_W + (COLS - 1) * GAP_X;
    const x0 = (width - gridW) / 2;

    for (let i = 0; i < CELL_COUNT; i++) {
      const x = x0 + (i % COLS) * (CELL_W + GAP_X);
      const y = GRID_Y + Math.floor(i / COLS) * (CELL_H + GAP_Y);
      const character = CHARACTERS[i];

      if (character) {
        this.renderCard(g, x, y, character);
      } else {
        fillRoundRect(g, x, y, CELL_W, CELL_H, 18, COLORS.locked, COLORS.panelBorder, 2);
        drawText(g, '준비 중', x + CELL_W / 2, y + CELL_H / 2, {
          font: FONTS.small,
          color: COLORS.textDim,
        });
      }

      if (this.picks[0].cursor === i) {
        fillRoundRect(g, x - 8, y - 8, CELL_W + 16, CELL_H + 16, 22, null, COLORS.p1, 6);
      }
      if (this.picks[1].cursor === i) {
        fillRoundRect(g, x - 16, y - 16, CELL_W + 32, CELL_H + 32, 26, null, COLORS.p2, 6);
      }
    }

    this.renderSettingsPanel(g);
    this.renderStatus(g, width);
  }

  /** 도트 선택 화면: 보드 슬롯에 초상을 1:1로 넣고 하단 띠에 정보를 그린다. */
  private renderDot(g: CanvasRenderingContext2D): void {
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
        power: statLevel(hovered.damageScale, 0.86, 1.14),
        toughness: statLevel(hovered.baseHealth, 86, 120),
      } : null,
      settings: [
        `난이도 ${settings.cpuDifficulty === 'easy' ? '쉬움' : '보통'}`,
        `도움 ${settings.assist ? '켜짐' : '꺼짐'}`,
        cpuMode ? '1인 대전' : '2인 대전',
      ],
      twoPlayer: !cpuMode,
    });
  }

  /**
   * 계획서 2절: 난이도와 도움 설정 상태를 선택 화면에 명확히 보여 준다.
   * 카드·HUD와 섞이지 않도록 왼쪽 위에 별도 판으로 둔다(C3).
   */
  private renderSettingsPanel(g: CanvasRenderingContext2D): void {
    const settings = this.context.settings.value;
    const cpuMode = this.context.session.mode === 'cpu';
    const x = 40;
    const y = 40;
    const w = 380;
    const h = cpuMode ? 176 : 206;

    fillRoundRect(g, x, y, w, h, 18, COLORS.panel, COLORS.panelBorder, 3);
    drawText(g, '어른 설정', x + 24, y + 36, {
      font: FONTS.small,
      color: COLORS.accent,
      align: 'left',
    });

    drawText(
      g,
      `난이도 · ${settings.cpuDifficulty === 'easy' ? '쉬움' : '보통'}`,
      x + 24,
      y + 78,
      { font: FONTS.tiny, color: COLORS.text, align: 'left' },
    );
    drawText(
      g,
      `도움 설정 · ${settings.assist ? '켜짐' : '꺼짐'}`,
      x + 24,
      y + 114,
      {
        font: FONTS.tiny,
        color: settings.assist ? COLORS.accent : COLORS.textDim,
        align: 'left',
      },
    );
    drawText(g, '1P 체력 1.5배 + CPU 공격 빈도 감소', x + 24, y + 144, {
      font: FONTS.tiny,
      color: COLORS.textDim,
      align: 'left',
    });

    if (!cpuMode) {
      drawText(g, '2인 대전에서는 도움 설정이 적용되지 않습니다', x + 24, y + 178, {
        font: FONTS.tiny,
        color: COLORS.textDim,
        align: 'left',
      });
    }
  }

  /** 음량·흔들림·진동·키 재지정은 제목 화면의 어른 설정에서 바꾼다(프롬프트 6). */
  private renderSettingsHint(g: CanvasRenderingContext2D, width: number): void {
    drawText(g, '난이도·도움 설정·음량·흔들림·진동·키 재지정은 제목 화면의 "어른 설정"에서 바꿉니다', width / 2, 60, {
      font: FONTS.tiny,
      color: COLORS.textDim,
    });
  }

  private renderCard(g: CanvasRenderingContext2D, x: number, y: number, character: CharacterData): void {
    fillRoundRect(g, x, y, CELL_W, CELL_H, 18, character.color, COLORS.panelBorder, 3);

    // 정식 초상(둥근 종 대표색 카드, 2026-10-01): 카드 위쪽을 넓게 채워 얼굴이 작은 화면에서도 보이게 한다.
    const portrait = this.portraits.get(character.id);
    const size = 124;
    if (portrait) {
      g.drawImage(portrait, x + (CELL_W - size) / 2, y + 4, size, size);
    } else {
      g.beginPath();
      g.arc(x + CELL_W / 2, y + 64, 52, 0, Math.PI * 2);
      g.fillStyle = character.accentColor;
      g.globalAlpha = 0.9;
      g.fill();
      g.globalAlpha = 1;
    }

    // 이름 띠: 초상 아래 반투명 띠 위에 이름·유형.
    fillRoundRect(g, x + 6, y + 126, CELL_W - 12, 48, 12, 'rgba(0, 0, 0, 0.35)', null, 0);
    drawText(g, character.name, x + CELL_W / 2, y + 143, { font: FONTS.tiny, color: '#ffffff' });
    drawText(g, character.cardNote ? `${character.archetypeLabel} · ${character.cardNote}` : character.archetypeLabel, x + CELL_W / 2, y + 163, {
      font: FONTS.tiny,
      color: character.cardNote ? COLORS.accent : 'rgba(255, 255, 255, 0.75)',
    });
  }

  private renderStatus(g: CanvasRenderingContext2D, width: number): void {
    const hovered = CHARACTERS[this.picks[0].cursor];

    if (hovered) {
      drawText(g, `${hovered.name} · ${hovered.description}`, width / 2, 880, {
        font: FONTS.body,
        color: COLORS.text,
      });

      const row = 930;
      this.renderStat(g, width / 2 - 400, row, '빠름', statLevel(hovered.speedScale, 0.68, 1.24));
      this.renderStat(g, width / 2, row, '힘', statLevel(hovered.damageScale, 0.86, 1.14));
      this.renderStat(g, width / 2 + 400, row, '단단함', statLevel(hovered.baseHealth, 86, 120));

      drawText(g, `특수기 · ${getMove(hovered.moves.special).name}`, width / 2, 975, {
        font: FONTS.small,
        color: COLORS.textDim,
      });
    }

    // 키보드로 두 사람이 함께 할 때 서로 다른 확인 키를 쓴다(bindings.ts 참고).
    drawText(g, `1P ${lockLabel(this.picks[0])} · 확인 F`, width / 2 - 300, 1020, {
      font: FONTS.small,
      color: COLORS.p1,
    });
    drawText(g, `2P ${lockLabel(this.picks[1])} · 확인 J`, width / 2 + 300, 1020, {
      font: FONTS.small,
      color: COLORS.p2,
    });
    drawText(g, '좌우·상하 이동 · 취소 G(1P) / K(2P) · 패드는 아래쪽 버튼 확인', width / 2, 1058, {
      font: FONTS.small,
      color: COLORS.textDim,
    });
  }

  /** 계획서 1절: 빠름·힘·단단함 3개 아이콘. */
  private renderStat(g: CanvasRenderingContext2D, cx: number, y: number, label: string, level: number): void {
    drawText(g, label, cx - 70, y, { font: FONTS.small, color: COLORS.textDim, align: 'right' });
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.arc(cx - 40 + i * 26, y, 9, 0, Math.PI * 2);
      g.fillStyle = i < level ? COLORS.accent : COLORS.healthBack;
      g.fill();
    }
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

function lockLabel(pick: PlayerPick): string {
  const character = CHARACTERS[pick.cursor];
  if (pick.locked && character) return `확정 · ${character.name}`;
  return '고르는 중';
}

function pickCpuCharacter(excludeIndex: number): CharacterData {
  const others = CHARACTERS.filter((_, index) => index !== excludeIndex);
  const pool = others.length > 0 ? others : CHARACTERS;
  return pool[Math.floor(Math.random() * pool.length)];
}
