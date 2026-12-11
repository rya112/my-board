/** O valor, ou o teste falha: substitui o `!` (proibido pelo Biome) nos testes. */
export function so<T>(valor: T | undefined | null, oQue = 'valor'): T {
  if (valor === undefined || valor === null) throw new Error(`faltou ${oQue}`);
  return valor;
}
