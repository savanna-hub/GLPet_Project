import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@gulu/ui/theme/tokens.css'
import '@gulu/ui/styles/pet.css'
import '@gulu/ui/styles/design-demo.css'
import './web-demo.css'
import { App } from './App'

const container = document.getElementById('root')
if (!container) throw new Error('root element missing')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
