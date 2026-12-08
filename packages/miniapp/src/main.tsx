import { render } from 'preact';
import { App } from './App.tsx';

const raiz = document.getElementById('app');
if (raiz) render(<App />, raiz);
