import { useEffect, useRef, useState } from 'react'
import { api, type TmdbCard } from '../lib/api'
import { notifyDataChanged } from '../lib/dataEvents'
import { todayIso } from '../types'
import { useToast } from '../hooks/useToast'
import { BRAND_GRADIENT, PRIMARY_BUTTON, primaryButtonStyle } from '../lib/theme'
import { CompassIcon } from './toolbarIcons'
import GenreTriPicker from './GenreTriPicker'
import { useEscape } from '../hooks/useEscape'
import { tt, ttx } from '../lib/i18n'
import Icon from './Icon'
import DateField from './DateField'
import AklimdaButton from './AklimdaButton'
import ModalClose from './ModalClose'
import { useDialogFocus } from '../hooks/useDialogFocus'
import type { ToastAction } from '../hooks/useToast'

// v1.28 (P3): "İstemiyorum / Bir daha gösterme" artık "Geri al"ınabiliyor. Gizleme sunucuya hemen yazılıyor
// (yeni çekilişte/aramada o yapım bir daha gelmesin); Geri al tek o yapımı gizlenenlerden çıkaran uca gidiyor.
export function dismissWithUndo(
  item: { tmdbId: number; mediaType: 'movie' | 'tv'; title: string },
  notify: (message: string, tone?: 'info' | 'success' | 'danger', options?: { action?: ToastAction }) => void,
  hooks: { onUndo?: () => void; onCommitted?: (count: number) => void } = {},
) {
  const ref = { tmdbId: item.tmdbId, mediaType: item.mediaType }
  api
    .dismissTmdb(ref)
    .then((r) => hooks.onCommitted?.(r.count))
    .catch(() => {})
  notify(tt('"{0}" bir daha önerilmeyecek.', item.title), 'info', {
    action: {
      label: tt('Geri al'),
      onClick: () => {
        api
          .undismissTmdb(ref)
          .then((r) => {
            hooks.onUndo?.()
            hooks.onCommitted?.(r.count)
          })
          .catch(() => notify(tt('Geri alınamadı; Keşfet\'teki "Gizlenenleri geri getir" ile hepsini geri getirebilirsin.'), 'danger'))
      },
    },
  })
}

// Arşiv tablosunun araç çubuğundaki pusula — "Keşfet". Kullanıcının fikri: "sayısını
// belirliycez dizi mi film mi... türünü belirliycez... bizde olmayan tablomuzda olmayan
// içerikleri getirecek sevdiklerimizi izlenecek olarak ekliycez istemediklerimizi silicez eğer
// izlemişsek izleme tarihi ve puan falan giricez". "İstemiyorum" denenler bir daha gelmiyor
// (sunucuda tmdb-dismissed.json), altta sayısı ve sıfırlama bağlantısı var.

type MediaType = 'movie' | 'tv'
type Sort = 'popular' | 'top' | 'new'

