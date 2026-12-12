import Icon from './Icon'
import { tt } from '../lib/i18n'

// v1.28 (H7): veri gelmeyince her yerde aynı kutu — eskiden bazı yerler "Sorun yok" / "0 bilet" diyor ya da
// sonsuza kadar yükleniyor görünüyordu.
export default function LoadError({ onRetry, message, className = '' }: { onRetry?: () => void; message?: string; className?: string }) {
  return (
    <div role="alert" className={`flex flex-col items-center justify-center gap-3 text-center py-10 px-4 ${className}`}>
      <span className="h-11 w-11 rounded-full bg-rose-500/10 text-rose-300 flex items-center justify-center">
        <Icon name="sad" className="h-6 w-6" />
      </span>
      <p className="text-sm text-neutral-300">{message ?? tt('Yüklenemedi.')}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 text-sm rounded-full px-4 py-1.5 border border-neutral-700 text-neutral-200 hover:border-neutral-500 hover:text-neutral-50 transition">
          <Icon name="refresh" className="h-4 w-4" />
          {tt('Tekrar dene')}
        </button>
      )}
    </div>
  )
}
