import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { DE } from './de';
import { EN } from './en';
import { ES } from './es';
import { FR } from './fr';
import { JA } from './ja';
import { PT } from './pt';
import { TW } from './tw';
import { ZH } from './zh';
import { setLanguage, tr } from './index';

afterEach(() => setLanguage('ko'));

const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((one) =>
  one.isDirectory() ? files(`${folder}/${one.name}`) : [`${folder}/${one.name}`]);

/** 화면에 나오지 않는 글: 개발자용 알림, 지금 쓰지 않는 옛 그림, 번역 사전 자체. */
const HIDDEN_FILES = /\.test\.|testutil|src\/i18n\/|SpriteStage|SpeciesSprite|moveScript|PixelBackground|AssetLoader|FighterBase|emotion\.ts|src\/main\.ts/;
const HIDDEN_LINES = /new Error\(|console\.|F3: /;

const hangul = (value: string): boolean => /[가-힣]/.test(value);
function koreanIn(file: string): { plain: string[]; mixed: string[] } {
  const lines = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
    .filter((line) => !HIDDEN_LINES.test(line)).map((line) => line.replace(/(^|\s)\/\/.*/, ''));
  const found = lines.flatMap((line) => line.match(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g) ?? []).filter(hangul);
  const read = (raw: string): string => raw.slice(1, -1).replace(/\\n/g, '\n').replace(/\\(.)/g, '$1');
  return { plain: found.filter((one) => !one.includes('${')).map(read), mixed: found.filter((one) => one.startsWith('`') && hangul(one.replace(/\$\{[^}]*\}/g, ''))) };
}

describe.each([['en', EN], ['es', ES], ['pt', PT], ['de', DE], ['fr', FR], ['ja', JA], ['zh', ZH], ['tw', TW]] as const)('번역 %s', (_id, BOOK) => {
  const shown = files('src').filter((file) => /\.(ts|json)$/.test(file) && !HIDDEN_FILES.test(file));

  it('화면에 나오는 한국어 글이 모두 사전에 있다', () => {
    const missing = shown.flatMap((file) => koreanIn(file).plain.filter((one) => !Object.hasOwn(BOOK, one)).map((one) => `${file}: ${one}`));
    expect(missing).toEqual([]);
  });

  it('말을 끼워 넣는 글은 tr로 쓴다', () => {
    expect(shown.flatMap((file) => koreanIn(file).mixed.map((one) => `${file}: ${one}`))).toEqual([]);
  });

  it('옮긴 글에는 한국어가 없고, 끼울 자리의 수가 같다', () => {
    const slots = (value: string): string => (value.match(/\{\d\}/g) ?? []).sort().join();
    for (const [korean, english] of Object.entries(BOOK)) expect([hangul(english), slots(english)], korean).toEqual([false, slots(korean)]);
  });
});

describe('언어', () => {
  it('고른 언어로 옮기고, 끼우는 말도 옮긴다', () => {
    expect(tr('라운드 {0}', 2)).toBe('라운드 2');
    setLanguage('en');
    expect([tr('설정'), tr('특수기 · {0}', '대포효'), tr('지훈')]).toEqual(['Settings', 'Special: Mighty Roar', '지훈']);
    setLanguage('es');
    expect([tr('설정'), tr('{0} 승리', '1P')]).toEqual(['Ajustes', '¡GANA 1P!']);
    setLanguage('pt');
    expect([tr('설정'), tr('{0} 승리', '1P')]).toEqual(['Ajustes', '1P VENCEU!']);
    setLanguage('de');
    expect([tr('설정'), tr('{0} 승리', '1P')]).toEqual(['Optionen', '1P GEWINNT!']);
    setLanguage('fr');
    expect([tr('설정'), tr('{0} 승리', '1P')]).toEqual(['Réglages', '1P GAGNE\u00a0!']);
    setLanguage('ja');
    expect([tr('설정'), tr('{0} 승리', '1P')]).toEqual(['せってい', '1Pの かち！']);
    setLanguage('zh');
    expect([tr('설정'), tr('{0} 승리', '1P')]).toEqual(['设置', '1P赢了！']);
    setLanguage('tw');
    expect([tr('설정'), tr('{0} 승리', '1P')]).toEqual(['設定', '1P贏了！']);
  });
});
