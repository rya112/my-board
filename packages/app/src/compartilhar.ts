/**
 * "Compartilhar" de outro app para o My Board (texto de uma mensagem, um link do navegador…).
 * O lado nativo é o CompartilharPlugin.java; no navegador, não há nada para ouvir.
 */
import { Capacitor, type PluginListenerHandle, registerPlugin } from '@capacitor/core';

interface CompartilharPlugin {
  /** O texto que abriu o app (se foi por um compartilhamento), uma vez só. */
  pegar(): Promise<{ texto?: string | null }>;
  /** Textos compartilhados com o app já aberto. */
  addListener(evento: 'texto', ouvinte: (dados: { texto?: string | null }) => void): Promise<PluginListenerHandle>;
}

const Compartilhar = registerPlugin<CompartilharPlugin>('Compartilhar');

/** Chama `receber` a cada texto compartilhado. Devolve a função que para de ouvir. */
export async function ouvirCompartilhamentos(receber: (texto: string) => void): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) return () => {};
  const ouvinte = await Compartilhar.addListener('texto', ({ texto }) => {
    if (texto?.trim()) receber(texto);
  });
  const { texto } = await Compartilhar.pegar();
  if (texto?.trim()) receber(texto);
  return () => void ouvinte.remove();
}
