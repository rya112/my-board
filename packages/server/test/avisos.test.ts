import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarRepositorioAvisos, type RepositorioAvisos } from '../src/avisos/agendador.ts';
import { type BancoDeTeste, criarBancoDeTeste, SEM_BANCO } from './apoio/banco-teste.ts';

describe.skipIf(SEM_BANCO)('repositório de avisos (Postgres)', () => {
  let teste: BancoDeTeste;
  let repo: RepositorioAvisos;

  beforeAll(async () => {
    teste = await criarBancoDeTeste();
    repo = criarRepositorioAvisos(teste.banco);
  });
  afterAll(() => teste?.encerrar());

  it('reserva uma vez por tipo, dia e chat', async () => {
    expect(await repo.reservar('manha', '2030-05-01', 111)).toBe(true);
    expect(await repo.reservar('manha', '2030-05-01', 111)).toBe(false);
    expect(await repo.reservar('noite', '2030-05-01', 111)).toBe(true);
    expect(await repo.reservar('manha', '2030-05-02', 111)).toBe(true);
    expect(await repo.reservar('manha', '2030-05-01', 222)).toBe(true);
  });

  it('reservas simultâneas: só uma ganha', async () => {
    const r = await Promise.all([repo.reservar('manha', '2030-06-01', 111), repo.reservar('manha', '2030-06-01', 111)]);
    expect(r.sort()).toEqual([false, true]);
  });

  it('liberar permite reservar de novo', async () => {
    expect(await repo.reservar('noite', '2030-07-01', 111)).toBe(true);
    await repo.liberar('noite', '2030-07-01', 111);
    expect(await repo.reservar('noite', '2030-07-01', 111)).toBe(true);
  });

  it('o banco recusa tipo desconhecido', async () => {
    await expect(
      teste.banco.sql`insert into core.avisos_enviados (tipo, dia, chat_id) values ('tarde', '2030-08-01', 111)`,
    ).rejects.toThrow(/avisos_tipo_valido/);
  });
});
