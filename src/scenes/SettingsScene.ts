import { LANGUAGES, language, setLanguage, tr } from '../i18n';
import { ACTIONS, type Action } from '../input/actions';
import { ACTION_LABELS, KEYBOARD_BINDINGS, bindingKeyFor, keyCodeLabel } from '../input/bindings';
import type { PlayerIndex } from '../input/InputManager';
import { BaseScene } from './BaseScene';
import { ModeScene } from './ModeScene';
import { moveListIndex } from '../ui/menu';
import { drawSettingsScreen } from '../rendering/pixel/PixelScreens';

type Mode = 'main' | 'keys' | 'resetArcade';

type RowKind =
  | 'difficulty'
  | 'assist'
  | 'musicVolume'
  | 'sfxVolume'
  | 'shake'
  | 'vibration'
  | 'fullscreen'
  | 'keyGuide'
  | 'language'
  | 'unlockAll'
  | 'keys1'
  | 'keys2'
  | 'resetKeys'
  | 'resetArcade'
  | 'back';

interface Row {
  kind: RowKind;
  label: string;
  /** 고르고 있을 때 아래에 나오는 한 줄 설명. */
  note: string;
}

const ROWS: Row[] = [
  { kind: 'language', label: '언어 (Language)', note: '글과 진행자 목소리의 언어예요' },
  { kind: 'difficulty', label: 'CPU 난이도', note: '컴퓨터가 얼마나 잘 싸우는지 정해요' },
  { kind: 'assist', label: '어린이 도움 설정', note: '컴퓨터와 싸울 때 체력이 늘고 막기가 쉬워져요' },
  { kind: 'musicVolume', label: '음악 크기', note: '뒤에 깔리는 음악의 크기예요' },
  { kind: 'sfxVolume', label: '효과음·목소리 크기', note: '때리는 소리와 진행자 목소리의 크기예요' },
  { kind: 'shake', label: '화면 흔들림', note: '세게 맞으면 화면이 흔들려요. 어지러우면 끄세요' },
  { kind: 'vibration', label: '패드 진동', note: '게임 패드를 쓸 때 맞으면 손에 떨림이 와요' },
  { kind: 'fullscreen', label: '전체화면', note: '주소창을 숨기고 화면에 꽉 채워요' },
  { kind: 'keyGuide', label: '싸울 때 키 안내', note: '싸우는 동안 아래에 누를 키를 보여 줘요' },
  { kind: 'unlockAll', label: '공룡·경기장 모두 열기', note: '스토리를 깨지 않아도 모두 골라요. 색은 도전과제로 열어요' },
  { kind: 'keys1', label: '1P 키 재지정', note: '왼쪽 사람이 쓰는 키를 바꿔요' },
  { kind: 'keys2', label: '2P 키 재지정', note: '오른쪽 사람이 쓰는 키를 바꿔요' },
  { kind: 'resetKeys', label: '키 재지정 초기화', note: '바꾼 키를 모두 처음으로 되돌려요' },
  { kind: 'resetArcade', label: '스토리 처음부터', note: '이야기 기록을 지우고 처음부터 해요. 색은 남아요' },
  { kind: 'back', label: '돌아가기', note: '메뉴로 가요' },
];

const VOLUME_STEP = 0.1;

/**
 * 계획서 2절 어른용 설정 화면(프롬프트 6: 실제 반영).
 * 난이도·도움·소리 크기·흔들림·진동·전체화면·키 재지정을 바꾸면 즉시 저장·적용된다.
 */
