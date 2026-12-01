import React from 'react';
import ReactDOM from 'react-dom/client';
import { configureClassMerge } from '@rexezuge/web';
import { twMerge } from 'tailwind-merge';
import App from './App';
import './globals.css';

// Register Tailwind's merger once; the kit's `cn` (Button, Card, Input ...) then resolves class conflicts with it.
configureClassMerge(twMerge);

ReactDOM.createRoot(document.querySelector('#root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
