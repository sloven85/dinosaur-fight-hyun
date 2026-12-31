/**
 * 픽셀 글꼴 크기 계약 검증.
 *
 * Galmuri 는 em(upm) 1000/1200/1500 에 글리프 상자를 900/1100/1400 으로 그린다.
 * 따라서 캔버스 글꼴 크기는 upm/100(=10/12/15px)이어야 1단위=0.01px 격자가 화면 픽셀과 맞는다.
 * 이 비율이 어긋나면(예: 11px 로 그리면) 스트로크가 반 픽셀에 걸려 묵→무, 본→븐 처럼 획이 사라진다
 * — 2026-10-31 캡처로 확인한 글자 깨짐의 원인이었다.
 */
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { COMBO_ROUTES, comboName } from '../../combat/combos';
import { GRABS } from '../../combat/grabs';
import { TRAITS } from '../../combat/traits';
import { CHARACTERS, STAGES, getMove } from '../../data';
import { PROLOGUE, ROUTES, SHORT_NAMES, TRUE_ENDING } from '../../data/story';
import { PIXEL_FONT_FILES, pixelFaceFor } from './PixelFont';

const UPM: Record<string, number> = { Galmuri9: 1000, Galmuri11: 1200, Galmuri14: 1500 };

describe('픽셀 글꼴 크기', () => {
  it('글꼴 크기는 항상 upm/100 이고, 잉크 높이는 (글꼴 크기 - 1)px 다', () => {
    for (const size of [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 34]) {
      const face = pixelFaceFor(size);
      const base = UPM[face.family] / 100;
      expect(face.px % base, `size ${size} → ${face.family} @${face.px}px`).toBe(0);
      // 정수배(k)에서 잉크 높이는 글꼴 상자(1100/1200em 등)만큼: px - k.
      const k = face.px / base;
      expect(face.ink).toBe(face.px - k);
    }
  });

  it('요청 크기가 커지면 고른 글꼴의 잉크 높이도 줄지 않는다', () => {
    let prev = 0;
    for (let size = 6; size <= 40; size++) {
      const { ink } = pixelFaceFor(size);
      expect(ink).toBeGreaterThanOrEqual(prev);
      prev = ink;
    }
  });

  it('세 가지 Galmuri 서브셋만 쓴다(다른 글꼴은 폴백일 뿐)', () => {
    expect(PIXEL_FONT_FILES.map((f) => f.family)).toEqual(['Galmuri9', 'Galmuri11', 'Galmuri14']);
    expect(PIXEL_FONT_FILES.every((f) => f.file.endsWith('.woff2'))).toBe(true);
  });

  it('아케이드 대사의 글자가 세 글꼴에 모두 들어 있다', () => {
    const scripts = [PROLOGUE, TRUE_ENDING, ...ROUTES.flatMap((route) => route.fights.flatMap((fight) => [fight.before, fight.after]))];
    const lines = [
      ...Object.values(SHORT_NAMES), ...ROUTES.flatMap((route) => [route.title, route.note]),
      ...scripts.flatMap((script) => script.beats.map((beat) => beat.text ?? '')),
    ];
    for (const { file } of PIXEL_FONT_FILES) {
      const has = glyphsOf(`public/${file}`);
      expect(lines.filter((line) => [...line].some((ch) => ch !== '\n' && !has.has(ch.codePointAt(0)!))), file).toEqual([]);
    }
  });

  it('공룡·기술·경기장 이름의 글자가 세 글꼴에 모두 들어 있다', () => {
    // 서브셋에 없는 글자는 시스템 글꼴로 대신 그려져 그 글자만 작게 보인다.
    const names = [
      ...STAGES.map((stage) => stage.name),
      ...CHARACTERS.flatMap((c) => [
        c.name, c.description, c.archetypeLabel,
        ...Object.values(c.moves).map((id) => getMove(id).name),
        ...COMBO_ROUTES.map((route) => comboName(c.id, route)), GRABS[c.id].name, ...Object.values(TRAITS[c.id]),
      ]),
    ];
    for (const { file } of PIXEL_FONT_FILES) {
      const has = glyphsOf(`public/${file}`);
      const missing = names.filter((name) => [...name].some((ch) => !has.has(ch.codePointAt(0)!)));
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
