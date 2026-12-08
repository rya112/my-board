import { ESFORCOS } from '@my-board/core';

/** Tela provisória. A tela Hoje chega com #9. */
export function App() {
  return (
    <main>
      <h1>My Board</h1>
      <p>Esforços: {ESFORCOS.join(' · ')}</p>
    </main>
  );
}
