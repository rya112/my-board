/** Identificação do build (vite.config.ts). */
declare const __BUILD__: string;

/** A versão asm.js do sql.js (banco/navegador.ts) tem os mesmos tipos do pacote. */
declare module 'sql.js/dist/sql-asm.js' {
  import initSqlJs from 'sql.js';
  export default initSqlJs;
}
