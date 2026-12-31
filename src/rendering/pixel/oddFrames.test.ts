import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { SpriteManifest } from './SpeciesSprite';

/** 치켜든 팔 끝에 볏·이마·부리가 하나 더 그려진 원본 그림. 어떤 동작에서도 나오면 안 된다. */
const ODD: Record<string, string[]> = {
  dilo: ['command_heavy_slam_02.png', 'command_heavy_slam_03.png', 'command_heavy_slam_06.png'],
  pachy: ['command_heavy_slam_02.png', 'command_heavy_slam_03.png'],
  ptera: ['command_heavy_slam_02.png', 'command_heavy_slam_03.png'],
};

it.each(Object.keys(ODD))('%s: 머리에 팔이 솟은 그림을 쓰지 않는다', (folder) => {
  const manifest = JSON.parse(readFileSync(`dev-art/species/${folder}/duel.json`, 'utf8')) as SpriteManifest & { frames: { source?: string }[] };
  expect(manifest.frames.map((f) => f.source).filter((s) => ODD[folder].includes(s ?? ''))).toEqual([]);
});
