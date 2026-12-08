import { describe, expect, it } from 'vitest';
import { type Subprojeto, subprojetoAtivo } from '../src/index.ts';

const exemplo: Subprojeto = { id: 'exemplo', nome: 'Exemplo', variavelAtivacao: 'EXEMPLO_ENABLED' };

describe('subprojetoAtivo', () => {
  it('fica desligado sem a variável', () => {
    expect(subprojetoAtivo(exemplo, {})).toBe(false);
  });

  it('liga só com "true"', () => {
    expect(subprojetoAtivo(exemplo, { EXEMPLO_ENABLED: 'true' })).toBe(true);
    expect(subprojetoAtivo(exemplo, { EXEMPLO_ENABLED: '1' })).toBe(false);
  });
});