const COUNTS = [5, 10, 20, 40]
const SORTS: { value: Sort; label: string }[] = [
  { value: 'popular', label: tt('Popüler') },
  { value: 'top', label: tt('En yüksek puanlı') },
  { value: 'new', label: tt('Yeni çıkanlar') },
]

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={`text-xs rounded-lg border px-3 py-1.5 transition ${
            value === o.value
              ? 'bg-neutral-700 border-neutral-500 text-neutral-50'
              : 'bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-neutral-200'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// İzleme tarihi kutusu (A1): GG.AA.YYYY yazılır ya da takvimden seçilir; "Sadece yıl" ile gün hatırlanmıyorsa yalnız yıl
// ("2019") kaydedilir — DateChipEditor'daki gibi (bkz. lib/dateRange.ts isYearOnly). value: ISO gün ya da 4 haneli yıl.
export function WatchDateInput({
  value,
  onChange,
  allowYear = true,
  small = false,
}: {
  value: string
  onChange: (v: string) => void
  allowYear?: boolean
  small?: boolean
}) {
  const yearMode = /^\d{4}$/.test(value)
  const thisYear = new Date().getFullYear()
  const [yearText, setYearText] = useState(yearMode ? value : '')
  const txt = small ? 'text-[11px]' : 'text-xs'
  return (
    <div className="mt-1 space-y-1">
      {yearMode ? (
        <input
          autoFocus
          inputMode="numeric"
          maxLength={4}
          value={yearText}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '')
            setYearText(v)
            const n = Number(v)
            if (/^\d{4}$/.test(v) && n >= 1900 && n <= thisYear) onChange(v)
          }}
          aria-label={tt('İzlediğin yıl')}
          placeholder={tt('ör. {0}', thisYear - 5)}
          className={`w-24 rounded-md bg-neutral-950 border px-2 py-1 text-sm text-neutral-100 outline-none focus:border-[#00c0fa] ${
            yearText.length === 4 && (Number(yearText) < 1900 || Number(yearText) > thisYear) ? 'border-red-500/70' : 'border-neutral-700'
          }`}
        />
      ) : (
        <DateField value={value} max={todayIso()} allowEmpty={false} onChange={(d) => d && onChange(d)} className="w-full" ariaLabel={tt('İzleme tarihi')} />
      )}
      {allowYear && (
        <button
          type="button"
          onClick={() => {
            if (yearMode) onChange(todayIso())
            else {
              const y = value.slice(0, 4) || String(thisYear)
              setYearText(y)
              onChange(y)
            }
          }}
          title={tt('Gününü hatırlamıyorsan sadece yılını yaz')}
          className={`${txt} text-neutral-400 hover:text-[#7fdcff] transition`}
        >
          {yearMode ? tt('Günü seç') : tt('Sadece yıl')}
        </button>
      )}
    </div>
  )
}

// "İzledim" formu (isteğe bağlı tarih + isteğe bağlı puan) — Ne İzlesem'in TMDB önizlemesi de
// kullanıyor. Tarih zorunlu değil: kullanıcı "izleme tarihi hatırlamıyosam girmeyebileyim" dedi —
// "Hatırlamıyorum" ile kaldırılınca kayıt tarihsiz eklenir.
export function WatchedForm({ onSave, onCancel, busy }: { onSave: (date: string | null, rating: number | null) => void; onCancel: () => void; busy: boolean }) {
  const [date, setDate] = useState<string | null>(todayIso())
  const [rating, setRating] = useState<number | null>(null)
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-neutral-800/70 border border-neutral-700 p-2.5">
      <div>
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-neutral-500">{tt('İzleme tarihi')}</span>
          {date === null ? (
            <button onClick={() => setDate(todayIso())} className="text-[11px] text-[#00c0fa] hover:underline">
              {tt('Tarih ekle')}
            </button>
          ) : (
            <button onClick={() => setDate(null)} className="text-[11px] text-neutral-500 hover:text-neutral-300">
              {tt('Hatırlamıyorum')}
            </button>
          )}
        </div>
        {/* Sunucu (addFromTmdb) İzleme Tarihi'ne gün ya da sadece yıl yazabiliyor */}
        {date !== null && <WatchDateInput value={date} onChange={setDate} small />}
      </div>
      <div>
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-neutral-500">{tt('Puan')}</span>
          {rating === null ? (
            <button onClick={() => setRating(7)} className="text-[11px] text-[#00c0fa] hover:underline">
              {tt('Puan ver')}
            </button>
          ) : (
            <button onClick={() => setRating(null)} className="text-[11px] text-neutral-500 hover:text-neutral-300">
              {tt('Puansız')}
            </button>
          )}
        </div>
        {rating !== null && (
          <div className="flex items-center gap-2 mt-1">
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="flex-1 accent-[#00c0fa]"
            />
            <span className="text-xs text-neutral-200 w-7 text-right">{rating}</span>
          </div>
        )}
      </div>
      <div className="flex gap-1.5">
        <button
          onClick={() => onSave(date, rating)}
          disabled={busy}
          style={primaryButtonStyle}
          className={`flex-1 text-[11px] rounded-md py-1 ${PRIMARY_BUTTON}`}
        >
          {busy ? tt('Ekleniyor...') : tt('Kaydet')}
        </button>
        <button onClick={onCancel} disabled={busy} className="text-[11px] rounded-lg border border-neutral-700 text-neutral-400 px-2 py-1">
          {tt('Vazgeç')}
        </button>
      </div>
    </div>
  )
}

