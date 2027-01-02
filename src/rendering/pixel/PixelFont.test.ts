import { readFileSync, readdirSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { airName } from '../../combat/air';
import { COMBO_ROUTES, comboName } from '../../combat/combos';
import { GRABS } from '../../combat/grabs';
import { TRAITS } from '../../combat/traits';
import { EVERYONE as CHARACTERS, STAGES, getMove } from '../../data';
import { PROLOGUE, ROUTES, SHORT_NAMES, TRUE_ENDING } from '../../data/story';
import { BODY_FONT, HAN_FONTS, KANA_FONT, PIXEL_FONT_FILES, TITLE_FONT, faceFor } from './PixelFont';

/** 글자를 맡는 두 글꼴. 나머지 하나는 기호용이다. */
const LETTERS = PIXEL_FONT_FILES.filter((f) => f.family === TITLE_FONT || f.family === BODY_FONT);

describe('화면 글꼴', () => {
  it('큰 글씨는 제목 글꼴, 작은 글씨와 대사는 설명 글꼴을 쓴다', () => {
    expect(faceFor(11).family).toBe(BODY_FONT);
    expect(faceFor(24).family).toBe(TITLE_FONT);
    expect(faceFor(18, true).family).toBe(BODY_FONT);
    for (let size = 7; size <= 60; size++) expect(faceFor(size).px).toBeGreaterThan(faceFor(size - 1).px - 1);
  });

  it('글자를 맡는 글꼴 두 개와 라이선스가 함께 배포된다', () => {
    expect(LETTERS).toHaveLength(2);
    for (const name of ['BlackHanSans.txt', 'DoHyeon.txt', 'DelaGothicOne.txt', 'RocknRollOne.txt', 'NotoSansSC.txt', 'NotoSansTC.txt', 'Galmuri.md']) expect(readFileSync(`public/fonts/LICENSE-${name}`, 'utf8')).toContain('SIL Open Font License');
  });

  it('화면 코드에 적힌 한글이 두 글꼴에 모두 들어 있다', () => {
    const sources = ['rendering/pixel', 'scenes', 'ui', 'core', 'data', 'combat', 'input', 'net'].flatMap((folder) => readdirSync(`src/${folder}`)
      .filter((name) => /\.(ts|json)$/.test(name) && !name.includes('.test')).map((name) => readFileSync(`src/${folder}/${name}`, 'utf8')));
    const hangul = new Set(sources.join('').match(/[가-힣]/g));
    for (const { file } of LETTERS) {
      const has = glyphsOf(`public/${file}`);
      expect([...hangul].filter((ch) => !has.has(ch.codePointAt(0)!)), file).toEqual([]);
    }
  });

  it('아케이드 대사의 글자가 두 글꼴에 모두 들어 있다', () => {
    const scripts = [PROLOGUE, TRUE_ENDING, ...ROUTES.flatMap((route) => route.fights.flatMap((fight) => [fight.before, fight.after]))];
    const lines = [
      ...Object.values(SHORT_NAMES), ...ROUTES.flatMap((route) => [route.title, route.note]),
      ...scripts.flatMap((script) => script.beats.map((beat) => beat.text ?? '')),
    ];
    for (const { file } of LETTERS) {
      const has = glyphsOf(`public/${file}`);
      expect(lines.filter((line) => [...line].some((ch) => !'\n·…—「」'.includes(ch) && !has.has(ch.codePointAt(0)!))), file).toEqual([]);
    }
  });

  it('옮긴 글의 글자(ñ á ¿ 등)가 두 글꼴에 모두 들어 있다', () => {
    const used = new Set(readdirSync('src/i18n').filter((name) => !name.includes('.test')).map((name) => readFileSync(`src/i18n/${name}`, 'utf8')).join('').match(/[\u00a1-\u017f]/g));
    for (const { file } of LETTERS) {
      const has = glyphsOf(`public/${file}`);
      expect([...used].filter((ch) => ch !== '·' && !has.has(ch.codePointAt(0)!)), file).toEqual([]);
    }
  });

  it('일본어는 가나로만 쓰고, 그 글자가 두 가나 글꼴에 모두 들어 있다', () => {
    const japanese = ['ja', 'storyJa'].map((name) => readFileSync(`src/i18n/${name}.ts`, 'utf8')).join('にほんご');
    expect(japanese.match(/[\u4e00-\u9fff]/g)).toBeNull();
    const used = new Set(japanese.match(/[\u3000-\u30ff\uff00-\uffef]/g));
    for (const { file } of PIXEL_FONT_FILES.filter((f) => Object.values(KANA_FONT).includes(f.family))) {
      const has = glyphsOf(`public/${file}`);
      expect([...used].filter((ch) => !has.has(ch.codePointAt(0)!)), file).toEqual([]);
    }
  });

  it.each([['zh', 'storyZh'], ['tw', 'storyTw']])('중국어(%s)의 글자가 그 한자 글꼴에 모두 들어 있다', (id, story) => {
    const used = new Set([id, story].map((name) => readFileSync(`src/i18n/${name}.ts`, 'utf8')).join('').match(/[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/g));
    for (const name of Object.values(HAN_FONTS[id])) {
      const has = glyphsOf(`public/fonts/${name}.woff2`);
      expect([...used].filter((ch) => !has.has(ch.codePointAt(0)!)), name).toEqual([]);
    }
  });

  it('공룡·기술·경기장 이름의 글자가 두 글꼴에 모두 들어 있다', () => {
    // 서브셋에 없는 글자는 시스템 글꼴로 대신 그려져 그 글자만 작게 보인다.
    const names = [
      ...STAGES.map((stage) => stage.name),
      ...CHARACTERS.flatMap((c) => [
        c.name, c.description, c.archetypeLabel,
        ...Object.values(c.moves).map((id) => getMove(id).name),
        ...COMBO_ROUTES.map((route) => comboName(c.id, route)), GRABS[c.id].name, airName(c.id, 'pop'), airName(c.id, 'end'), ...Object.values(TRAITS[c.id]),
      ]),
    ];
    for (const { file } of LETTERS) {
      const has = glyphsOf(`public/${file}`);
      const missing = names.filter((name) => [...name].some((ch) => ch !== '·' && !has.has(ch.codePointAt(0)!)));
      expect(missing, file).toEqual([]);
    }
  });
});

/** woff2 안의 cmap(형식 4)에서 들어 있는 글자 번호를 읽는다. */
function glyphsOf(path: string): Set<number> {
  const file = readFileSync(path);
  let at = 48;
  const base128 = (): number => {
    let value = 0;
    for (;;) {
      const byte = file[at++];
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
  };
  let offset = 0, cmap = -1;
  for (let i = 0; i < file.readUInt16BE(12); i++) {
    const flags = file[at++], tag = flags & 63, version = flags >> 6;
    if (tag === 63) at += 4;
    let size = base128();
    // glyf(10)·loca(11)는 0번, 나머지는 0이 아닌 번호가 변환된 표다.
    if (tag === 10 || tag === 11 ? version === 0 : version !== 0) size = base128();
    if (tag === 0) cmap = offset;
    offset += size;
  }
  const data = brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20))).subarray(cmap);
  const found = new Set<number>();
  for (let i = 0; i < data.readUInt16BE(2); i++) {
    const table = data.subarray(data.readUInt32BE(4 + i * 8 + 4));
    if (table.readUInt16BE(0) !== 4) continue;
    const seg = table.readUInt16BE(6);
    for (let k = 0; k < seg; k += 2) {
      const end = table.readUInt16BE(14 + k), start = table.readUInt16BE(16 + seg + k);
      for (let code = start; code <= end && code !== 0xffff; code++) found.add(code);
    }
  }
  return found;
}
