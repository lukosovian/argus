import { useEffect, useState, useRef, type ReactNode } from 'react'
import { MOBILE } from '../lib/mobile/ui'
import { createPortal } from 'react-dom'
import { api, type TmdbCard, type TmdbItem } from '../lib/api'
import { notifyDataChanged } from '../lib/dataEvents'
import { formatRuntime } from '../lib/rowMeta'
import { useToast } from '../hooks/useToast'
import { WatchProviderList } from './TmdbExtras'
import { WatchedForm } from './DiscoverModal'
import ShowcaseBanner from './ShowcaseBanner'
import { parseYouTubeUrl } from '../lib/youtube'
import { locale, tt } from '../lib/i18n'
import { useEscape } from '../hooks/useEscape'
import { useDialogFocus } from '../hooks/useDialogFocus'
import Icon from './Icon'
import AklimdaButton from './AklimdaButton'
import { surfaceHex } from '../lib/theme'
import { useThemeMode } from '../hooks/useThemeMode'
import { LineSkeleton } from './Skeleton'
import { averageColor, darkTone } from '../lib/imageColor'
import SectionTitle from './SectionTitle'
import ScrollRow from './ScrollRow'
import AgeRatingChip from './AgeRatingChip'
import PersonModal from './PersonModal'
import CollectionSection from './CollectionSection'

// Arşivde olmayan bir TMDB yapımının penceresi — Ne İzlesem'in TMDB modu, detaydaki "Benzer İçerikler", oyuncu
// sayfasındaki "Arşivinde olmayanlar", seri, Aklımda, Takvim, Evrenler… hepsi bunu açıyor.
// v1.28: kullanıcı "oyuncuların oynadığı içeriklere bakarken detay penceresi gibi detaylı görelim, sadece sinopsis
// görüyoruz" dedi. Artık arşivdeki detay penceresiyle aynı düzen: büyük görsel/fragman, üstüne binen afiş ve logo,
// etiketler; solda özet, sezonlar, oyuncular (tıklayınca oyuncu sayfası), seri ve benzer içerikler; sağda TMDB puanı,
// bilgiler (yönetmen/yaratıcı tıklanabilir) ve nerede izlenir. Benzer içeriklerden birine tıklayınca aynı pencerede
// o açılır, "Geri" ile (ya da Esc) bir öncekine dönülür.
export default function TmdbPreviewModal({
  boardId,
  card,
  onClose,
  onPickAgain,
  onAdded,
  onOpenRow,
}: {
  boardId: string
  card: TmdbCard
  onClose: () => void
  // Ne İzlesem: "Başka bir şey seç"
  onPickAgain?: () => void
  // Açılan ilk yapım arşive eklenince (çağıran yer kendi listesinde "Eklendi" göstersin)
  onAdded?: () => void
  // Arşivindeki bir yapıma tıklanınca önizleme yerine kendi kaydının detayı (verilmişse)
  onOpenRow?: (rowId: string) => void
}) {
  // Benzer içeriklerde gezinme geçmişi: sonuncusu gösteriliyor
  const [stack, setStack] = useState<TmdbCard[]>([card])
  const cur = stack[stack.length - 1]
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  const [person, setPerson] = useState<{ name: string; role: 'acting' | 'directing'; character?: string } | null>(null)
  useEscape(true, () => {
    if (stack.length > 1) back()
    else onClose()
  })

  function push(c: TmdbCard) {
    setStack((s) => [...s, c])
    dialogRef.current?.scrollTo({ top: 0 })
  }
  function back() {
    setStack((s) => (s.length > 1 ? s.slice(0, -1) : s))
    dialogRef.current?.scrollTo({ top: 0 })
  }

  // document.body'ye çiziliyor ve her şeyin üstünde (z-70): detay penceresinin içinden (Benzer İçerikler)
  // açılınca oranın bulanıklık efekti pencereyi kaydırılan içeriğe hapsedip en üstte açtırıyordu.
  return createPortal(
    // Telefonda tam ekran (görsel durum çubuğunun arkasına uzanır)
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={cur.title}
      className={`fixed inset-0 z-[70] bg-black/85 overflow-y-auto ${MOBILE ? '' : 'py-6 px-3 sm:px-8 md:px-14'}`}
      onClick={onClose}
      style={MOBILE ? { paddingTop: 0 } : undefined}
    >
      <PreviewBody
        key={`${cur.mediaType}:${cur.tmdbId}`}
        boardId={boardId}
        card={cur}
        depth={stack.length - 1}
        onClose={onClose}
        onBack={stack.length > 1 ? back : undefined}
        backTitle={stack.length > 1 ? stack[stack.length - 2].title : undefined}
        onPickAgain={stack.length === 1 ? onPickAgain : undefined}
        onAdded={stack.length === 1 ? onAdded : undefined}
        onOpenRow={onOpenRow}
        onOpenCard={push}
        onPerson={setPerson}
      />
      {person && (
        <div onClick={(e) => e.stopPropagation()}>
          <PersonModal
            boardId={boardId}
            name={person.name}
            role={person.role}
            character={person.character}
            onClose={() => setPerson(null)}
            onOpenRow={onOpenRow}
          />
        </div>
      )}
    </div>,
    document.body,
  )
}

