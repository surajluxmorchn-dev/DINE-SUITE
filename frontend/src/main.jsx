import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

// Global styles first (page CSS files load after and can override them)
import './styles/tokens.css';   // colors, gradient, radius
import './styles/global.css';   // reset
import './styles/forms.css';    // dashboard buttons / inputs
import './styles/features.css';
import './components/ui.css';   // glass cards, tables, badges

import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';

createRoot(document.getElementById('root')).render(
  <BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter>
);
