import { expect, it } from 'vitest';
import { NAME_MAX, cleanName } from './PeerLink';

it('상대가 보낸 이름은 짧은 한 줄로만 받는다', () => {
  expect(cleanName('  공룡\n 대장 ')).toBe('공룡 대장');
  expect([...cleanName('가'.repeat(50))]).toHaveLength(NAME_MAX);
  expect([...cleanName('🦖'.repeat(50))]).toHaveLength(NAME_MAX);
  for (const junk of [undefined, null, 3, {}, ['x']]) expect(cleanName(junk)).toBe('');
});
