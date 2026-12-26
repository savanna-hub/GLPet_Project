import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@gulu/ui/theme/tokens.css'
import './pet-entry.css'
import { SpikeApp } from './spike/spike-app'
import { S2SpikeApp } from './spike/s2/s2-spike-app'

const container = document.getElementById('root')
if (!container) throw new Error('root element missing')

// 预研页路由：默认 S1；主进程以 ?mode=s2 进入 S2 录音与声学预研页
const params = new URLSearchParams(window.location.search)
const mode = params.get('mode')

createRoot(container).render(
  <StrictMode>
    {mode === 's2' ? (
      <S2SpikeApp
        syntheticProfile={params.get('synthetic')}
        initialForcedError={params.get('forceError')}
      />
    ) : (
      <SpikeApp />
    )}
  </StrictMode>,
)
