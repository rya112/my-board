import { type Subprojeto, subprojetoAtivo } from '@my-board/core';
import { finance } from '@my-board/finance';
import { trip } from '@my-board/trip';

const subprojetos: readonly Subprojeto[] = [finance, trip];

const ativos = subprojetos.filter((s) => subprojetoAtivo(s, process.env)).map((s) => s.nome);
console.log(`My Board: subprojetos ativos: ${ativos.length > 0 ? ativos.join(', ') : 'nenhum'}`);
