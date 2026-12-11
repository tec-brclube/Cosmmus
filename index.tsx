import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { flushApiOutbox } from './components/formulario/api';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Respostas e confirmações que não chegaram à API numa visita anterior saem agora.
flushApiOutbox();
