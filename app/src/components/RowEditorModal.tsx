import { resolveRole } from '../lib/roles'
import { useState, useRef } from 'react'
import { useEscape } from '../hooks/useEscape'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { MOBILE } from '../lib/mobile/ui'
import type { Board, PropertyValue, Row } from '../types'
import PropertyValueInput from './PropertyValueInput'
import { PRIMARY_BUTTON, primaryButtonStyle } from '../lib/theme'
import { tt } from '../lib/i18n'
import { useToast } from '../hooks/useToast'
import ModalClose from './ModalClose'

export default function RowEditorModal({
  board,
  row,
  onClose,
  onSave,
  onDelete,
  onAddOption,
  titleOnly = false,
}: {
  board: Board
  row: Row | null
  onClose: () => void
  onSave: (values: Record<string, PropertyValue>) => void
  onDelete?: () => void
  onAddOption: (propertyId: string, label: string) => string
  // Telefonda yeni kayıt: sadece ad sorulur, gerisi kaydedince TMDB'den gelir (bkz. BoardView)
  titleOnly?: boolean
}) {
  const [values, setValues] = useState<Record<string, PropertyValue>>(row?.values ?? {})
  const [saving, setSaving] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const { confirm, notify } = useToast()
  // v1.28 (P2): açılıştaki değerler — değişiklik varken dışarı tıklama/Esc formu sessizce kapatmasın
  const initial = useRef(JSON.stringify(row?.values ?? {}))
  const asking = useRef(false)
  useDialogFocus(dialogRef)
  useEscape(true, () => void requestClose())

  async function requestClose() {
    if (asking.current) return
    if (JSON.stringify(values) !== initial.current) {
      asking.current = true
      const ok = await confirm({ message: tt('Kaydedilmemiş değişiklikler var, çıkılsın mı?'), confirmLabel: tt('Çık'), cancelLabel: tt('Düzenlemeye dön'), tone: 'danger' })
      asking.current = false
      if (!ok) return
    }
    onClose()
  }

  function update(propertyId: string, v: PropertyValue) {
    setValues((prev) => ({ ...prev, [propertyId]: v }))
  }

  async function handleSave() {
    setSaving(true)
    // P2: kaydetme hata verirse düğme "Kaydediliyor..."da takılı kalmasın
    try {
      await onSave(values)
      initial.current = JSON.stringify(values)
    } catch (err) {
      notify(err instanceof Error ? err.message : tt('Kaydedilemedi.'), 'danger')
    } finally {
      setSaving(false)
    }
  }

  const titleProp = board.properties.find((p) => p.id === board.titlePropertyId)
  const otherProps = board.properties.filter((p) => p.id !== board.titlePropertyId)
  const labelClass = 'block text-xs text-neutral-400 mb-1'

  return (
    <div
      ref={dialogRef} role="dialog" aria-modal="true" aria-label={row ? tt('Kaydı Düzenle') : tt('Yeni Kayıt')}
      className={MOBILE ? 'fixed inset-0 z-[70] bg-neutral-950 overflow-y-auto' : 'fixed inset-0 z-50 bg-black/60 flex items-start justify-center overflow-y-auto py-10 px-4'}
      onClick={() => void requestClose()}
      style={MOBILE ? { paddingTop: 'env(safe-area-inset-top)' } : undefined}
    >
      {/* Telefonda tam ekran form (arşivde tablo hücreleri olmadığı için veri buradan girilir) */}
      <div
        className={MOBILE ? 'min-h-full p-4 pb-10' : 'bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-lg p-6'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-neutral-50">{row ? tt('Kaydı Düzenle') : tt('Yeni Kayıt')}</h2>
          <ModalClose onClick={() => void requestClose()} />
        </div>

        <div className={MOBILE ? 'space-y-4' : 'space-y-4 max-h-[65vh] overflow-y-auto pr-1'}>
          {titleProp && (
            <div>
              <label className={labelClass}>{titleProp.name}</label>
              {/* A8: imleç başlık alanında başlasın (eskiden en alttaki seçim alanına düşüyordu) */}
              <PropertyValueInput property={titleProp} value={values[titleProp.id]} onChange={(v) => update(titleProp.id, v)} autoFocus />
            </div>
          )}
          {titleOnly && <p className="text-xs text-neutral-500">{tt('Adını yazıp kaydet — afiş, tür, oyuncular gibi bilgiler TMDB\'den kendiliğinden gelir.')}</p>}
          {(titleOnly ? [] : otherProps).map((p) => (
            <div key={p.id}>
              <label className={labelClass}>{p.name}</label>
              <PropertyValueInput
                property={p}
                value={values[p.id]}
                onChange={(v) => update(p.id, v)}
                noFuture={p.id === resolveRole(board, 'izlemeTarihi')?.id}
                onAddOption={
                  p.type === 'select' || p.type === 'multiselect' ? (label) => onAddOption(p.id, label) : undefined
                }
              />
            </div>
          ))}
          {board.properties.length <= 1 && (
            <p className="text-xs text-neutral-600">
              {tt('Henüz başka sütun yok — kaydettikten sonra tablo görünümünden "+" ile istediğin sütunları ekleyebilirsin.')}
            </p>
          )}
        </div>

        <div className={`flex items-center gap-3 pt-4 mt-2 border-t border-neutral-800 ${MOBILE ? 'sticky bottom-0 bg-neutral-950 pb-4' : ''}`}>
          <button
            onClick={handleSave}
            disabled={saving}
            style={primaryButtonStyle}
            className={`rounded-lg px-4 py-2 text-sm ${PRIMARY_BUTTON}`}
          >
            {saving ? tt('Kaydediliyor...') : tt('Kaydet')}
          </button>
          {onDelete && (
            <button onClick={onDelete} className="text-rose-400 hover:text-rose-300 text-sm ml-auto">
              {tt('Kaydı Sil')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
