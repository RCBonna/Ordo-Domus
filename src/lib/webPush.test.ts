import { describe, expect, it } from 'vitest';
import { urlBase64ToUint8Array } from './webPush';

describe('webPush', () => {
  it('converts a base64url VAPID public key to Uint8Array', () => {
    const bytes = urlBase64ToUint8Array('SGVsbG8');
    expect(Array.from(bytes)).toEqual([72, 101, 108, 108, 111]);
  });
});