export default function DiscoverModal({ boardId, exclude, onClose }: { boardId: string; exclude: string[]; onClose: () => void }) {
  useEscape(true, onClose)
  // v1.28 (H4): klavye odağı pencerede kalsın, ekran okuyucu pencere olarak tanısın
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  const { notify, confirm } = useToast()
  const [type, setType] = useState<MediaType>('movie')
  const [genres, setGenres] = useState<{ id: number; name: string }[]>([])
  const [selectedGenres, setSelectedGenres] = useState<number[]>([])
  const [excludedGenres, setExcludedGenres] = useState<number[]>([])
  const [count, setCount] = useState(10)
  const [sort, setSort] = useState<Sort>('popular')
  const [needsApiKey, setNeedsApiKey] = useState(false)
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<TmdbCard[] | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [watchedFormFor, setWatchedFormFor] = useState<number | null>(null)
  const [dismissedCount, setDismissedCount] = useState(0)

  useEffect(() => {
    let cancelled = false
    setSelectedGenres([])
    setExcludedGenres([])
    api
      .getTmdbGenres(type)
      .then((d) => {
        if (cancelled) return
        setGenres(d.genres)
        setNeedsApiKey(Boolean(d.needsApiKey))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [type])

  useEffect(() => {
    api
      .getDismissedCount()
      .then((d) => setDismissedCount(d.count))
      .catch(() => {})
  }, [])


  // Her isteğe sıra numarası: art arda basılınca/ayar değişince geç gelen ESKİ cevap yenisinin üstüne yazılmasın
  const reqSeq = useRef(0)
  async function fetchItems() {
    const seq = ++reqSeq.current
    setLoading(true)
    setWatchedFormFor(null)
    try {
      const res = await api.discoverTmdb(boardId, { type, genreIds: selectedGenres, excludeGenreIds: excludedGenres, count, sort })
      if (seq !== reqSeq.current) return
      setItems(res.items)
    } catch (e) {
      if (seq !== reqSeq.current) return
      notify(e instanceof Error ? e.message : tt('Sonuçlar alınamadı.'), 'danger')
    } finally {
      if (seq === reqSeq.current) setLoading(false)
    }
  }

  function removeItem(card: TmdbCard) {
    setItems((prev) => (prev ? prev.filter((c) => !(c.tmdbId === card.tmdbId && c.mediaType === card.mediaType)) : prev))
  }

  async function add(card: TmdbCard, status: 'izlenecek' | 'izlendi', watchedDate?: string | null, rating?: number | null) {
    setBusyId(card.tmdbId)
    try {
      const res = await api.addFromTmdb(boardId, {
        tmdbId: card.tmdbId,
        mediaType: card.mediaType,
        status,
        watchedDate: watchedDate ?? undefined,
        rating: rating ?? undefined,
        exclude,
      })
      removeItem(card)
      setWatchedFormFor(null)
      notifyDataChanged(boardId)
      notify(status === 'izlendi' ? tt('"{0}" izlediklerine eklendi.', res.title) : tt('"{0}" izlenecekler listene eklendi.', res.title))
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Eklenemedi.'), 'danger')
    } finally {
      setBusyId(null)
    }
  }

  function dismiss(card: TmdbCard) {
    // v1.28 (P3): kart hemen kalkar; "Geri al" ile eski yerine döner (bkz. dismissWithUndo)
    const at = items?.findIndex((c) => c.tmdbId === card.tmdbId && c.mediaType === card.mediaType) ?? -1
    removeItem(card)
    setDismissedCount((n) => n + 1)
    dismissWithUndo(card, notify, {
      onUndo: () => {
        setDismissedCount((n) => Math.max(0, n - 1))
        setItems((prev) => {
          if (!prev || prev.some((c) => c.tmdbId === card.tmdbId && c.mediaType === card.mediaType)) return prev
          const next = [...prev]
          next.splice(at < 0 ? 0 : Math.min(at, next.length), 0, card)
          return next
        })
      },
      onCommitted: (count) => setDismissedCount(count),
    })
  }

  async function resetDismissed() {
    // v1.28 (P3): onaysız ve hata yakalamadan çalışıyordu
    const ok = await confirm({
      message: tt('Gizlediğin {0} içerik Keşfet\'te yeniden görünsün mü?', dismissedCount),
      confirmLabel: tt('Geri getir'),
      tone: 'info',
    })
    if (!ok) return
    try {
      await api.resetDismissed()
      setDismissedCount(0)
      notify(tt('Gizlediğin içerikler Keşfet\'te yeniden görünecek.'))
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Geri getirilemedi.'), 'danger')
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-sm flex items-start justify-center px-4 py-8" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={tt('Keşfet')}
        className="w-full max-w-5xl max-h-[calc(100vh-4rem)] flex flex-col bg-neutral-900 border border-neutral-800 rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 pb-4 border-b border-neutral-800 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center text-white" style={{ background: BRAND_GRADIENT }}>
              <CompassIcon className="h-5 w-5" />
            </span>
              <div>
                <h2 className="text-xl font-semibold text-neutral-50">{tt('Keşfet')}</h2>
                <p className="text-sm text-neutral-500 mt-0.5">{tt('Arşivinde olmayan içerikler. Beğendiğini ekle, istemediğini gizle.')}</p>
              </div>
            </div>
            <ModalClose onClick={onClose} />
          </div>

          {needsApiKey ? (
            <p className="text-sm text-amber-500">{tt('Keşfet için önce Ayarlar → Veritabanı → API\'den TMDB anahtarını girmelisin.')}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-neutral-500">{tt('Ne')}</span>
                  <Segmented<MediaType>
                    value={type}
                    onChange={setType}
                    options={[
                      { value: 'movie', label: tt('Film') },
                      { value: 'tv', label: tt('Dizi') },
                    ]}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-neutral-500">{tt('Kaç tane')}</span>
                  <Segmented<number> value={count} onChange={setCount} options={COUNTS.map((c) => ({ value: c, label: String(c) }))} />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-neutral-500">{tt('Sıralama')}</span>
                  <Segmented<Sort> value={sort} onChange={setSort} options={SORTS} />
                </div>
              </div>
              <div>
                <p className="text-xs text-neutral-500 mb-1.5">
                  {tt('Tür — bir tık ✓ gelsin, iki tık ✕ gelmesin (hiçbiri seçilmezse hepsi; birden fazla ✓ seçersen hepsini birden taşıyanlar gelir)')}
                </p>
                <GenreTriPicker
                  genres={genres}
                  include={selectedGenres}
                  exclude={excludedGenres}
                  onChange={(inc, exc) => {
                    setSelectedGenres(inc)
                    setExcludedGenres(exc)
                  }}
                />
              </div>
              <div className="flex items-center gap-4">
                <button onClick={fetchItems} disabled={loading} style={primaryButtonStyle} className={`text-sm px-4 py-2 rounded-lg ${PRIMARY_BUTTON}`}>
                  {loading ? tt('Getiriliyor...') : items ? tt('Yeniden Getir') : tt('Getir')}
                </button>
                {dismissedCount > 0 && (
                  <span className="text-xs text-neutral-500">
                    {ttx('Gizlediğin {0} içerik gösterilmiyor ·', dismissedCount)}{' '}
                    <button onClick={() => void resetDismissed()} className="text-neutral-400 hover:text-neutral-50 underline">
                      {tt('Gizlenenleri geri getir')}
                    </button>
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        <div className="overflow-y-auto p-6">
          {items === null ? (
            <p className="text-sm text-neutral-500">{tt('Seçimlerini yapıp "Getir"e bas.')}</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-neutral-500">{tt('Bu seçimlere uyan, arşivinde olmayan başka içerik kalmadı. Farklı tür ya da sıralama dene.')}</p>
          ) : (
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(10rem, 1fr))' }}>
              {items.map((c) => {
                const busy = busyId === c.tmdbId
                return (
                  <div key={`${c.mediaType}-${c.tmdbId}`} className="flex flex-col">
                    <div className="relative">
                      {c.poster ? (
                        <img src={c.poster} alt={c.title} loading="lazy" className="w-full aspect-[2/3] object-cover rounded-lg bg-neutral-800" />
                      ) : (
                        <div className="w-full aspect-[2/3] rounded-lg bg-neutral-800 flex items-center justify-center text-neutral-600 text-xs text-center p-2">
                          {c.title}
                        </div>
                      )}
                      {c.rating !== null && c.rating > 0 && (
                        <span className="absolute top-1.5 left-1.5 text-[10px] font-semibold text-white bg-black/70 rounded px-1.5 py-0.5">
                          <Icon name="star" className="h-[0.95em] w-[0.95em]" /> {c.rating}
                        </span>
                      )}
                      <button
                        onClick={() => dismiss(c)}
                        disabled={busy}
                        title={tt('İstemiyorum — bir daha gösterme')}
                        aria-label={tt('İstemiyorum — bir daha gösterme')}
                        className="absolute top-1.5 right-1.5 h-7 w-7 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center transition"
                      >
                        <Icon name="close" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-sm text-neutral-200 font-medium mt-2 leading-tight line-clamp-2 min-h-[2.5em]">{c.title}</p>
                    <p className="text-xs text-neutral-500">
                      {c.year}
                      {c.originalTitle && c.originalTitle !== c.title ? ` · ${c.originalTitle}` : ''}
                    </p>
                    <p className="text-xs text-neutral-400 mt-1 mb-2 line-clamp-3" title={c.overview}>
                      {c.overview}
                    </p>
                    {watchedFormFor === c.tmdbId ? (
                      <WatchedForm busy={busy} onCancel={() => setWatchedFormFor(null)} onSave={(date, rating) => add(c, 'izlendi', date, rating)} />
                    ) : (
                      <div className="flex gap-1.5 mt-auto">
                        <button
                          onClick={() => add(c, 'izlenecek')}
                          disabled={busyId !== null}
                          className="flex-1 text-[11px] rounded-md border border-neutral-700 hover:border-[#00c0fa] text-neutral-300 hover:text-[#00c0fa] py-1.5 transition disabled:opacity-50"
                        >
                          {busy ? tt('Ekleniyor...') : tt('+ İzlenecek')}
                        </button>
                        <button
                          onClick={() => setWatchedFormFor(c.tmdbId)}
                          disabled={busyId !== null}
                          className="flex-1 inline-flex items-center justify-center gap-1 text-[11px] rounded-md border border-neutral-700 hover:border-emerald-500 text-neutral-300 hover:text-emerald-500 py-1.5 transition disabled:opacity-50"
                        >
                          <Icon name="check" className="h-3 w-3" />
                          {tt('İzledim')}
                        </button>
                      </div>
                    )}
                    {/* K5: arşive eklemeden "bir ara bakarım" — Aklımda listesine TMDB yapımı olarak */}
                    <div className="mt-1.5">
                      <AklimdaButton target={{ kind: 'tmdb', tmdb: { id: c.tmdbId, mediaType: c.mediaType, title: c.title, poster: c.poster ?? null, year: c.year ?? '' } }} title={c.title} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
