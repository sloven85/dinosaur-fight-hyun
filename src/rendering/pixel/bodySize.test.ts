import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PACK_ART } from '../../data';
import { readPng } from './readPng.testutil';
import type { SpriteManifest, SpriteState } from './SpeciesSprite';

const index = JSON.parse(readFileSync('dev-art/species/index.json', 'utf8')) as { species: Record<string, unknown> };

describe('몸 크기(그림 넓이)가 동작마다 들쭉날쭉하지 않다', () => {
  for (const folder of [...Object.keys(index.species), ...Object.keys(PACK_ART)]) {
    it(folder, () => {
      const manifest = JSON.parse(readFileSync(`dev-art/species/${folder}/duel.json`, 'utf8')) as SpriteManifest;
      const sheet = readPng(`dev-art/species/${folder}/duel.png`);
      const area = (i: number): number => {
        const f = manifest.frames[i];
        let n = 0;
        for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) if (sheet.rgba[(y * sheet.width + x) * 4 + 3] > 40) n++;
        return n;
      };
      const idle = manifest.clips.idle.frames.map(area), base = idle.reduce((a, b) => a + b) / idle.length;
      const off = (states: SpriteState[], low: number, high: number) => states.flatMap((state) => manifest.clips[state].frames
        .map((i, step) => [`${state}${step}`, area(i) / base] as const).filter(([, r]) => r < low || r > high));
      // 서서 하는 동작은 서 있을 때와 거의 같고, 강공격·특수기도 서 있을 때보다 눈에 띄게 커지지 않는다.
      expect(off(['walk', 'light'], 0.95, 1.05)).toEqual([]);
      expect(off(['strong', 'special', 'hit', 'victory'], 0.8, 1.07)).toEqual([]);
    });
  }
});
