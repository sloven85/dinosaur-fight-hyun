import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  SettingsStore,
  sanitizeSettings,
  type SettingsStorage,
} from './settings';

class FakeStorage implements SettingsStorage {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

/** 저장이 항상 실패하는 저장소(사생활 보호 모드·용량 초과 등). */
class ThrowingStorage implements SettingsStorage {
  getItem(): string | null {
    return null;
  }
  setItem(): void {
    throw new Error('저장 실패');
  }
}

describe('설정 기본값', () => {
  it('저장소가 없으면 기본값으로 시작한다', () => {
    const store = new SettingsStore(null);
    expect(store.value).toEqual(DEFAULT_SETTINGS);
    expect(store.difficulty).toBe('easy');
    expect(store.assist).toBe(false);
  });

  it('난이도·도움 설정을 바꾸고 다시 읽으면 그대로 남는다', () => {
    const storage = new FakeStorage();
    const first = new SettingsStore(storage);
    first.update({ cpuDifficulty: 'normal', assist: true, sfxVolume: 0.3 });
    first.update({ keyMapping: { light: ['KeyF'] } });

    const second = new SettingsStore(storage);
    expect(second.difficulty).toBe('normal');
    expect(second.assist).toBe(true);
    expect(second.value.sfxVolume).toBeCloseTo(0.3, 5);
    expect(second.value.keyMapping.light).toEqual(['KeyF']);
  });

  it('토글은 값을 뒤집고 저장한다', () => {
    const store = new SettingsStore(new FakeStorage());
    expect(store.toggleAssist()).toBe(true);
    expect(store.toggleAssist()).toBe(false);
    expect(store.cycleDifficulty()).toBe('normal');
    expect(store.cycleDifficulty()).toBe('easy');
  });
});

describe('깨진 저장값 처리', () => {
  it('JSON이 깨져 있어도 기본값으로 시작하고 예외를 던지지 않는다', () => {
    const storage = new FakeStorage();
    storage.setItem(SETTINGS_STORAGE_KEY, '{ this is not json');

    expect(() => new SettingsStore(storage)).not.toThrow();
    expect(new SettingsStore(storage).value).toEqual(DEFAULT_SETTINGS);
  });

  it('필드별로 잘못된 값은 기본값으로 되돌린다', () => {
    const sanitized = sanitizeSettings({
      cpuDifficulty: 'hard',
      assist: 'yes',
      sfxVolume: 42,
      screenShake: 'nope',
      keyMapping: { light: 'KeyF', heavy: ['KeyG', 3] },
    });

    expect(sanitized.cpuDifficulty).toBe('easy');
    expect(sanitized.assist).toBe(false);
    expect(sanitized.sfxVolume).toBe(1);
    expect(sanitized.screenShake).toBe(true);
    expect(sanitized.keyMapping).toEqual({ heavy: ['KeyG'] });
  });
});

describe('저장 실패 대응 (프롬프트 5)', () => {
  it('저장이 실패해도 예외 없이 이번 판 값을 유지한다', () => {
    const store = new SettingsStore(new ThrowingStorage());

    expect(() => store.update({ assist: true })).not.toThrow();
    expect(store.assist).toBe(true);
    expect(() => store.cycleDifficulty()).not.toThrow();
    expect(store.difficulty).toBe('normal');
  });
});

describe('어른용 설정 실제 반영 (프롬프트 6)', () => {
  it('나누기 전에 저장한 음량은 음악과 효과음이 함께 이어받는다', () => {
    expect(sanitizeSettings({ volume: 0.4 })).toMatchObject({ musicVolume: 0.4, sfxVolume: 0.4 });
    expect(sanitizeSettings({ volume: 0.4, musicVolume: 0 })).toMatchObject({ musicVolume: 0, sfxVolume: 0.4 });
  });
  it('음량·화면 흔들림·진동·전체화면을 저장하고 다시 읽는다', () => {
    const storage = new FakeStorage();
    const first = new SettingsStore(storage);
    first.update({ musicVolume: 0.2, screenShake: false, vibration: false, fullscreen: true });

    const second = new SettingsStore(storage);
    expect(second.value.musicVolume).toBeCloseTo(0.2, 5);
    expect(second.value.screenShake).toBe(false);
    expect(second.value.vibration).toBe(false);
    expect(second.value.fullscreen).toBe(true);
  });

  it('전체화면 기본값은 꺼짐이고 잘못된 값은 기본값으로 되돌린다', () => {
    expect(DEFAULT_SETTINGS.fullscreen).toBe(false);
    expect(sanitizeSettings({ fullscreen: 'yes' }).fullscreen).toBe(false);
  });

  it('키 재지정을 한 키씩 바꾸고 지우고 초기화한다', () => {
    const store = new SettingsStore(new FakeStorage());
    store.setKeyMapping('1.light', ['KeyQ']);
    expect(store.value.keyMapping['1.light']).toEqual(['KeyQ']);

    store.setKeyMapping('2.heavy', ['KeyP']);
    store.clearKeyMapping('1.light');
    expect(store.value.keyMapping['1.light']).toBeUndefined();
    expect(store.value.keyMapping['2.heavy']).toEqual(['KeyP']);

    store.resetKeyMapping();
    expect(store.value.keyMapping).toEqual({});
  });

  it('키 재지정의 잘못된 값은 버린다', () => {
    const sanitized = sanitizeSettings({
      keyMapping: { '1.light': ['KeyQ', 5], '2.light': 'KeyW', '1.heavy': [] },
    });
    expect(sanitized.keyMapping).toEqual({ '1.light': ['KeyQ'] });
  });

  it('고른 언어를 기억하고, 모르는 언어는 기기 언어를 따르게 둔다', () => {
    const storage = new FakeStorage();
    new SettingsStore(storage).update({ language: 'en' });
    expect(new SettingsStore(storage).value.language).toBe('en');
    new SettingsStore(storage).update({ language: 'xx' as never });
    expect(new SettingsStore(storage).value.language).toBeNull();
  });
});
