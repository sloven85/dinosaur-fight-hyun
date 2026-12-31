import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { comboArt } from '../../combat/combos';
import type { MoveData } from '../../combat/types';
import { CHARACTERS } from '../../data';
import { windDown } from './DuelMotion';
import { readPng, type Sheet } from './readPng.testutil';
import type { SpriteManifest } from './SpeciesSprite';

const index = JSON.parse(readFileSync('dev-art/species/index.json', 'utf8')) as { species: Record<string, { character: string }> };
const folderOf = (id: string) => Object.keys(index.species).find((k) => index.species[k].character === id)!;
const manifestOf = (folder: string) => JSON.parse(readFileSync(`dev-art/species/${folder}/duel.json`, 'utf8')) as SpriteManifest;

/** 그림 한 장의 픽셀. 번호가 달라도 같은 그림이면 같은 값이다. */
function pixels(sheet: Sheet, manifest: SpriteManifest, i: number): string {
  const f = manifest.frames[i], rows: string[] = [`${f.w}x${f.h}`];
  for (let y = 0; y < f.h; y++) {
    const at = ((f.y + y) * sheet.width + f.x) * 4;
    rows.push(Buffer.from(sheet.rgba.subarray(at, at + f.w * 4)).toString('base64'));
  }
  return rows.join();
}

describe('동작의 세밀함', () => {
  it('두 번째 약은 첫 번째 약과 다른 그림으로 때린다', () => {
    for (const { id } of CHARACTERS) {
      const folder = folderOf(id), manifest = manifestOf(folder);
      const sheet = readPng(`dev-art/species/${folder}/duel.png`);
      const first = pixels(sheet, manifest, manifest.clips.light.frames[4]);
      expect(pixels(sheet, manifest, comboArt(`${id}_LL`)!.poses[4]) === first, id).toBe(false);
    }
  });

  it('때린 뒤 뻗은 자세를 보인 다음 끊김 없이 거두고, 한 토막에 머물지 않는다', () => {
    const hit = { from: 8, to: 10, box: { x: 0, y: -100, w: 100, h: 100 } };
    const move = { startupFrames: 8, script: { frames: 60, hits: [hit] } } as unknown as MoveData;
    const steps = Array.from({ length: 50 }, (_, i) => windDown(move, 10 + i));
    expect(steps[0]).toMatchObject({ step: 5, weight: 1 });
    expect([...new Set(steps.map((s) => s.step))]).toEqual([5, 6, 7, 8]);
    for (const step of [5, 6, 7, 8]) expect(steps.filter((s) => s.step === step).length).toBeLessThanOrEqual(18);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i].weight).toBeLessThanOrEqual(steps[i - 1].weight);
      expect(steps[i - 1].weight - steps[i].weight).toBeLessThan(0.08);
    }
  });

  it('안킬로는 기술을 써도 몸 색이 그대로다', () => {
    for (const [folder, body, groups] of [['anky', '8d5b3c', [14, 22, 30, 60, 68]]] as const) {
      const manifest = manifestOf(folder), sheet = readPng(`dev-art/species/${folder}/duel.png`);
      for (const from of groups) {
        const count = new Map<string, number>();
        for (let i = from; i < Math.min(from + 8, manifest.frames.length); i++) {
          const f = manifest.frames[i];
          for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) {
            const at = (y * sheet.width + x) * 4;
            if (sheet.rgba[at + 3]) { const c = Buffer.from(sheet.rgba.subarray(at, at + 3)).toString('hex'); count.set(c, (count.get(c) ?? 0) + 1); }
          }
        }
        // 외곽선(가장 어두운 색)을 뺀 가장 넓은 색이 몸 색이다.
        const [widest] = [...count].filter(([c]) => parseInt(c.slice(2, 4), 16) > 0x30).sort((a, b) => b[1] - a[1])[0];
        expect(widest, `${folder} ${from}`).toBe(body);
      }
    }
  });

  it('티라노는 기술을 써도 몸의 풀색이 서 있을 때와 같다', () => {
    // 색이 여러 단계인 그림이라 가장 넓은 색 하나 대신 풀색 부분의 평균을 견준다.
    const manifest = manifestOf('trex'), sheet = readPng('dev-art/species/trex/duel.png');
    const green = (frames: number[]): number[] => {
      const sum = [0, 0, 0]; let n = 0;
      for (const i of frames) {
        const f = manifest.frames[i];
        for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) {
          const at = (y * sheet.width + x) * 4, [r, g, b, a] = sheet.rgba.subarray(at, at + 4);
          if (a && g > 0x40 && g > r * 1.1 && g > b * 1.3) { sum[0] += r; sum[1] += g; sum[2] += b; n++; }
        }
      }
      return sum.map((v) => v / n);
    };
    const idle = green(manifest.clips.idle.frames);
    for (let i = 0; i < manifest.frames.length; i++) {
      green([i]).forEach((v, c) => expect(Math.abs(v - idle[c]), `${i}번 그림 ${'빨초파'[c]}`).toBeLessThan(14));
    }
  });
});
