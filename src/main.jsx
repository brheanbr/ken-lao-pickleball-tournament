import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { applyClubAccent } from './club';
import './App.css';

// A club with its own colour shows it everywhere the lime would be.
applyClubAccent();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
