import type { JSX } from 'react'
import petUrl from './assets/pet.png'

export type SpikePetMood = 'idle' | 'petted' | 'dragged' | 'listening'

/**
 * S1 预研占位形象（140px 显示）。
 * 临时使用参考图风格处理后的小奶猫透明贴图（assets/pet.png）；正式 PetSprite 8 表情
 * 将在 W1 F1 实现（原创美术替换）。
 */
export function SpikePet({ mood }: { mood: SpikePetMood }): JSX.Element {
  return (
    <img
      className={`spike-pet__img spike-pet__img--${mood}`}
      src={petUrl}
      alt="咕噜（占位形象）"
      draggable={false}
    />
  )
}
