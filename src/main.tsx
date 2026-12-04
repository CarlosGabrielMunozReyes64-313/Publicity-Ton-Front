import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { installClientLogCapture } from './lib/clientLog'

// Captura segura de consola, errores globales y estado de red para la terminal en tiempo real
installClientLogCapture()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
