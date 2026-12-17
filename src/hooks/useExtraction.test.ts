import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabaseClient', () => ({
  supabase: {},
}));

import { getSupportedAudioMimeType } from './useExtraction';

describe('getSupportedAudioMimeType', () => {
  const originalMediaRecorder = globalThis.MediaRecorder;

  afterEach(() => {
    if (originalMediaRecorder) {
      globalThis.MediaRecorder = originalMediaRecorder;
    } else {
      // @ts-expect-error cleanup test stub
      delete globalThis.MediaRecorder;
    }
  });

  it('seleciona audio/mp4 no iOS Safari quando webm/ogg nao sao suportados', () => {
    globalThis.MediaRecorder = {
      isTypeSupported: (type: string) => type === 'audio/mp4',
    } as unknown as typeof MediaRecorder;

    expect(getSupportedAudioMimeType()).toBe('audio/mp4');
  });

  it('prefere audio/webm;codecs=opus quando disponivel', () => {
    globalThis.MediaRecorder = {
      isTypeSupported: (type: string) => type === 'audio/webm;codecs=opus' || type === 'audio/mp4',
    } as unknown as typeof MediaRecorder;

    expect(getSupportedAudioMimeType()).toBe('audio/webm;codecs=opus');
  });
});