// TMDB'nin İngilizce durum adları
function statusLabel(s: string | undefined): { text: string; tone: 'done' | 'soon' | 'live' } | null {
  switch (s) {
    case 'Returning Series':
      return { text: tt('Devam ediyor'), tone: 'live' }
    case 'Ended':
      return { text: tt('Bitti'), tone: 'done' }
    case 'Canceled':
      return { text: tt('İptal edildi'), tone: 'done' }
    case 'In Production':
      return { text: tt('Yapım aşamasında'), tone: 'soon' }
    case 'Planned':
      return { text: tt('Planlandı'), tone: 'soon' }
    case 'Post Production':
      return { text: tt('Yakında'), tone: 'soon' }
      return null
    default:
      return null
  }
}

function longDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(+m[1], +m[2] - 1, +m[3]))
}

function regionLabel(code: string) {
  try {
    return new Intl.DisplayNames([locale()], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}
function languageLabel(code: string) {
  try {
    const n = new Intl.DisplayNames([locale()], { type: 'language' }).of(code) ?? code
    return n.charAt(0).toLocaleUpperCase(locale()) + n.slice(1)
  } catch {
    return code
  }
}

const CAST_PREVIEW = 12

function PreviewBody({
  boardId,
  card,
  depth,
  onClose,
  onBack,
  backTitle,
  onPickAgain,
  onAdded,
  onOpenRow,
  onOpenCard,
  onPerson,
}: {
  boardId: string
  card: TmdbCard
  depth: number
  onClose: () => void
  onBack?: () => void
  backTitle?: string
  onPickAgain?: () => void
  onAdded?: () => void
  onOpenRow?: (rowId: string) => void
  onOpenCard: (c: TmdbCard) => void
  onPerson: (p: { name: string; role: 'acting' | 'directing'; character?: string }) => void
}) {
  const { notify } = useToast()
  const [item, setItem] = useState<TmdbItem | null>(null)
  // Ayrıntılar alınamazsa (ör. sunucu eski sürümde kaldıysa ya da internet yoksa) sonsuza kadar
  // "Yükleniyor..." yazmasın — eldeki kart bilgisiyle devam edilip bir not gösteriliyor.
  const [failed, setFailed] = useState(false)
  const { theme } = useThemeMode()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [watchedForm, setWatchedForm] = useState(false)
  const [showAllCast, setShowAllCast] = useState(false)
  // Benzer içeriklerden "+ İzlenecek" ile eklenenler
  const [simAdded, setSimAdded] = useState<Set<number>>(new Set())
  const [simBusy, setSimBusy] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .getTmdbItem(boardId, card.mediaType, card.tmdbId)
      .then((d) => !cancelled && setItem(d))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [boardId, card.mediaType, card.tmdbId])

  const shown = item ?? card
  // Pencerenin arka planı yapımın görselinin rengine bürünür (arşivdeki detay penceresi gibi; açık temada düz)
  const tintSrc = shown.backdrop || shown.poster || ''
  const [tint, setTint] = useState<string | null>(null)
  useEffect(() => {
    if (theme === 'light' || !tintSrc) {
      setTint(null)
      return
    }
    let alive = true
    averageColor(tintSrc).then((c) => alive && setTint(c ? darkTone(c, 0.13, 0.55) : null))
    return () => {
      alive = false
    }
  }, [tintSrc, theme])
  const base = surfaceHex(theme)
  const bg = tint ?? base

  async function add(status: 'izlenecek' | 'izlendi', watchedDate?: string | null, rating?: number | null) {
    setBusy(true)
    try {
      const res = await api.addFromTmdb(boardId, { tmdbId: card.tmdbId, mediaType: card.mediaType, status, watchedDate: watchedDate ?? undefined, rating: rating ?? undefined })
      notifyDataChanged(boardId)
      setWatchedForm(false)
      onAdded?.()
      setDone(status === 'izlendi' ? tt('İzlediklerine eklendi') : tt('İzlenecekler listene eklendi'))
      notify(status === 'izlendi' ? tt('"{0}" izlediklerine eklendi.', res.title) : tt('"{0}" izlenecekler listene eklendi.', res.title))
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Eklenemedi.'), 'danger')
    } finally {
      setBusy(false)
    }
  }

  async function addSimilar(c: TmdbCard) {
    setSimBusy(c.tmdbId)
    try {
      const res = await api.addFromTmdb(boardId, { tmdbId: c.tmdbId, mediaType: c.mediaType, status: 'izlenecek' })
      notifyDataChanged(boardId)
      setSimAdded((s) => new Set(s).add(c.tmdbId))
      notify(tt('"{0}" izlenecekler listene eklendi.', res.title))
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Eklenemedi.'), 'danger')
    } finally {
      setSimBusy(null)
    }
  }

  async function dismiss() {
    try {
      await api.dismissTmdb({ tmdbId: card.tmdbId, mediaType: card.mediaType })
      notify(tt('"{0}" bir daha önerilmeyecek.', card.title))
    } catch {
      // kaydedilemese de pencere kapansın
    }
    if (onBack) onBack()
    else onClose()
  }

  const tv = card.mediaType === 'tv'
  const trailerYt = item?.trailer ? parseYouTubeUrl(item.trailer) : null
  const inArchive = Boolean(card.inArchive || item?.inArchive)
  const ownRowId = item?.rowId ?? card.rowId ?? null
  const release = item?.releaseDate ? (/^\d{4}-\d{2}-\d{2}$/.test(item.releaseDate) ? longDate(item.releaseDate) : item.releaseDate) : shown.year
  const runtime = item?.runtime ? formatRuntime(item.runtime) : item?.episodeRuntime ? tt('{0}/bölüm', formatRuntime(item.episodeRuntime)) : ''
  const pills = [
    tv ? tt('Dizi') : tt('Film'),
    shown.year,
    runtime,
    item?.seasons ? tt('{0} Sezon', item.seasons) : '',
  ].filter(Boolean) as string[]
  const status = statusLabel(item?.status)
  const cast = item?.cast ?? []
  const similar = item?.similar ?? []
  const sideCard = 'rounded-2xl border border-neutral-800 bg-neutral-950/40 p-4'
  const info: { label: string; value: ReactNode }[] = []
  if (item) {
    if (item.directors?.length)
      info.push({
        label: tv ? tt('Yaratıcı') : tt('Yönetmen'),
        value: (
          <span>
            {item.directors.map((n, i, arr) => (
              <span key={n}>
                <button onClick={() => onPerson({ name: n, role: 'directing' })} className="hover:text-[#00c0fa] hover:underline transition text-left">
                  {n}
                </button>
                {i < arr.length - 1 ? ', ' : ''}
              </span>
            ))}
          </span>
        ),
      })
    if (item.writers?.length) info.push({ label: tt('Senaryo'), value: item.writers.join(', ') })
    if (release) info.push({ label: tv ? tt('İlk bölüm') : tt('Çıkış tarihi'), value: release })
    if (tv && item.lastAirDate && item.status !== 'Returning Series') info.push({ label: tt('Son bölüm'), value: longDate(item.lastAirDate) })
    if (tv && item.episodes) info.push({ label: tt('Bölüm sayısı'), value: String(item.episodes) })
    if (item.countries?.length)
      info.push({
        label: tt('Ülke'),
        value: (
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            {item.countries.slice(0, 4).map((c) => (
              <span key={c} className="inline-flex items-center gap-1.5">
                <span className={`fi fi-${c.toLowerCase()} rounded-[2px] shrink-0`} />
                {regionLabel(c)}
              </span>
            ))}
          </span>
        ),
      })
    if (item.language) info.push({ label: tt('Orijinal dil'), value: languageLabel(item.language) })
    if (item.networks?.length) info.push({ label: tt('Kanal'), value: item.networks.join(', ') })
    if (item.companies?.length) info.push({ label: tt('Yapım'), value: item.companies.join(', ') })
  }

  return (
    <div
      className={MOBILE ? 'relative bg-neutral-900 w-full min-h-full' : 'relative bg-neutral-900 rounded-3xl w-full max-w-6xl mx-auto shadow-2xl shadow-black/60 ring-1 ring-white/5'}
      style={tint ? { background: `linear-gradient(to bottom, ${tint} 0px, ${tint} 560px, ${base} 1300px)` } : undefined}
      onClick={(e) => e.stopPropagation()}
    >
      <div className={`relative overflow-hidden ${MOBILE ? '' : 'rounded-t-3xl'}`}>
        {/* Arşivdeki detay penceresiyle aynı üst bölüm: yatay görsel, fragman varsa oynar. Ayrıntılar gelene
            kadar kartın kendi yatay görseli gösteriliyor. */}
        <ShowcaseBanner
          imageUrl={shown.backdrop || shown.poster || ''}
          videoId={trailerYt?.id ?? null}
          startSeconds={trailerYt?.start ?? 0}
          trailerSource={{ mediaType: card.mediaType, tmdbId: card.tmdbId }}
          title=""
          aspect="21/9"
          height={MOBILE ? 'max(58vh, 340px)' : undefined}
          bottomFadeColor={bg}
          controlsTop
        />
        <div
          className={`pointer-events-none absolute inset-0 ${tint ? '' : 'bg-gradient-to-t from-neutral-900 via-neutral-900/40 to-transparent'}`}
          style={tint ? { background: `linear-gradient(to top, ${tint}, ${tint}66 50%, transparent)` } : undefined}
        />
        {onBack && (
          <button
            onClick={onBack}
            title={backTitle ? tt('Geri: {0}', backTitle) : tt('Geri')}
            className="safe-shift absolute top-4 left-4 z-10 inline-flex items-center gap-1.5 h-10 pl-2.5 pr-3.5 rounded-full bg-black/60 hover:bg-black/85 backdrop-blur-sm text-white text-sm transition max-w-[60%]"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            <span className="truncate">{backTitle ?? tt('Geri')}</span>
          </button>
        )}
        <button
          onClick={onClose}
          aria-label={tt('Kapat')}
          className="safe-shift absolute top-4 right-4 h-10 w-10 flex items-center justify-center rounded-full bg-black/60 hover:bg-black/85 backdrop-blur-sm text-white text-xl z-10 transition"
        >
          ×
        </button>
      </div>

      {/* Afiş bölümü: görselin altına biniyor */}
      <div className={`relative z-10 px-4 sm:px-8 md:px-10 ${MOBILE ? '-mt-8' : '-mt-14 sm:-mt-28 md:-mt-40'}`}>
        <div className="flex items-end gap-4 sm:gap-7">
          {shown.poster && !MOBILE && (
            <img
              src={shown.poster}
              alt={shown.title}
              className="w-24 sm:w-40 md:w-52 aspect-[2/3] object-cover rounded-2xl shrink-0 bg-neutral-800 shadow-2xl shadow-black/60 ring-1 ring-white/15"
            />
          )}
          <div className="flex-1 min-w-0 pb-1 space-y-3">
            {item?.logo ? (
              <img
                src={item.logo}
                alt={shown.title}
                className={`${MOBILE ? 'max-h-11 max-w-[62%]' : 'max-h-14 sm:max-h-24 md:max-h-28 max-w-full'} w-auto object-contain object-left drop-shadow-[0_4px_16px_rgba(0,0,0,0.7)]`}
              />
            ) : null}
            <div>
              <h2 className={`${item?.logo ? 'text-base sm:text-lg text-neutral-200' : 'text-2xl sm:text-4xl text-neutral-50'} font-bold tracking-tight leading-tight`}>{shown.title}</h2>
              {shown.originalTitle && shown.originalTitle !== shown.title && <p className="text-xs sm:text-sm text-neutral-500 mt-0.5 truncate">{shown.originalTitle}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {shown.rating ? (
                <span title={item?.voteCount ? tt('TMDB puanı · {0} oy', item.voteCount.toLocaleString(locale())) : tt('TMDB puanı')} className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-400 text-neutral-950">
                  <Icon name="star" className="h-[0.95em] w-[0.95em]" /> {shown.rating}
                </span>
              ) : null}
              {pills.map((t) => (
                <span key={t} className="text-[11px] leading-none px-2 py-1 rounded-full border border-neutral-600 text-neutral-200 bg-black/20">
                  {t}
                </span>
              ))}
              {item?.ageRating && <AgeRatingChip raw={item.ageRating} className="h-6 min-w-6" />}
              {status && (
                <span
                  className={`text-[11px] leading-none px-2 py-1 rounded-full border ${
                    status.tone === 'done'
                      ? 'border-neutral-500 text-neutral-300 bg-black/20'
                      : status.tone === 'soon'
                        ? 'border-[#00c0fa]/60 text-[#7fdcff] bg-[#00c0fa]/10'
                        : 'border-amber-500/50 text-amber-300 bg-amber-500/10'
                  }`}
                >
                  {status.text}
                </span>
              )}
              {(item?.genres ?? []).slice(0, 4).map((g) => (
                <span key={g} className="text-[11px] leading-none px-2 py-1 rounded-full bg-white/10 text-neutral-200">
                  {g}
                </span>
              ))}
              {!inArchive && !done && (
                <span className="text-[11px] leading-none px-2 py-1 rounded-full bg-black/40 text-neutral-400">{tt('Arşivinde yok · TMDB\'den')}</span>
              )}
            </div>

            {inArchive || done ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm text-emerald-400">✓ {done ?? tt('Zaten arşivinde')}</p>
                {ownRowId && onOpenRow && !done && (
                  <button onClick={() => onOpenRow(ownRowId)} className="text-xs rounded-full px-3 py-1.5 border border-[#00c0fa]/50 text-[#7fdcff] bg-black/20 hover:bg-[#00c0fa]/10 transition">
                    {tt('Kaydını aç')}
                  </button>
                )}
              </div>
            ) : watchedForm ? (
              <div className="max-w-xs">
                <WatchedForm busy={busy} onCancel={() => setWatchedForm(false)} onSave={(date, rating) => add('izlendi', date, rating)} />
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => add('izlenecek')} disabled={busy} className="text-sm rounded-full bg-[#00c0fa] hover:bg-[#33ccfb] text-white font-semibold px-4 py-2 transition disabled:opacity-50">
                  {busy ? tt('Ekleniyor...') : tt('+ İzlenecek')}
                </button>
                <button
                  onClick={() => setWatchedForm(true)}
                  disabled={busy}
                  className="text-sm rounded-full border border-neutral-600 bg-black/20 hover:border-emerald-500 text-neutral-200 hover:text-emerald-400 px-4 py-2 transition"
                >
                  {tt('✓ İzledim')}
                </button>
                <button
                  onClick={dismiss}
                  disabled={busy}
                  className="text-sm rounded-full border border-neutral-600 bg-black/20 hover:border-rose-500 text-neutral-400 hover:text-rose-400 px-4 py-2 transition"
                >
                  {tt('Bir daha gösterme')}
                </button>
              </div>
            )}
            <AklimdaButton
              target={{ kind: 'tmdb', tmdb: { id: card.tmdbId, mediaType: card.mediaType, title: shown.title, poster: shown.poster ?? null, year: shown.year ?? '' } }}
              title={shown.title}
            />
            {onPickAgain && depth === 0 && (
              <button onClick={onPickAgain} className="text-xs text-neutral-500 hover:text-neutral-50 transition">
                {tt('↻ Başka bir şey seç')}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-8 md:px-10 pt-6 pb-10 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-8 lg:gap-10">
        {/* Sol: ana içerik */}
        <div className="min-w-0 space-y-10">
          <section className="space-y-3">
            {item?.tagline && <p className="text-neutral-400 italic text-sm">“{item.tagline}”</p>}
            {shown.overview ? (
              <p className={`${MOBILE ? 'text-neutral-300 text-[14px]' : 'text-neutral-200 text-base sm:text-[17px]'} leading-relaxed`}>{shown.overview}</p>
            ) : item ? (
              <p className="text-sm text-neutral-500">{tt('TMDB\'de bu yapımın özeti yok.')}</p>
            ) : null}
            {!item && !failed && <LineSkeleton lines={3} />}
            {failed && <p className="text-sm text-neutral-500">{tt('Ayrıntılar şu an alınamadı. ARGUS\'u kapatıp yeniden açmayı dene.')}</p>}
          </section>

          {tv && (item?.seasonList?.length ?? 0) > 0 && (
            <section>
              <SectionTitle title={tt('Sezonlar')} count={tt('{0} sezon', item!.seasonList!.length)} />
              <ScrollRow>
                {item!.seasonList!.map((s) => (
                  <div key={s.number} className="w-28 sm:w-32 shrink-0" title={s.overview || undefined}>
                    {s.poster ? (
                      <img src={s.poster} alt={s.name} loading="lazy" className="w-full aspect-[2/3] object-cover rounded-lg bg-neutral-800" />
                    ) : (
                      <div className="w-full aspect-[2/3] rounded-lg bg-neutral-800 flex items-center justify-center text-neutral-500 text-2xl font-bold">{s.number}</div>
                    )}
                    <p className="text-xs text-neutral-100 font-medium mt-1.5 leading-tight line-clamp-2">{s.name || tt('{0}. Sezon', s.number)}</p>
                    <p className="text-[11px] text-neutral-500">{[tt('{0} bölüm', s.episodes), s.airDate.slice(0, 4)].filter(Boolean).join(' · ')}</p>
                  </div>
                ))}
              </ScrollRow>
            </section>
          )}

          {cast.length > 0 && (
            <section>
              <SectionTitle title={tt('Oyuncular')} count={String(cast.length)} />
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-x-3 gap-y-5 items-start">
                {(showAllCast ? cast : cast.slice(0, CAST_PREVIEW)).map((c, i) => {
                  const roleLine = c.episodes ? tt('{0} · {1} bölüm', c.character, c.episodes) : c.character
                  return (
                    <button key={`${c.name}-${i}`} onClick={() => onPerson({ name: c.name, role: 'acting', character: roleLine || undefined })} className="min-w-0 text-center group">
                      <span className="block w-full aspect-[2/3] rounded-xl overflow-hidden bg-neutral-800 ring-1 ring-neutral-800 group-hover:ring-2 group-hover:ring-[#3fa9ff] transition">
                        {c.image ? (
                          <img src={c.image} alt={c.name} loading="lazy" className="h-full w-full object-cover object-top" />
                        ) : (
                          <span className="h-full w-full flex items-center justify-center text-neutral-600">
                            <Icon name="person" className="h-8 w-8" />
                          </span>
                        )}
                      </span>
                      <p className="text-xs text-neutral-100 font-medium mt-2 leading-tight line-clamp-2">{c.name}</p>
                      {roleLine && <p className="text-[11px] text-neutral-500 leading-tight line-clamp-2 mt-0.5">{roleLine}</p>}
                    </button>
                  )
                })}
              </div>
              {cast.length > CAST_PREVIEW && (
                <button
                  onClick={() => setShowAllCast((v) => !v)}
                  className="mt-5 w-full text-sm text-neutral-300 hover:text-neutral-50 border border-neutral-800 hover:border-neutral-600 rounded-xl py-2 transition"
                >
                  {showAllCast ? tt('Daha az göster') : tt('Tümünü göster ({0})', cast.length)}
                </button>
              )}
            </section>
          )}

          {!tv && item && <CollectionSection boardId={boardId} tmdbId={card.tmdbId} onOpenRow={onOpenRow} />}

          {similar.length > 0 && (
            <section>
              <SectionTitle title={tt('Benzer İçerikler')} count={String(similar.length)} />
              <ScrollRow>
                {similar.map((c) => {
                  const inArch = c.inArchive || simAdded.has(c.tmdbId)
                  const open = () => (inArch && c.rowId && onOpenRow ? onOpenRow(c.rowId) : onOpenCard({ ...c, inArchive: inArch }))
                  return (
                    <div key={`${c.mediaType}-${c.tmdbId}`} className="w-28 sm:w-32 shrink-0 flex flex-col" title={c.overview}>
                      <button onClick={open} className="relative block w-full aspect-[2/3] rounded-lg overflow-hidden bg-neutral-800 group">
                        {c.poster ? (
                          <img src={c.poster} alt={c.title} loading="lazy" className="h-full w-full object-cover group-hover:scale-105 transition" />
                        ) : (
                          <span className="h-full w-full flex items-center justify-center text-neutral-500 text-xs text-center p-2">{c.title}</span>
                        )}
                        {c.rating !== null && c.rating > 0 && (
                          <span className="absolute top-1.5 left-1.5 text-[10px] font-semibold text-white bg-black/70 rounded px-1.5 py-0.5">
                            <Icon name="star" className="h-[0.95em] w-[0.95em]" /> {c.rating}
                          </span>
                        )}
                      </button>
                      <button onClick={open} className="text-left text-xs text-neutral-300 hover:text-neutral-50 mt-1.5 leading-tight line-clamp-2 min-h-[2.5em]">
                        {c.title}
                      </button>
                      <p className="text-[11px] text-neutral-500 mb-1.5">{[c.year, c.mediaType === 'tv' ? tt('Dizi') : tt('Film')].filter(Boolean).join(' · ')}</p>
                      {inArch ? (
                        <p className="mt-auto pt-1.5 text-[11px] text-emerald-500 leading-[22px]">{tt('✓ Arşivinde')}</p>
                      ) : (
                        <button
                          onClick={() => addSimilar(c)}
                          disabled={simBusy !== null}
                          className="mt-auto w-full text-[11px] rounded-md border border-neutral-700 hover:border-[#00c0fa] text-neutral-300 hover:text-[#00c0fa] py-1 transition disabled:opacity-50"
                        >
                          {simBusy === c.tmdbId ? tt('Ekleniyor...') : tt('+ İzlenecek')}
                        </button>
                      )}
                    </div>
                  )
                })}
              </ScrollRow>
            </section>
          )}
        </div>

        {/* Sağ: bilgi sütunu */}
        <aside className="space-y-4 lg:sticky lg:top-6 self-start">
          {info.length > 0 && (
            <div className={`${sideCard} space-y-3.5`}>
              {info.map((r) => (
                <div key={r.label} className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wide text-neutral-500 mb-1">{r.label}</p>
                  <div className="text-neutral-300 text-sm">{r.value}</div>
                </div>
              ))}
            </div>
          )}
          <div className={sideCard}>
            <SectionTitle
              title={tt('Nerede İzlenir')}
              small
              right={
                item?.providers?.link ? (
                  <a href={item.providers.link} target="_blank" rel="noreferrer" className="text-xs text-neutral-500 hover:text-neutral-50 transition">
                    {tt('Tüm seçenekler')} <Icon name="external" className="h-3 w-3" />
                  </a>
                ) : undefined
              }
            />
            {item ? (
              <WatchProviderList providers={item.providers} />
            ) : failed ? (
              <p className="text-sm text-neutral-500">{tt('Bu bilgi şu an alınamadı.')}</p>
            ) : (
              <LineSkeleton lines={2} />
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
