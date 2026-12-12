import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

// Tabloların içindeki popover'lar (sütun ekle/düzenle menüsü) eskiden `absolute`
// konumlanıp tablonun sarmalayıcı `overflow-x-auto` kutusunun içinde kalıyordu —
// bu kutu dikeyde de scroll alanına dönüştüğü için popover tablonun alt sınırında
// kesiliyordu. Bunun yerine document.body'e portal ile taşıyıp `fixed` konumluyoruz.
// İç içe menüler (ör. sütun menüsünün İÇİNDEKİ bir açılır liste) de ayrı birer portal olduğu
// için, içteki listeye tıklamak dıştaki menüye göre "dışarı tıklama" sayılıp dıştakini — ve
// onunla birlikte içtekini — seçim yapılamadan kapatıyordu. Her menü, içinde açılan menülerin
// panellerini bu context üzerinden kendine kaydettiriyor; dışarı tıklama kontrolü onları da
// "içeride" sayıyor.
const ChildPanelsContext = createContext<Set<HTMLElement> | null>(null)

export default function AnchoredMenu({
  anchorRef,
  align = 'left',
  width = 224,
  onClose,
  children,
}: {
  anchorRef: RefObject<HTMLElement | null>
  align?: 'left' | 'right'
  width?: number
  onClose: () => void
  children: ReactNode
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const parentChildren = useContext(ChildPanelsContext)
  // Sabit bir Set — içine ekleme/çıkarma render'ı tetiklemesin diye state değil, ama render
  // sırasında Provider'a verilebilsin diye ref de değil (useState'in tembel başlangıcıyla tek sefer).
  const [childPanels] = useState<Set<HTMLElement>>(() => new Set())

  useLayoutEffect(() => {
    const el = panelRef.current
    if (!parentChildren || !el) return
    parentChildren.add(el)
    return () => {
      parentChildren.delete(el)
    }
  })

  useLayoutEffect(() => {
    function updatePosition() {
      const rect = anchorRef?.current?.getBoundingClientRect()
      if (!rect) return
      const left = align === 'right' ? rect.right - width : rect.left
      const clampedLeft = Math.min(Math.max(8, left), window.innerWidth - width - 8)
      // If we already know the panel's real height (from a previous measurement pass),
      // flip it above the anchor when there isn't enough room below the viewport —
      // otherwise it would render partly or fully off-screen for anchors near the bottom.
      const panelHeight = panelRef.current?.offsetHeight ?? 0
      const spaceBelow = window.innerHeight - rect.bottom
      const openUpward = panelHeight > 0 && spaceBelow < panelHeight + 8 && rect.top > panelHeight + 8
      const top = openUpward ? rect.top - panelHeight - 4 : rect.bottom + 4
      setPos({ top: Math.max(8, top), left: clampedLeft })
    }
    updatePosition()
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [anchorRef, align, width])

  // First pass positions optimistically below the anchor (before the panel has a
  // measurable height). Once it's rendered, correct upward if it turned out to overflow.
  useLayoutEffect(() => {
    if (!pos || !panelRef.current || !anchorRef?.current) return
    const rect = anchorRef.current.getBoundingClientRect()
    const panelHeight = panelRef.current.offsetHeight
    const spaceBelow = window.innerHeight - rect.bottom
    if (spaceBelow < panelHeight + 8 && rect.top > panelHeight + 8) {
      const correctedTop = Math.max(8, rect.top - panelHeight - 4)
      setPos((p) => (p && Math.abs(p.top - correctedTop) > 1 ? { ...p, top: correctedTop } : p))
    }
  }, [pos, anchorRef])

  useLayoutEffect(() => {
    function handlePointerDown(e: MouseEvent) {
      const target = e.target as Node
      if (panelRef.current?.contains(target)) return
      // v1.28 (A9): menüden açılan onay kartına (useToast, data-toast) tıklamak "dışarı tıklama" sayılmasın —
      // "Sil"e basınca menü kapanıp onay boşa gidiyordu.
      if (target instanceof Element && target.closest('[data-toast]')) return
      if (anchorRef?.current?.contains(target)) return
      for (const child of childPanels) if (child.contains(target)) return
      onClose()
    }
    // Esc de kapatsın (yeni kullanıcı denemesinde sütun menüsü gibi açılır pencereler Esc'e tepki vermiyordu).
    // İçindeki bir şey Esc'i kendisi işlediyse (preventDefault — ör. hücre düzenleyicinin "vazgeç"i) dokunma.
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        // İşaretle ki altındaki pencere (useEscape) de kapanmasın
        e.preventDefault()
        onClose()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKey)
    }
  }, [anchorRef, onClose, childPanels])

  if (!pos) return null

  return createPortal(
    // z 80: pencerelerin (z 50–70, ör. Koleksiyon'daki sembol penceresi) içinden açılan listeler onların
    // arkasında kalıyordu — kullanıcı "hangi rafta alanına basınca seçenekler arkada çıkıyor" dedi.
    // Bildirimler (z 100) yine en üstte.
    <div ref={panelRef} data-popover style={{ position: 'fixed', top: pos.top, left: pos.left, width, zIndex: 80 }}>
      <ChildPanelsContext.Provider value={childPanels}>{children}</ChildPanelsContext.Provider>
    </div>,
    document.body,
  )
}
