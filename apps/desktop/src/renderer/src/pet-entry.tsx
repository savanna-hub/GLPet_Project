import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@gulu/ui/theme/tokens.css'
import './pet-entry.css'
import { SpikeApp } from './spike/spike-app'

const container = document.getElementById('root')
if (!container) throw new Error('root element missing')

createRoot(container).render(
  <StrictMode>
    <SpikeApp />
  </StrictMode>,
)
