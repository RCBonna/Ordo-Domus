import { describe, expect, it } from 'vitest';
import { buildUnitInviteUrl, DEFAULT_SYSTEM_APP_URL } from './inviteLink';

describe('buildUnitInviteUrl', () => {
  it('anexa o parametro convite mantendo a URL padrao', () => {
    expect(buildUnitInviteUrl(DEFAULT_SYSTEM_APP_URL, 'abc-123')).toBe(
      'https://www.scientiam.app.br/?convite=abc-123',
    );
  });

  it('normaliza URL sem protocolo e preserva query existente', () => {
    expect(buildUnitInviteUrl('www.scientiam.app.br/app?foo=bar', 'xyz-999')).toBe(
      'https://www.scientiam.app.br/app?foo=bar&convite=xyz-999',
    );
  });
});
