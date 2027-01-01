import type { GameContext } from '../core/GameContext';
import type { GameMode } from '../core/session';
import { BaseScene } from './BaseScene';
import { DexScene } from './DexScene';
import { SettingsScene } from './SettingsScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { OnlineScene } from './OnlineScene';
import { TitleScene } from './TitleScene';
import { guideKeys } from './guideKeys';
import { openArcade } from './arcadeFlow';
import { moveListIndex } from '../ui/menu';
import { drawModeScreen } from '../rendering/pixel/PixelScreens';

export type MenuId = GameMode | 'arcade' | 'online' | 'dex' | 'settings';

interface ModeOption {
  id: MenuId;
  label: string;
  hint: string;
}

const OPTIONS: ModeOption[] = [
  { id: 'arcade', label: '스토리 모드', hint: '이야기를 따라 싸우고 새 공룡과 경기장을 엽니다' },
  { id: 'cpu', label: '1인 대전', hint: '2P는 컴퓨터가 조종합니다' },
  { id: 'versus', label: '2인 대전', hint: '한 기기에서 두 사람이 겨룹니다' },
  { id: 'online', label: '온라인 대전', hint: '한 명이 방을 만들고 한 명이 들어와요' },
  { id: 'dex', label: '공룡 도감', hint: '공룡 열두 마리가 어디서 어떻게 살았는지 알아봐요' },
  { id: 'settings', label: '어른 설정', hint: '난이도, 도움, 소리, 키를 바꿔요' },
];

/** 메인 메뉴. 다른 화면에서 돌아오면 들어갔던 줄을 그대로 가리킨다. */
export class ModeScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'ModeScene';
  readonly local = true;
  private index: number;
  private time = 0;

  constructor(at: MenuId = 'arcade') {
    super();
    this.index = OPTIONS.findIndex((option) => option.id === at);
  }

  enter(context: GameContext): void {
    super.enter(context);
    context.audio.playBgm('title');
  }

  protected tick(dt: number): void {
    this.time += dt;
    const input = this.context.input;

    if (input.anyPressed('cancel')) {
      this.context.setScene(new TitleScene());
      return;
    }
    if (input.anyPressed('up')) this.index = moveListIndex(this.index, OPTIONS.length, -1);
    if (input.anyPressed('down')) this.index = moveListIndex(this.index, OPTIONS.length, 1);
    if (input.anyPressed('confirm')) {
      const { id } = OPTIONS[this.index];
      // 화면 버튼은 한 사람 몫뿐이다.
      if (id === 'versus' && input.touching) {
        this.context.audio.playSfx('ui_cancel');
        return;
      }
      if (id === 'online' || id === 'dex' || id === 'settings') {
        this.context.setScene(id === 'online' ? new OnlineScene() : id === 'dex' ? new DexScene() : new SettingsScene());
        return;
      }
      if (id === 'arcade') {
        openArcade(this.context);
        return;
      }
      this.context.session.mode = id;
      this.context.session.arcade = null;
      this.context.setScene(new CharacterSelectScene());
    }
  }

  render(g: CanvasRenderingContext2D): void {
    drawModeScreen(g, {
      loader: this.context.assets,
      options: OPTIONS.map((option) => option.label),
      index: this.index,
      hint: this.context.input.touching && OPTIONS[this.index].id === 'versus' ? '터치 화면에서는 온라인 대전으로 둘이 할 수 있어요' : OPTIONS[this.index].hint,
      time: this.time,
      guide: guideKeys(this.context)[0],
    });
  }
}
