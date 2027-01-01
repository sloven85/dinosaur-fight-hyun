import { tr } from '../i18n';
import type { PlayerIndex } from '../input/InputManager';
import type { CharacterAssets } from '../rendering/CharacterAssets';
import { BaseScene } from './BaseScene';
import { BattleScene } from './BattleScene';
import { fightSnow } from './arcadeFlow';
import { ArcadeSelectScene } from './ArcadeSelectScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { ModeScene } from './ModeScene';
import { moveListIndex } from '../ui/menu';
import { drawResultScreen } from '../rendering/pixel/PixelScreens';
import { PixelBackground } from '../rendering/pixel/PixelBackground';
import { CHARACTERS } from '../data';
import { resolveLooks } from '../data/skins';

interface ResultOption {
  label: string;
  run: () => void;
}

export class ResultScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'ResultScene';
  private index = 0;
  private armed = false;
  /** 결과 화면 뒤에 깔 경기장 밀림 배경(전투와 같은 레이어·같은 시차). */
  private backdrop: PixelBackground | null = null;

  constructor(
    private readonly winner: PlayerIndex | null,
    private readonly characterAssets: [CharacterAssets, CharacterAssets] | null = null,
  ) {
    super();
  }

  private get options(): ResultOption[] {
    const arcade = this.context.session.arcade !== null;
    return [
      { label: arcade ? '다시 도전' : '다시 대전', run: () => this.context.setScene(new BattleScene(this.characterAssets)) },
      arcade
        ? { label: '이야기 고르기', run: () => this.context.setScene(new ArcadeSelectScene()) }
        : { label: '공룡 바꾸기', run: () => this.context.setScene(new CharacterSelectScene()) },
      { label: '메인 메뉴로', run: () => this.context.setScene(new ModeScene(this.context.net ? 'online' : this.context.session.mode)) },
    ];
  }

  protected tick(_dt: number): void {
    const input = this.context.input;
    // A finishing mash must not confirm a rematch before either player releases.
    if (!this.armed) {
      this.armed = !input.isHeld(0, 'confirm') && !input.isHeld(1, 'confirm');
      return;
    }
    const options = this.options;

    // 결과 화면 버튼은 가로로 늘어놓는다 — 좌우로도 움직여야 보이는 방향과 맞는다(정종길 11/4).
    if (input.anyPressed('left') || input.anyPressed('up')) this.index = moveListIndex(this.index, options.length, -1);
    if (input.anyPressed('right') || input.anyPressed('down')) this.index = moveListIndex(this.index, options.length, 1);
    if (input.anyPressed('confirm')) {
      options[this.index].run();
    }
  }

  render(g: CanvasRenderingContext2D): void {
    this.backdrop ??= new PixelBackground(this.context.assets);
    this.backdrop.snow = fightSnow(this.context);
    const winnerId = this.winner === null ? null : this.context.session.characters[this.winner];
    drawResultScreen(g, {
      loader: this.context.assets,
      winner: this.winner,
      winnerId,
      winnerLook: this.winner === null ? false : resolveLooks(this.context.session.characters, this.context.session.skins)[this.winner],
      headline: this.context.session.arcade ? '아깝다! 한 번 더!'
        : this.winner !== null && this.context.net ? tr('{0} 승리', this.context.net.nameOf(this.winner)) : undefined,
      winnerName: winnerId ? CHARACTERS.find((character) => character.id === winnerId)?.name : undefined,
      options: this.options.map((option) => option.label),
      index: this.index,
      stage: this.context.session.stage,
      background: this.backdrop,
    });
  }
}
