/**
 * "Compartilhar" de outro app para o My Board (texto de uma mensagem, um link do navegador…),
 * e do My Board para outro app (o arquivo de backup). O lado nativo é o
 * CompartilharPlugin.java; no navegador, não há nada para ouvir e o arquivo vira download.
 */
import { Capacitor, type PluginListenerHandle, registerPlugin } from '@capacitor/core';

interface CompartilharPlugin {
  /** O texto que abriu o app (se foi por um compartilhamento), uma vez só. */
  pegar(): Promise<{ texto?: string | null }>;
  /** Textos compartilhados com o app já aberto. */
  addListener(evento: 'texto', ouvinte: (dados: { texto?: string | null }) => void): Promise<PluginListenerHandle>;
  /** Abre a tela de compartilhar do Android com um arquivo de texto. */
  enviarArquivo(opcoes: { nome: string; texto: string; titulo?: string }): Promise<void>;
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

/**
 * Entrega um arquivo para a pessoa guardar onde quiser: no celular, pela tela de compartilhar
 * (Drive, e-mail, Arquivos…); no navegador, como download. `nome` só com letras, números,
 * ponto, hífen e sublinhado.
 */
export async function enviarArquivo(nome: string, texto: string, titulo?: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Compartilhar.enviarArquivo({ nome, texto, ...(titulo ? { titulo } : {}) });
    return;
  }
  const url = URL.createObjectURL(new Blob([texto], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
