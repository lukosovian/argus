import Icon from './Icon'

// Arşiv tablosunun araç çubuğu ikonları — hem BoardView'daki gerçek düğmeler hem de
// TableGuideModal'daki rehber çizimi AYNI ikonları kullansın diye tek yerde duruyor.
// `className` boyutu belirler; varsayılanlar araç çubuğundaki eski boyutlarla aynı.
// v1.28: kullanıcı dolgulu ikonları seviyor — çizgi ikonlar ortak dolgulu ikonlara geçti. Ortak ikon setinde
// süzgeç ve sıralama karşılığı olmadığı için o ikisi burada dolgulu olarak çiziliyor.

export function SearchIcon({ className = 'h-5 w-5' }: { className?: string } = {}) {
  return <Icon name="search" className={className} />
}

export function FilterIcon({ className = 'h-5 w-5' }: { className?: string } = {}) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" className={`inline-block shrink-0 ${className}`} aria-hidden>
      <path d="M4 4.5h16a.5.5 0 0 1 .4.8L14 13v6.2a.5.5 0 0 1-.3.45l-3 1.4a.5.5 0 0 1-.7-.45V13L3.6 5.3a.5.5 0 0 1 .4-.8Z" />
    </svg>
  )
}

export function GearIcon({ className = 'h-5 w-5' }: { className?: string } = {}) {
  return <Icon name="gear" className={className} />
}

export function ColumnsIcon({ className = 'h-5 w-5' }: { className?: string } = {}) {
  return <Icon name="table" className={className} />
}

export function SortIcon({ className = 'h-5 w-5' }: { className?: string } = {}) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" className={`inline-block shrink-0 ${className}`} aria-hidden>
      <path d="M7 3.5 11.5 9H8.6v11.5H5.4V9H2.5Z" />
      <path d="M17 20.5 21.5 15h-2.9V3.5h-3.2V15h-2.9Z" />
    </svg>
  )
}

export function InfoIcon({ className = 'h-4 w-4' }: { className?: string } = {}) {
  return <Icon name="help" className={className} />
}

export function HealthIcon({ className = 'h-4 w-4' }: { className?: string } = {}) {
  return <Icon name="heart" className={className} />
}

// Saat — arşiv geçmişi
export function HistoryIcon({ className = 'h-4 w-4' }: { className?: string } = {}) {
  return <Icon name="clock" className={className} />
}

export function BulkRefreshIcon({ spinning, className = 'h-4 w-4' }: { spinning?: boolean; className?: string }) {
  return <Icon name="refresh" className={`${className} ${spinning ? 'animate-spin' : ''}`} />
}

export function CompassIcon({ className = 'h-5 w-5' }: { className?: string } = {}) {
  return <Icon name="target" className={className} />
}
