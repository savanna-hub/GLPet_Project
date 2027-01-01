import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@gulu/ui/theme/tokens.css'
import '@gulu/ui/styles/pet.css'
import '@gulu/ui/styles/design-demo.css'
import './pet-entry.css'
import { DesignDemo, PetApp, UiBridgeProvider } from '@gulu/ui'
import { SpikeApp } from './spike/spike-app'
import { S2SpikeApp } from './spike/s2/s2-spike-app'
import { createElectronUiBridge } from './bridge/electron-bridge'

const container = document.getElementById('root')
if (!container) throw new Error('root element missing')

// 渲染层路由：
// - 默认（?mode=pet）：W1 正式桌宠 PetApp（F1 + F12）
// - ?mode=ui-demo：设计系统演示页（Visual 核对）
// - ?mode=s1 / ?mode=s2：技术预研回归页（S1 点击穿透 / S2 录音与声学）
const params = new URLSearchParams(window.location.search)
const mode = params.get('mode')
const bridge = createElectronUiBridge()

if (mode === 'ui-demo') {
  document.documentElement.classList.add('demo-mode')
}

createRoot(container).render(
  <StrictMode>
    {mode === 's1' ? (
      <SpikeApp />
    ) : mode === 's2' ? (
      <S2SpikeApp
        syntheticProfile={params.get('synthetic')}
        initialForcedError={params.get('forceError')}
      />
    ) : mode === 'ui-demo' ? (
      <DesignDemo />
    ) : (
      <UiBridgeProvider value={bridge}>
        <PetApp />
      </UiBridgeProvider>
    )}
  </StrictMode>,
)
