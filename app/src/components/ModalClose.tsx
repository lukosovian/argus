import Icon from './Icon'
import { tt } from '../lib/i18n'

// v1.28 (H4): bütün pencerelerin ortak kapat düğmesi — eskiden bir yerde yuvarlak kutu, bir yerde düz "×" vardı.
// overImage: büyük görselin üstünde (yarı saydam siyah); değilse panel renginde.
export default function ModalClose({ onClick, overImage = false, className = '' }: { onClick: () => void; overImage?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={tt('Kapat')}
      title={tt('Kapat (Esc)')}
      className={`h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-full transition ${
        overImage ? 'bg-black/60 hover:bg-black/85 text-white backdrop-blur-sm' : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-neutral-50'
      } ${className}`}
    >
      <Icon name="close" className="h-4 w-4" />
    </button>
  )
}
