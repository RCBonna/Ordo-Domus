import { describe, expect, it } from 'vitest';
import { scrubObservabilityValue } from './observability';

describe('scrubObservabilityValue', () => {
  it('redige chaves sensiveis independente de maiusculas/minusculas (imageBase64, audioBase64, codigo_convite)', () => {
    const scrubbed = scrubObservabilityValue({
      mode: 'snapshot',
      imageBase64: 'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAQAcJaQAA3AA/vuUAAA=',
      audioBase64: 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////',
      Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9',
      codigo_convite: 'daf2d4d4-0b95-4873-b8e0-9ca9dd152aa7',
      apiKey: 'secret-api-key',
      nested: {
        transcricao: 'comprei 2 caixas de leite',
      },
    });

    expect(scrubbed).toEqual({
      mode: 'snapshot',
      imageBase64: '[redacted]',
      audioBase64: '[redacted]',
      Authorization: '[redacted]',
      codigo_convite: '[redacted]',
      apiKey: '[redacted]',
      nested: {
        transcricao: '[redacted]',
      },
    });
  });

  it('mascara e-mails, UUIDs e sequencias numericas longas em textos livres', () => {
    const scrubbed = scrubObservabilityValue({
      message: 'Erro na unidade 2d305ffe-2a5c-4c12-a936-a512ddbf2f79 para usuario@exemplo.com doc 12345678901',
    });

    expect(scrubbed).toEqual({
      message: 'Erro na unidade [uuid] para [email] doc [number]',
    });
  });
});
