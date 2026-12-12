import { useEffect, useRef, useState, type RefObject } from 'react'
import type { PropertyDef, PropertyValue } from '../types'
import AnchoredMenu from './AnchoredMenu'
import PropertyValueInput from './PropertyValueInput'
import { PRIMARY_BUTTON, primaryButtonStyle } from '../lib/theme'
import { tt } from '../lib/i18n'

const SINGLE_STEP_TYPES = new Set(['text', 'number', 'date', 'url'])

export default function CellEditor({
  anchorRef,
  property,
  value,
  onCommit,
  onClose,
  onAddOption,
  onAddCriterion,
}: {
  anchorRef: RefObject<HTMLElement | null>
  property: PropertyDef
  value: PropertyValue
  onCommit: (v: PropertyValue) => void
  onClose: () => void
  onAddOption?: (label: string) => string
  onAddCriterion?: (name: string) => string
}) {
  const [draft, setDraft] = useState(value)
  const draftRef = useRef(draft)
  draftRef.current = draft

  function handleClose() {
    if (draftRef.current !== value) onCommit(draftRef.current)
    onClose()
  }

  // Esc her zaman "vazgeç" (odak düzenleyicinin içinde olmasa da); yakalama aşamasında işlenip işaretleniyor ki
  // AnchoredMenu'nün Esc'i (dışarı tıklama gibi kaydedip kapatır) çalışmasın.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onCloseRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  return (
    <AnchoredMenu anchorRef={anchorRef} align="left" width={property.type === 'rating' ? 320 : 260} onClose={handleClose}>
      <div
        className="bg-neutral-900 border border-neutral-700 rounded-xl shadow-xl p-3 normal-case"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            // Vazgeç (kaydetmeden kapat) — AnchoredMenu'nün kendi Esc'i (kaydedip kapatır) çalışmasın
            e.preventDefault()
            onClose()
          }
          if (e.key === 'Enter' && SINGLE_STEP_TYPES.has(property.type)) handleClose()
        }}
      >
        <PropertyValueInput
          property={property}
          value={draft}
          onChange={setDraft}
          onAddOption={onAddOption}
          onAddCriterion={onAddCriterion}
          autoFocus
        />
        {/* Kullanıcı "puan falan verdikten sonra orayı kapatmak için boş bi yere tıklamam
            gerekiyor, bi kapatma butonu ekle" dedi — dışarı tıklamakla aynı: değişiklik kaydedilir. */}
        <div className="flex justify-end mt-3">
          <button
            type="button"
            onClick={handleClose}
            className={`text-xs rounded-lg px-3 py-1.5 ${PRIMARY_BUTTON}`}
            style={primaryButtonStyle}
          >
            {tt('Kapat')}
          </button>
        </div>
      </div>
    </AnchoredMenu>
  )
}
