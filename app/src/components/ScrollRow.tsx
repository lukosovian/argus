import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MOBILE } from '../lib/mobile/ui'
import { tt } from '../lib/i18n'

// Yatay kaydırmalı kart şeridi + iki yanda ok düğmeleri (v1.28). Kullanıcı detay penceresindeki
// "Benzer İçerikler"de "sağa sola kaydırmak için ok butonları koysana" dedi. Oklar sadece o yöne gerçekten
// kaydırılabiliyorsa ve fare şeridin üstündeyken görünür; telefonda parmakla kaydırıldığı için hiç yok.
// Bir basışta görünen genişliğin ~%85'i kadar kayar (bir sonraki "sayfa", bir kart tekrar görünür kalır).
export default function ScrollRow({ children, className = 'gap-3', arrowTop = '38%' }: { children: ReactNode; className?: string; arrowTop?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [left, setLeft] = useState(false)
  const [right, setRight] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || MOBILE) return
    const update = () => {
      setLeft(el.scrollLeft > 4)
      setRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    // Kartlar sonradan (görseller yüklenince) genişleyebilir
    const mo = new MutationObserver(update)
    mo.observe(el, { childList: true })
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
      mo.disconnect()
    }
  }, [])

  function go(dir: 1 | -1) {
    const el = ref.current
    if (el) el.scrollBy({ left: dir * Math.max(200, el.clientWidth * 0.85), behavior: 'smooth' })
  }

  const btn = (dir: 1 | -1) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        go(dir)
      }}
      aria-label={dir < 0 ? tt('Sola kaydır') : tt('Sağa kaydır')}
      title={dir < 0 ? tt('Sola kaydır') : tt('Sağa kaydır')}
      style={{ top: arrowTop }}
      className={`absolute ${dir < 0 ? '-left-3' : '-right-3'} -translate-y-1/2 z-10 h-10 w-10 flex items-center justify-center rounded-full bg-neutral-950/85 hover:bg-neutral-800 text-neutral-100 ring-1 ring-white/15 shadow-lg shadow-black/50 opacity-0 group-hover/scrollrow:opacity-100 focus-visible:opacity-100 transition`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
        <path d={dir < 0 ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'} />
      </svg>
    </button>
  )

  return (
    <div className="relative group/scrollrow">
      {left && btn(-1)}
      <div ref={ref} className={`no-scrollbar flex overflow-x-auto pb-2 -mx-1 px-1 scroll-smooth ${className}`}>
        {children}
      </div>
      {right && btn(1)}
    </div>
  )
}
