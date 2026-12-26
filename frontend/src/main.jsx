import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import Auth from './Auth.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode><Auth>{props => <App {...props} />}</Auth></React.StrictMode>
);