export class SettingsScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'SettingsScene';
  private mode: Mode = 'main';
  private index = 0;
  private keyPlayer: PlayerIndex = 0;
  private keyIndex = 0;
  /** 아케이드 지우기를 되묻는 화면에서 '네'를 골랐는지. */
  private resetYes = false;
  private capturing: Action | null = null;

  protected tick(_dt: number): void {
    const input = this.context.input;
    if (this.capturing) return; // 키 입력 대기 중에는 메뉴 이동을 막는다.

    if (this.mode === 'keys') {
      this.tickKeys();
      return;
    }

    if (this.mode === 'resetArcade') {
      if ((['up', 'down', 'left', 'right'] as const).some((key) => input.anyPressed(key))) this.resetYes = !this.resetYes;
      const chosen = input.anyPressed('confirm');
      if (chosen && this.resetYes) this.context.progress.reset();
      if (chosen || input.anyPressed('cancel')) this.mode = 'main';
      return;
    }

    if (input.anyPressed('cancel')) {
      this.context.setScene(new ModeScene('settings'));
      return;
    }
    if (input.anyPressed('up')) this.index = moveListIndex(this.index, ROWS.length, -1);
    if (input.anyPressed('down')) this.index = moveListIndex(this.index, ROWS.length, 1);

    const row = ROWS[this.index];
    if (input.anyPressed('left')) this.adjust(row.kind, -1);
    if (input.anyPressed('right')) this.adjust(row.kind, 1);
    if (input.anyPressed('confirm')) this.activate(row.kind);
  }

  private adjust(kind: RowKind, direction: 1 | -1): void {
    const settings = this.context.settings;
    switch (kind) {
      case 'language': {
        const at = LANGUAGES.findIndex((one) => one.id === language());
        const next = LANGUAGES[(at + direction + LANGUAGES.length) % LANGUAGES.length].id;
        settings.update({ language: next });
        setLanguage(next);
        this.context.audio.loadSfx();
        break;
      }
      case 'difficulty':
        settings.update({ cpuDifficulty: settings.difficulty === 'easy' ? 'normal' : 'easy' });
        break;
      case 'assist':
        settings.update({ assist: !settings.assist });
        break;
      case 'musicVolume':
      case 'sfxVolume': {
        const next = clamp01(Math.round((settings.value[kind] + direction * VOLUME_STEP) * 10) / 10);
        settings.update({ [kind]: next });
        const { audio } = this.context, { musicVolume, sfxVolume } = settings.value;
        audio.setVolume(sfxVolume, musicVolume);
        // 음악은 계속 나오고 있으니, 효과음만 바뀐 크기로 한 번 들려 준다.
        if (kind === 'sfxVolume') audio.playSfx('move_bite');
        break;
      }
      case 'shake':
        settings.update({ screenShake: !settings.value.screenShake });
        break;
      case 'vibration':
        settings.update({ vibration: !settings.value.vibration });
        break;
      case 'fullscreen':
        this.setFullscreen(!isFullscreen());
        break;
      case 'keyGuide':
        settings.update({ keyGuide: !settings.value.keyGuide });
        break;
      case 'unlockAll':
        settings.update({ unlockAll: !settings.value.unlockAll });
        break;
      default:
        break;
    }
  }

  private activate(kind: RowKind): void {
    switch (kind) {
      case 'language':
      case 'difficulty':
      case 'assist':
      case 'musicVolume':
      case 'sfxVolume':
      case 'shake':
      case 'vibration':
      case 'fullscreen':
      case 'keyGuide':
      case 'unlockAll':
        this.adjust(kind, 1);
        break;
      case 'keys1':
        this.mode = 'keys';
        this.keyPlayer = 0;
        this.keyIndex = 0;
        break;
      case 'keys2':
        this.mode = 'keys';
        this.keyPlayer = 1;
        this.keyIndex = 0;
        break;
      case 'resetKeys':
        this.context.settings.resetKeyMapping();
        this.context.input.setKeyMapping({});
        break;
      case 'resetArcade':
        if (this.context.progress.untouched) break;
        this.mode = 'resetArcade';
        this.resetYes = false;
        break;
      case 'back':
        this.context.setScene(new ModeScene('settings'));
        break;
    }
  }

  /** 키 재지정 하위 화면: 동작을 고르고 확인을 누르면 다음 키 입력을 잡는다. */
  private tickKeys(): void {
    const input = this.context.input;
    const count = ACTIONS.length + 2; // 동작들 + 초기화 + 뒤로

    if (input.anyPressed('cancel')) {
      this.mode = 'main';
      return;
    }
    if (input.anyPressed('up')) this.keyIndex = moveListIndex(this.keyIndex, count, -1);
    if (input.anyPressed('down')) this.keyIndex = moveListIndex(this.keyIndex, count, 1);
    if (!input.anyPressed('confirm')) return;

    if (this.keyIndex < ACTIONS.length) {
      this.beginCapture(ACTIONS[this.keyIndex]);
    } else if (this.keyIndex === ACTIONS.length) {
      // 이 플레이어의 재지정만 지운다.
      for (const action of ACTIONS) {
        this.context.settings.clearKeyMapping(bindingKeyFor(this.keyPlayer, action));
      }
      this.context.input.setKeyMapping(this.context.settings.value.keyMapping);
    } else {
      this.mode = 'main';
    }
  }

  private beginCapture(action: Action): void {
    this.capturing = action;
    this.context.input.captureNextKey((code) => {
      const settings = this.context.settings;
      settings.setKeyMapping(bindingKeyFor(this.keyPlayer, action), [code]);
      this.context.input.setKeyMapping(settings.value.keyMapping);
      this.capturing = null;
    });
  }

  private setFullscreen(next: boolean): void {
    // 계획서 2절: 전체화면이 실패해도 창 모드에서 계속 플레이한다.
    this.context.settings.update({ fullscreen: next });
    try {
      if (typeof document === 'undefined') return;
      if (next && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.()?.catch(() => undefined);
      } else if (!next && document.fullscreenElement) {
        document.exitFullscreen?.()?.catch(() => undefined);
      }
    } catch {
      // 브라우저가 거부해도 설정만 저장하고 넘어간다.
    }
  }

  render(g: CanvasRenderingContext2D): void {
    if (this.mode === 'keys') {
      this.renderDotKeys(g);
    } else if (this.mode === 'resetArcade') {
      drawSettingsScreen(g, {
        loader: this.context.assets,
        title: '스토리 처음부터',
        hint: '이야기 기록과 연 공룡·경기장을 지웁니다',
        rows: ['아니오', '네, 지울게요'],
        values: ['', ''],
        index: this.resetYes ? 1 : 0,
        footer: '정말 지울까요? 지우면 되돌릴 수 없어요',
      });
    } else {
      drawSettingsScreen(g, {
        loader: this.context.assets,
        title: '설정',
        hint: '좌우로 값을 바꾸고, 확인으로 선택합니다',
        rows: ROWS.map((row) => row.label),
        values: ROWS.map((row) => this.rowValue(row.kind)),
        index: this.index,
        footer: ROWS[this.index].kind === 'fullscreen' && !canFullscreen() ? '이 기기에서는 전체화면을 쓸 수 없어요' : ROWS[this.index].note,
      });
    }
  }

  /** 도트 키 재지정 화면(같은 표 형식). */
  private renderDotKeys(g: CanvasRenderingContext2D): void {
    const rows = [...ACTIONS.map((action) => ACTION_LABELS[action]), '초기화', '뒤로'];
    const values = [
      ...ACTIONS.map((action) => (this.capturing === action ? '입력 대기…' : this.codesLabel(this.keyPlayer, action))),
      '', '',
    ];
    drawSettingsScreen(g, {
      loader: this.context.assets,
      title: this.keyPlayer === 0 ? '1P 키 재지정' : '2P 키 재지정',
      hint: this.capturing ? tr('"{0}" 에 쓸 키를 누르세요', ACTION_LABELS[this.capturing]) : '동작을 고르고 확인을 누른 뒤 새 키를 누릅니다',
      rows,
      values,
      index: this.keyIndex,
      footer: '취소: 설정으로 돌아가기',
    });
  }

  private rowValue(kind: RowKind): string {
    const settings = this.context.settings.value;
    switch (kind) {
      case 'language':
        return LANGUAGES.find((one) => one.id === language())!.name;
      case 'difficulty':
        return settings.cpuDifficulty === 'easy' ? '쉬움' : '보통';
      case 'assist':
        return settings.assist ? '켜짐' : '꺼짐';
      case 'musicVolume':
      case 'sfxVolume':
        return settings[kind] === 0 ? '꺼짐' : `${Math.round(settings[kind] * 100)}%`;
      case 'shake':
        return settings.screenShake ? '켜짐' : '꺼짐';
      case 'vibration':
        return settings.vibration ? '켜짐' : '꺼짐';
      case 'fullscreen':
        // Esc나 새로고침으로도 꺼지므로 저장한 값이 아니라 지금 화면을 본다.
        if (!canFullscreen()) return '쓸 수 없음';
        return isFullscreen() ? '켜짐' : '꺼짐';
      case 'keyGuide':
        return settings.keyGuide ? '켜짐' : '꺼짐';
      case 'unlockAll':
        return settings.unlockAll ? '켜짐' : '꺼짐';
      case 'keys1':
      case 'keys2':
        return '확인 ›';
      case 'resetKeys':
        return '확인 ›';
      case 'resetArcade':
        return this.context.progress.untouched ? '처음 상태' : '확인 ›';
      default:
        return '';
    }
  }

  private codesLabel(player: PlayerIndex, action: Action): string {
    const override = this.context.input.currentKeyMapping[bindingKeyFor(player, action)];
    const codes = override && override.length > 0 ? override : KEYBOARD_BINDINGS[player][action];
    return codes.map((code) => tr(keyCodeLabel(code))).join(' / ');
  }
}

function isFullscreen(): boolean {
  return typeof document !== 'undefined' && !!document.fullscreenElement;
}

function canFullscreen(): boolean {
  return typeof document !== 'undefined' && !!document.documentElement?.requestFullscreen;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
