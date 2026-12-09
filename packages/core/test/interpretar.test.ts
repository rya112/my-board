import { describe, expect, it } from 'vitest';
import { propostaSimples } from '../src/interpretar.ts';

// Quarta-feira.
const HOJE = '2026-12-09';
const p = (texto: string, hoje = HOJE) => {
  const { titulo, data, hora, tipo } = propostaSimples(texto, hoje);
  return { tipo, titulo, data, hora };
};

describe('propostaSimples: tarefa', () => {
  it('sem data nem hora: tarefa para hoje, com maiúscula e espaços arrumados', () => {
    expect(p('  comprar   pão ')).toEqual({ tipo: 'tarefa', titulo: 'Comprar pão', data: HOJE, hora: null });
  });

  it('hoje, amanhã e depois de amanhã, com ou sem preposição', () => {
    expect(p('pagar luz hoje')).toMatchObject({ titulo: 'Pagar luz', data: HOJE });
    expect(p('ligar para o João amanhã')).toMatchObject({ titulo: 'Ligar para o João', data: '2026-12-10' });
    expect(p('para amanha: mandar email')).toMatchObject({ titulo: 'Mandar email', data: '2026-12-10' });
    expect(p('depois de amanhã: lavar o carro')).toMatchObject({ titulo: 'Lavar o carro', data: '2026-12-11' });
  });

  it('dia da semana é a próxima ocorrência depois de hoje', () => {
    expect(p('pagar IPVA na sexta')).toMatchObject({ titulo: 'Pagar IPVA', data: '2026-12-11' });
    expect(p('na próxima segunda revisar contrato')).toMatchObject({ titulo: 'Revisar contrato', data: '2026-12-14' });
    expect(p('feira no sábado')).toMatchObject({ titulo: 'Feira', data: '2026-12-12' });
    // Hoje é quarta: "quarta" é a da semana que vem.
    expect(p('reunião quarta-feira')).toMatchObject({ titulo: 'Reunião', data: '2026-12-16' });
  });

  it('dd/mm, dd/mm/aaaa e "dia N"', () => {
    expect(p('dentista 15/12')).toMatchObject({ titulo: 'Dentista', data: '2026-12-15' });
    // Já passou este ano: o ano que vem.
    expect(p('renovar passaporte até 05/01')).toMatchObject({ titulo: 'Renovar passaporte', data: '2027-01-05' });
    expect(p('20/12/2027 viagem')).toMatchObject({ titulo: 'Viagem', data: '2027-12-20' });
    expect(p('pagar aluguel dia 10')).toMatchObject({ titulo: 'Pagar aluguel', data: '2026-12-10' });
    expect(p('no dia 3 pagar escola')).toMatchObject({ titulo: 'Pagar escola', data: '2027-01-03' });
    // Fevereiro não tem 31: vai para março.
    expect(p('fechar mês dia 31', '2027-02-10')).toMatchObject({ titulo: 'Fechar mês', data: '2027-03-31' });
  });

  it('data que não existe não é data', () => {
    expect(p('código 31/02')).toMatchObject({ titulo: 'Código 31/02', data: HOJE });
  });

  it('hora: com "às", qualquer; solta, a partir de 6h ou com minutos', () => {
    expect(p('dentista dia 15 às 9')).toEqual({ tipo: 'tarefa', titulo: 'Dentista', data: '2026-12-15', hora: '09:00' });
    expect(p('reunião amanhã 14h30')).toMatchObject({ titulo: 'Reunião', data: '2026-12-10', hora: '14:30' });
    expect(p('academia 7h')).toMatchObject({ titulo: 'Academia', hora: '07:00' });
    expect(p('remédio às 1h')).toMatchObject({ titulo: 'Remédio', hora: '01:00' });
    expect(p('backup 2:15')).toMatchObject({ titulo: 'Backup', hora: '02:15' });
    // Duração, não hora.
    expect(p('estudar 1h')).toMatchObject({ titulo: 'Estudar 1h', hora: null });
    expect(p('às 25h')).toMatchObject({ hora: null });
  });

  it('"sem prazo" tira a data', () => {
    expect(p('ler Duna sem prazo')).toMatchObject({ titulo: 'Ler Duna', data: null });
  });

  it('se só sobrou a data, o título é o texto todo', () => {
    expect(p('amanhã')).toMatchObject({ titulo: 'Amanhã', data: '2026-12-10' });
  });

  it('arruma as pontas do título: pontuação e "e" soltos saem, o ponto final fica', () => {
    expect(p('amanhã, - lavar o carro e')).toMatchObject({ titulo: 'Lavar o carro', data: '2026-12-10' });
    expect(p('ligar para o Dr. amanhã')).toMatchObject({ titulo: 'Ligar para o Dr.' });
  });

  it('texto longo cheio de espaços não trava (sem regex de tempo quadrático)', () => {
    const texto = `a${' 	'.repeat(5000)}b${'	, '.repeat(5000)}`;
    const inicio = performance.now();
    expect(p(texto).titulo).toBe('A b');
    expect(performance.now() - inicio).toBeLessThan(200);
  });

  it('palavras parecidas não enganam', () => {
    expect(p('hojeriza de segundas intenções')).toMatchObject({ titulo: 'Hojeriza de segundas intenções', data: HOJE });
    expect(p('fazer as compras')).toMatchObject({ titulo: 'Fazer as compras', hora: null });
  });
});

describe('propostaSimples: ideia', () => {
  it('"ideia:", "ideia -" e 💡 viram ideia, sem data', () => {
    expect(p('ideia: vídeo sobre RAG em Java amanhã')).toEqual({
      tipo: 'ideia',
      titulo: 'Vídeo sobre RAG em Java amanhã',
      data: null,
      hora: null,
    });
    expect(p('Ideia - podcast de finanças')).toMatchObject({ tipo: 'ideia', titulo: 'Podcast de finanças' });
    expect(p('💡 app de receitas')).toMatchObject({ tipo: 'ideia', titulo: 'App de receitas' });
  });

  it('"ideia" no meio da frase não muda o tipo', () => {
    expect(p('ideia de presente para a mãe')).toMatchObject({ tipo: 'tarefa' });
    expect(p('anotar a ideia do vídeo')).toMatchObject({ tipo: 'tarefa' });
  });
});
