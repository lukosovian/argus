import { useEffect, useMemo, useState } from 'react'
import { searchFold } from '../lib/search'
import type { PropertyDef, PropertyValue } from '../types'
import { ratingAverage, RATING_OVERALL } from '../types'
import OptionBadge from './OptionBadge'
import DateChipEditor from './DateChipEditor'
import DateField from './DateField'
import { api } from '../lib/api'
import { useToast } from '../hooks/useToast'
import Checkbox from './Checkbox'
import Icon from './Icon'
import { tt, ttx } from '../lib/i18n'

const inputClass =
  'w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-neutral-100 outline-none focus:border-neutral-500 text-sm'

export default function PropertyValueInput({
  property,
  value,
  onChange,
  onAddOption,
  onAddCriterion,
  autoFocus,
  noFuture,
}: {
  property: PropertyDef
  value: PropertyValue
  onChange: (v: PropertyValue) => void
  onAddOption?: (label: string) => string
  onAddCriterion?: (name: string) => string
  // Açılır hücre düzenleyicide (CellEditor) tarih yazma kutusuna hemen odaklanılsın.
  // v1.28 (A8): seçim alanlarının arama kutusu da artık sadece bu verilince odaklanıyor — RowEditorModal
  // bütün alanları birlikte açınca imleç en alttaki seçim alanına düşüyordu; orada başlık alanına veriliyor.
  autoFocus?: boolean
  /** v1.28: sadece İzleme Tarihi rolündeki sütunda gelecek günler seçilemesin (öbür tarih sütunları serbest) */
  noFuture?: boolean
}) {
  const [newOption, setNewOption] = useState('')
  const [newCriterion, setNewCriterion] = useState('')
  // Oyuncular gibi binlerce seçeneği olan bir sütunda seçili rozetleri göstermek için bile
  // her render'da `.find()` ile doğrusal arama yapmak yavaştı — id->seçenek Map'i kullanılır.
  const optionMap = useMemo(() => new Map((property.options ?? []).map((o) => [o.id, o])), [property.options])

  if (property.type === 'text') {
    return <input autoFocus={autoFocus} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} className={inputClass} />
  }

  if (property.type === 'longtext') {
    return (
      <textarea
        value={(value as string) ?? ''}
        onChange={(e) => onChange(e.target.value)}
        rows={4}
        placeholder={tt('Bir iki cümlelik kısa bir özet...')}
        className={`${inputClass} resize-none`}
      />
    )
  }

  if (property.type === 'url') {
    return (
      <input
        value={(value as string) ?? ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder={tt('https://...')}
        className={inputClass}
      />
    )
  }

  if (property.type === 'number') {
    return (
      <input
        type="number"
        value={value === null || value === undefined ? '' : (value as number)}
        onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        className={inputClass}
      />
    )
  }

  if (property.type === 'date') {
    // Tarayıcının takvim kutusu yerine elle yazılabilen kutu (GG.AA.YYYY + küçük takvim)
    return (
      <DateField
        value={typeof value === 'string' ? value : ''}
        onChange={onChange}
        autoFocus={autoFocus}
        className="w-full"
        inputClassName="py-2"
      />
    )
  }

  if (property.type === 'multidate') {
    const dates = Array.isArray(value) ? (value as string[]) : []
    return <DateChipEditor dates={dates} onChange={onChange} allowRange allowApprox autoFocus={autoFocus} allowFuture={!noFuture} />
  }

  if (property.type === 'checkbox') {
    return (
      // v1.28 (P7): tarayıcının düz onay kutusu yerine uygulamanın kendi kutucuğu
      <div className="flex items-center gap-2 text-sm text-neutral-300 cursor-pointer select-none" onClick={() => onChange(!value)}>
        <Checkbox checked={Boolean(value)} onChange={() => onChange(!value)} label={tt('Evet')} />
        {tt('Evet')}
      </div>
    )
  }

  if (property.type === 'image') {
    return <ImageValueInput value={(value as string) ?? ''} onChange={onChange} />
  }

  if (property.type === 'rating') {
    const criteria = property.criteria ?? []
    const scores = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, number>) : {}
    const avg = ratingAverage(value, property)
    // H5: kriter yoksa tek bir "Genel puan" kaydırıcısı (RATING_OVERALL) — PickResult'taki gibi. Eskiden kriter
    // eklenmeden hiç puan verilemiyordu; CSV/Keşfet'ten gelen tek puan da görünmüyordu.
    const rows = criteria.length ? criteria.map((c) => ({ id: c.id, name: c.name })) : [{ id: RATING_OVERALL, name: tt('Genel puan') }]
    const overall = typeof scores[RATING_OVERALL] === 'number' ? scores[RATING_OVERALL] : null
    const anyCriterionScored = criteria.some((c) => typeof scores[c.id] === 'number')

    function setScore(criterionId: string, score: number) {
      onChange({ ...scores, [criterionId]: score })
    }

    // Kullanıcı "tabloda verilmiş puanı kaldırma yok" dedi — kaydırıcı en az 0'a iniyor, "hiç
    // puan verilmemiş" haline dönmenin yolu yoktu. Tek kriteri ya da puanın tamamını silebiliyor.
    function clearScore(criterionId: string) {
      const next = { ...scores }
      delete next[criterionId]
      onChange(next)
    }

    function addCriterion() {
      const name = newCriterion.trim()
      if (!name || !onAddCriterion) return
      onAddCriterion(name)
      setNewCriterion('')
    }

    return (
      <div className="space-y-3">
        {rows.map((c) => (
          <div key={c.id}>
            <div className="flex items-center justify-between mb-1 gap-2">
              <span className="text-xs text-neutral-300 truncate" title={c.name}>
                {c.name}
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs font-semibold text-neutral-50">{scores[c.id] ?? '—'}</span>
                {scores[c.id] !== undefined && (
                  <button
                    type="button"
                    onClick={() => clearScore(c.id)}
                    title={tt('Bu puanı kaldır')}
                    aria-label={tt('Bu puanı kaldır')}
                    className="text-neutral-500 hover:text-rose-400 p-0.5 transition"
                  >
                    <Icon name="close" className="h-3 w-3" />
                  </button>
                )}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={scores[c.id] ?? 0}
              onChange={(e) => setScore(c.id, Number(e.target.value))}
              // v1.28 (P7): beyaz yerine uygulamanın camgöbeği vurgu rengi
              className="w-full accent-[#00c0fa]"
            />
          </div>
        ))}
        {/* Kriterler varken eski tek genel puan (içe aktarım/Keşfet) sessizce yok sayılmasın: göster, temizlenebilsin */}
        {criteria.length > 0 && overall !== null && (
          <div className="flex items-center justify-between gap-2 rounded-md bg-neutral-800/60 px-2 py-1.5">
            <p className="text-[11px] text-neutral-400 min-w-0">
              {anyCriterionScored
                ? tt('Eski genel puan: {0} — kriter puanları varken hesaba katılmaz.', overall)
                : tt('Genel puan: {0} — kriterlere puan verince yerine onlar geçer.', overall)}
            </p>
            <button
              type="button"
              onClick={() => clearScore(RATING_OVERALL)}
              className="text-[11px] text-neutral-500 hover:text-rose-400 transition shrink-0"
            >
              {tt('Temizle')}
            </button>
          </div>
        )}
        {criteria.length === 0 && onAddCriterion && (
          <p className="text-[11px] text-neutral-500">{tt('İstersen aşağıdan kriter ekleyip ayrı ayrı puanlayabilirsin (ör. Senaryo, Oyunculuk).')}</p>
        )}
        {onAddCriterion && (
          <div className="flex gap-1.5 pt-2 border-t border-neutral-800">
            <input
              value={newCriterion}
              onChange={(e) => setNewCriterion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                addCriterion()
              }}
              placeholder={tt('Yeni kriter...')}
              className={`${inputClass} text-xs py-1.5`}
            />
            <button
              type="button"
              onClick={addCriterion}
              className="text-xs bg-neutral-800 border border-neutral-700 rounded-lg px-3 text-neutral-300 hover:text-neutral-50 transition shrink-0"
            >
              {tt('Ekle')}
            </button>
          </div>
        )}
        {avg !== null && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-800">
            <p className="text-xs text-neutral-400">
              {tt('Ortalama:')}{' '}<span className="font-semibold text-neutral-50">{avg.toFixed(1)}</span> / 10
            </p>
            <button
              type="button"
              onClick={() => onChange({})}
              className="text-xs text-neutral-500 hover:text-rose-400 transition"
            >
              {tt('Puanı kaldır')}
            </button>
          </div>
        )}
      </div>
    )
  }

  if (property.type === 'select' || property.type === 'multiselect') {
    const isMulti = property.type === 'multiselect'
    const selectedSingle = isMulti ? '' : ((value as string) ?? '')
    const selectedMulti = isMulti && Array.isArray(value) ? (value as string[]) : []
    const selectedIds = isMulti ? selectedMulti : selectedSingle ? [selectedSingle] : []
    const options = property.options ?? []
    const query = newOption.trim().toLocaleLowerCase('tr').replace(/ı/g, 'i')
    // Oyuncular gibi binlerce seçeneği olan bir sütunda arama kutusu boşken hepsini birden
    // rozet olarak basmak (binlerce DOM elemanı) tarayıcıyı kilitliyordu — bir eşiğin
    // üstünde, kullanıcı bir şey yazana kadar liste boş kalır (BoardView'ın filtre
    // seçicisindeki aynı yaklaşım).
    const matches = query
      ? options.filter((o) => searchFold(o.label).includes(searchFold(query)))
      : options.length > 100
        ? []
        : options
    const exactMatch = options.some((o) => o.label.toLocaleLowerCase('tr').replace(/ı/g, 'i') === query)

    function pick(id: string) {
      if (isMulti) {
        onChange(selectedMulti.includes(id) ? selectedMulti.filter((s) => s !== id) : [...selectedMulti, id])
      } else {
        onChange(selectedSingle === id ? '' : id)
      }
      setNewOption('')
    }

    function handleCreate() {
      const label = newOption.trim()
      if (!label || !onAddOption) return
      const id = onAddOption(label)
      pick(id)
    }

    return (
      <div className="space-y-2">
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedIds.map((id) => {
              const o = optionMap.get(id)
              if (!o) return null
              return (
                <OptionBadge key={id} label={o.label} colorIndex={o.colorIndex} image={o.image} selected onClick={() => pick(id)} />
              )
            })}
          </div>
        )}
        <input
          autoFocus={autoFocus}
          value={newOption}
          onChange={(e) => setNewOption(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (matches[0] && query) pick(matches[0].id)
            else handleCreate()
          }}
          placeholder={tt('Ara ya da yeni seçenek yaz...')}
          className={`${inputClass} text-sm`}
        />
        {(matches.length > 0 || (query && !exactMatch && onAddOption)) && (
          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
            {matches.map((o) => (
              <OptionBadge
                key={o.id}
                label={o.label}
                colorIndex={o.colorIndex}
                image={o.image}
                selected={selectedIds.includes(o.id)}
                onClick={() => pick(o.id)}
              />
            ))}
            {query && !exactMatch && onAddOption && (
              <button
                type="button"
                onClick={handleCreate}
                className="text-xs bg-neutral-800 border border-dashed border-neutral-600 rounded-full px-2.5 py-1 text-neutral-300 hover:text-neutral-50 transition"
              >
                {ttx('+ "{0}" ekle', newOption.trim())}
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  return null
}

// medya/ klasörüne gerçek dosya olarak yükler (ya da klasördeki mevcut bir dosyadan seçtirir)
// ve değere sadece "/medya/dosyaadi.jpg" gibi bir yol yazar.
function ImageValueInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { notify } = useToast()
  const [busy, setBusy] = useState(false)
  const [files, setFiles] = useState<string[]>([])
  const [showPicker, setShowPicker] = useState(false)
  // v1.28 (P8): liste gelene kadar "klasör boş" yerine "Yükleniyor…"
  const [loadingFiles, setLoadingFiles] = useState(false)

  useEffect(() => {
    if (!showPicker) return
    setLoadingFiles(true)
    api
      .getMedyaFiles()
      .then(setFiles)
      .catch(() => setFiles([]))
      .finally(() => setLoadingFiles(false))
  }, [showPicker])

  async function handleUpload(file: File) {
    setBusy(true)
    try {
      const { filename } = await api.uploadMedya(file)
      onChange(`/medya/${filename}`)
    } catch (err) {
      notify(err instanceof Error ? err.message : tt('Dosya yüklenemedi'), 'danger')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      {value && (
        <img src={value} alt="" className="h-24 w-16 object-cover rounded-md border border-neutral-700" />
      )}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={tt('Görsel/video URL\'si ya da medya/ içindeki dosya adı...')}
        className={inputClass}
      />
      <div className="flex items-center gap-3">
        <label className="inline-block text-xs text-neutral-400 hover:text-neutral-200 cursor-pointer">
          {busy ? tt('Yükleniyor...') : tt('bilgisayardan seç (medya/ klasörüne kaydedilir)')}
          <input
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) handleUpload(file)
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => setShowPicker((v) => !v)}
          className="text-xs text-neutral-400 hover:text-neutral-200"
        >
          {tt('medya/ klasöründen seç')}
        </button>
      </div>
      {showPicker && (
        <div className="max-h-40 overflow-y-auto border border-neutral-700 rounded-lg divide-y divide-neutral-800">
          {loadingFiles && files.length === 0 && <p className="text-xs text-neutral-500 px-2 py-2">{tt('Yükleniyor…')}</p>}
          {!loadingFiles && files.length === 0 && <p className="text-xs text-neutral-500 px-2 py-2">{tt('medya/ klasörü boş.')}</p>}
          {files.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                onChange(`/medya/${f}`)
                setShowPicker(false)
              }}
              className="flex w-full items-center gap-2 text-left text-xs text-neutral-300 hover:bg-neutral-800 px-2 py-1.5"
            >
              {/* P8: dosya adının yanında küçük önizleme (video dosyaları için film ikonu) */}
              {/\.(mp4|webm|mov|m4v|mkv)$/i.test(f) ? (
                <span className="h-8 w-8 shrink-0 rounded bg-neutral-800 text-neutral-500 flex items-center justify-center">
                  <Icon name="film" className="h-4 w-4" />
                </span>
              ) : (
                <img src={`/medya/${encodeURIComponent(f)}`} alt="" loading="lazy" className="h-8 w-8 shrink-0 rounded object-cover bg-neutral-800" />
              )}
              <span className="truncate min-w-0">{f}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
