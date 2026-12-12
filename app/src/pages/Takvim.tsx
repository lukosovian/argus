import { useEffect, useMemo, useRef, useState } from 'react'
import { searchFold } from '../lib/search'
import MobileMonth from '../components/mobile/MobileMonth'
import { MOBILE } from '../lib/mobile/ui'
import { Link, useSearchParams } from 'react-router-dom'
import { useHomeSettings } from '../hooks/useHomeSettings'
import { useBoards } from '../hooks/useBoards'
import { useBoard } from '../hooks/useBoard'
import { useRows } from '../hooks/useRows'
import { useToast } from '../hooks/useToast'
import { useProfiles } from '../hooks/useProfiles'
import { api, type ArchiveCard } from '../lib/api'
import { notifyDataChanged, onDataChanged } from '../lib/dataEvents'
import { resolveRole, resolveStatusOption, isWatchedStatus } from '../lib/roles'
import { isActiveCondition, rowMatchesConditions, type FilterCondition } from '../lib/filters'
import { episodeKey, ratingAverage, titleText, type Board, type EpisodesMap, type Row, type WatchedMap } from '../types'
import { entryEnd, entryTouches, isFullDate, isUnknownDate, isYearOnly, makeEntry, parseEntry, toEntries } from '../lib/dateRange'
import { BRAND_GRADIENT, BRAND_TEXT, PRIMARY_BUTTON, primaryButtonStyle } from '../lib/theme'
import Select from '../components/Select'
import MultiFilterEditor from '../components/MultiFilterEditor'
import RowDetailModal from '../components/RowDetailModal'
import TmdbPreviewModal from '../components/TmdbPreviewModal'
import { useEscape } from '../hooks/useEscape'
import { withLocative } from '../lib/turkce'
import { tt, ttx, monthNames, dayNames, fmtDate, getLang, EP } from '../lib/i18n'
import PageSkeleton from '../components/Skeleton'
import { drawAndDownload, drawMonthCard } from '../lib/canvasShare'
import Icon from '../components/Icon'
import ModalClose from '../components/ModalClose'
import DateField from '../components/DateField'
import { planDays, remainingEpisodes, type Plans } from '../components/SeriesPlan'
import { isSeriesRow } from '../lib/watchWindow'

// Takvim filtresi arşiv başına: argus_takvim_filtre_<arşiv id>
const TAKVIM_FILTER_KEY = 'argus_takvim_filtre_'

// Takvim — kullanıcı "Notion'daki gibi takvim; günlerde ne izlemişsin görelim, ay ay" dedi ve şu
// özellikleri onayladı: dizilerde bölüm bölüm kayıt, ileriye bakma (çıkacak bölümler ve vizyonlar),
// takvimden ekleme, yıl görünümü + en uzun seri, filtre, tekrar izleme işareti. Bir günde birden fazla
// içerik varsa "+2" yerine hepsi alt alta görünüyor, o günün kutusu uzuyor (Notion'daki gibi).
// Veriler: İzleme Tarihi sütunu (görevinden), bölüm tikleri (watched.json), bölüm yayın tarihleri
// (episodes.json), Vizyon Tarihi.

const TR_MONTHS = monthNames()
const TR_DAYS = dayNames('short')

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}
// "2025-03-12" → "12.03.25"
// v1.28: günü bilinmeyen izlemeler ("2019" ya da "?") gün panelinde "undefined.undefined.?" görünüyordu;
// sadece yıl olanlar yıl olarak, hiç bilinmeyenler "Tarih bilinmiyor" diye yazılır.
function shortDate(s: string): string {
  if (isUnknownDate(s)) return tt('Tarih bilinmiyor')
  if (isYearOnly(s)) return s
  const [y, m, d] = s.split('-')
  return `${d}.${m}.${y ?? ''}`
}
// Sıralama anahtarı: "?" en eskiye (yoksa "en son izlediğin" sanılıyordu), "2019" o yılın başına düşer.
function dateSortKey(s: string): string {
  return isUnknownDate(s) ? '' : s
}
function sortDates(ds: string[]): string[] {
  return ds.slice().sort((a, b) => dateSortKey(a).localeCompare(dateSortKey(b)))
}
// Haftanın günü olmadan ("12 Mart 2025" / "March 12, 2025")
function dateOnly(s: string): string {
  const d = parseYmd(s)
  return fmtDate(d.getFullYear(), d.getMonth(), d.getDate())
}
function dayLabel(s: string): string {
  const d = parseYmd(s)
  return fmtDate(d.getFullYear(), d.getMonth(), d.getDate(), { weekday: true })
}

type EventKind = 'watch' | 'episodes' | 'upcoming' | 'release'
interface CalEvent {
  key: string
  date: string
  row: Row
  kind: EventKind
  sub: string
  rewatch?: boolean
  episodeCount?: number
  finished?: boolean
  // İzleme Tarihi öğesi (tek gün ya da "başlangıç/bitiş") ve bu olayın o öğenin neresi olduğu
  entry?: string
  part?: 'single' | 'start' | 'end'
}

// "S1B3" / "S1 · B1–B8" gibi kısa bölüm etiketi.
function episodesLabel(eps: [number, number][], names?: Map<string, string>): string {
  const sorted = [...eps].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (sorted.length === 1) {
    const [s, e] = sorted[0]
    const n = names?.get(`${s}-${e}`)
    return `S${s}${EP()}${e}${n ? ` · ${n}` : ''}`
  }
  const [s1, e1] = sorted[0]
  const [s2, e2] = sorted[sorted.length - 1]
  const range = s1 === s2 ? `S${s1} · ${EP()}${e1}–${EP()}${e2}` : `S${s1}${EP()}${e1} – S${s2}${EP()}${e2}`
  return tt('{0} bölüm · {1}', sorted.length, range)
}

function buildEvents(board: Board, rows: Row[], watched: WatchedMap, episodes: EpisodesMap, today: string): CalEvent[] {
  const dateProp = resolveRole(board, 'izlemeTarihi')
  const durumProp = resolveRole(board, 'durum')
  const vizyonProp = resolveRole(board, 'vizyon')
  const kategoriProp = resolveRole(board, 'kategori')
  const izleniyorId = resolveStatusOption(board, 'izleniyor')
  const izlenecekId = resolveStatusOption(board, 'izlenecek')
  const byKey = new Map<string, CalEvent>()
  const out: CalEvent[] = []

  for (const row of rows) {
    // 1) İzleme tarihleri (tekrar izlemeler işaretli)
    if (dateProp) {
      const v = row.values[dateProp.id]
      // Günü bilinmeyenler ("2019", "?") takvimde gösterilmez (bkz. lib/dateRange.ts).
      const allDates = Array.isArray(v) ? (v as string[]) : typeof v === 'string' && v ? [v] : []
      const dates = allDates.filter(isFullDate).slice().sort()
      // İlk izlemesi sadece yılı bilinen ("2019") bir filmin sonraki tam tarihli izlemesi de tekrar izlemedir
      const yearOnlyBefore = (d: string) => allDates.some((x) => /^\d{4}$/.test(x) && x < d.slice(0, 4))
      // Dizilerde birden fazla tarih genelde başlama/bitirme ya da sezonlar — tekrar izleme sayılmıyor.
      const series = (episodes[row.id]?.length ?? 0) > 0 || /dizi/i.test(kategoriProp?.options?.find((o) => o.id === row.values[kategoriProp.id])?.label ?? '')
      dates.forEach((entry, i) => {
        const rewatch = (i > 0 || yearOnlyBefore(entry)) && !series
        const { start, end } = parseEntry(entry)
        // Aralık (başladım → bitirdim): başladığın gün "Başladın", bitirdiğin gün "Bitirdin".
        const parts: { d: string; part: 'single' | 'start' | 'end'; sub: string }[] = end
          ? [
              { d: start, part: 'start', sub: tt('Başladın') },
              { d: end, part: 'end', sub: rewatch ? tt('Tekrar izledin · bitirdin') : tt('Bitirdin') },
            ]
          : [{ d: start, part: 'single', sub: rewatch ? tt('Tekrar izledin') : '' }]
        for (const p of parts) {
          const ev: CalEvent = { key: `w:${row.id}:${p.d}:${i}:${p.part}`, date: p.d, row, kind: 'watch', sub: p.sub, rewatch, entry, part: p.part, finished: p.part === 'end' }
          if (p.part !== 'start' && !byKey.has(`${p.d}|${row.id}`)) byKey.set(`${p.d}|${row.id}`, ev)
          out.push(ev)
        }
      })
    }

    // 2) Bölüm bölüm izlenenler (aynı gün aynı dizi tek satır)
    const seen = watched[row.id]
    if (seen) {
      const names = new Map<string, string>()
      for (const s of episodes[row.id] ?? []) for (const e of s.episodes) names.set(`${s.seasonNumber}-${e.episodeNumber}`, e.name)
      const perDay = new Map<string, [number, number][]>()
      for (const [k, ds] of Object.entries(seen)) {
        const [s, e] = k.split('-').map(Number)
        for (const d of ds ?? []) {
          // Günü bilinmeyen bölüm tikleri ("?", "2019") takvimde bir güne konmaz
          if (!d || !isFullDate(d)) continue
          const list = perDay.get(d) ?? []
          list.push([s, e])
          perDay.set(d, list)
        }
      }
      for (const [d, eps] of perDay) {
        const label = episodesLabel(eps, names)
        const existing = byKey.get(`${d}|${row.id}`)
        if (existing && existing.kind === 'watch') {
          // Aynı gün hem bölüm izlenmiş hem izleme tarihi girilmiş: dizi o gün bitmiş.
          existing.sub = tt('{0} · bitirdin', label)
          existing.episodeCount = eps.length
          existing.finished = true
        } else {
          const ev: CalEvent = { key: `e:${row.id}:${d}`, date: d, row, kind: 'episodes', sub: label, episodeCount: eps.length }
          byKey.set(`${d}|${row.id}`, ev)
          out.push(ev)
        }
      }
    }

    // 3) İleriye bakma: izlediğin dizilerin çıkacak bölümleri
    const statusId = durumProp ? (row.values[durumProp.id] as string) : ''
    const tracking = (izleniyorId && statusId === izleniyorId) || (seen && Object.values(seen).some((d) => d?.length))
    if (tracking && episodes[row.id]) {
      const perDay = new Map<string, [number, number][]>()
      for (const s of episodes[row.id]) {
        if (s.seasonNumber === 0) continue
        for (const e of s.episodes) {
          if (!e.airDate || e.airDate < today) continue
          const list = perDay.get(e.airDate) ?? []
          list.push([s.seasonNumber, e.episodeNumber])
          perDay.set(e.airDate, list)
        }
      }
      for (const [d, eps] of perDay) out.push({ key: `u:${row.id}:${d}`, date: d, row, kind: 'upcoming', sub: tt('Yeni: {0}', episodesLabel(eps)) })
    }

    // 4) İzleneceklerin vizyon tarihleri (bugünden sonrası)
    if (vizyonProp && izlenecekId && statusId === izlenecekId) {
      const v = row.values[vizyonProp.id]
      if (typeof v === 'string' && v >= today) out.push({ key: `r:${row.id}`, date: v, row, kind: 'release', sub: tt('Vizyona giriyor') })
    }
  }
  return out
}

const KIND_ORDER: Record<EventKind, number> = { watch: 0, episodes: 1, upcoming: 2, release: 3 }

// Yıl görünümünde yılın yazdığı yer — kullanıcı "elle yıl yazabileyim" dedi. Tıklayıp yazıp Enter'a basınca
// (ya da dışarı tıklayınca) o yıla gider; geçersiz bir şey yazılırsa eski yıla döner, Esc vazgeçer.
function YearInput({ year, onYear }: { year: number; onYear: (y: number) => void }) {
  const [draft, setDraft] = useState(String(year))
  useEffect(() => setDraft(String(year)), [year])
  function commit() {
    const y = Number(draft.trim())
    if (Number.isInteger(y) && y >= 1900 && y <= 2100) {
      if (y !== year) onYear(y)
    } else setDraft(String(year))
  }
  return (
    <input
      value={draft}
      inputMode="numeric"
      maxLength={4}
      aria-label={tt('Yıl')}
      title={tt('Yılı yazıp Enter\'a bas')}
      onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setDraft(String(year))
          ;(e.target as HTMLInputElement).blur()
        }
      }}
      className="w-24 text-2xl font-semibold text-neutral-50 text-center tabular-nums bg-transparent rounded-lg border border-transparent hover:border-neutral-700 focus:border-[#00c0fa] focus:bg-neutral-900 outline-none py-0.5 transition cursor-text"
    />
  )
}

export default function Takvim() {
  const { settings, loading: settingsLoading } = useHomeSettings()
  const { boards, loading: boardsLoading } = useBoards()
  const { notify, confirm } = useToast()
  const { activeProfileId } = useProfiles()
  const [params, setParams] = useSearchParams()
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null)

  useEffect(() => {
    if (selectedBoardId || boardsLoading) return
    if (settings.boardId && boards.some((b) => b.id === settings.boardId)) setSelectedBoardId(settings.boardId)
    else if (boards.length > 0) setSelectedBoardId(boards[0].id)
  }, [boardsLoading, boards, settings.boardId, selectedBoardId])

  const { board, loading: boardLoading } = useBoard(selectedBoardId ?? undefined)
  const { rows, loading: rowsLoading, saveRow } = useRows(selectedBoardId ?? undefined)
  const [watched, setWatched] = useState<WatchedMap>({})
  const [episodes, setEpisodes] = useState<EpisodesMap>({})
  const [recentIds, setRecentIds] = useState<string[]>([])

  useEffect(() => {
    // Profil henüz seçilmediyse (ör. sayfa doğrudan açıldıysa) istek atma — api o durumda hemen hata fırlatıyor.
    if (!activeProfileId) return
    const load = () => {
      Promise.resolve()
        .then(() => api.getWatched())
        .then(setWatched)
        .catch(() => {})
      Promise.resolve()
        .then(() => api.getEpisodes())
        .then(setEpisodes)
        .catch(() => {})
      Promise.resolve()
        .then(() => api.getRecentWatch())
        .then((l) => setRecentIds(l.map((x) => x.rowId)))
        .catch(() => {})
    }
    load()
    return onDataChanged(() => load())
  }, [selectedBoardId, activeProfileId])

  const today = ymd(new Date())
  const gorunum = params.get('gorunum')
  const view: 'ay' | 'yil' | 'gunluk' = gorunum === 'yil' ? 'yil' : gorunum === 'gunluk' ? 'gunluk' : 'ay'
  const monthParam = params.get('ay')
  const cursor = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? parseYmd(`${monthParam}-01`) : parseYmd(today.slice(0, 7) + '-01')
  const year = cursor.getFullYear()
  const month = cursor.getMonth()

  function go(next: { ay?: string; gorunum?: 'ay' | 'yil' | 'gunluk' }) {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        if (next.ay) p.set('ay', next.ay)
        if (next.gorunum) {
          if (next.gorunum !== 'ay') p.set('gorunum', next.gorunum)
          else p.delete('gorunum')
        }
        return p
      },
      { replace: true },
    )
  }
  const monthKey = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}`
  function shiftMonth(delta: number) {
    const d = new Date(year, month + delta, 1)
    go({ ay: monthKey(d.getFullYear(), d.getMonth()) })
  }
  // ←/→ ile önceki/sonraki ay (yıl görünümünde yıl); yazı yazılırken ya da bir pencere açıkken çalışmaz.
  // Dokunmatik ekranda sola/sağa kaydırınca da ay değişir (v1.25).
  const shiftBy = (dir: number) => (view !== 'ay' ? go({ ay: monthKey(year + dir, month) }) : shiftMonth(dir))
  const shiftLatest = useRef(shiftBy)
  useEffect(() => {
    shiftLatest.current = shiftBy
  })
  useEffect(() => {
    const modalOpen = () => {
      if (document.querySelector('[aria-modal="true"], [role="dialog"], [role="alertdialog"]')) return true
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('.fixed.inset-0'))) {
        if (!el.getClientRects().length) continue
        const cs = getComputedStyle(el)
        if (cs.pointerEvents === 'none' || cs.visibility === 'hidden') continue
        const z = Number(cs.zIndex)
        if (Number.isFinite(z) && z >= 30) return true
      }
      return false
    }
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null
      return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable))
    }
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (typing(e.target) || modalOpen()) return
      e.preventDefault()
      shiftLatest.current(e.key === 'ArrowLeft' ? -1 : 1)
    }
    let sx = 0
    let sy = 0
    let tracking = false
    function onStart(e: TouchEvent) {
      tracking = e.touches.length === 1 && !typing(e.target) && !modalOpen()
      if (!tracking) return
      sx = e.touches[0].clientX
      sy = e.touches[0].clientY
    }
    function onEnd(e: TouchEvent) {
      if (!tracking) return
      tracking = false
      const t = e.changedTouches[0]
      if (!t) return
      const dx = t.clientX - sx
      const dy = t.clientY - sy
      // Yatay ve belirgin bir kaydırma; yatay kayan şeritlerin (no-scrollbar, overflow-x) içinde değilse
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return
      const el = e.target as HTMLElement | null
      if (el?.closest('.overflow-x-auto, .no-scrollbar')) return
      shiftLatest.current(dx < 0 ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchend', onEnd, { passive: true })
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchend', onEnd)
    }
  }, [])

  // Filtre her arşiv için ayrı hatırlanıyor (H6/K7): arşiv değişince eskisinin koşulları yenisinde takılı kalıyordu
  // (o sütunlar yenisinde yok, takvim boş görünüyordu). Koşullar hangi arşive ait olduğuyla birlikte tutuluyor;
  // board henüz yüklenmemişse ya da başka bir arşivinse hiç uygulanmıyor.
  const [condState, setCondState] = useState<{ boardId: string | null; list: FilterCondition[] }>({ boardId: null, list: [] })
  useEffect(() => {
    if (!board || condState.boardId === board.id) return
    let list: FilterCondition[] = []
    try {
      const raw = JSON.parse(localStorage.getItem(TAKVIM_FILTER_KEY + board.id) || '[]')
      if (Array.isArray(raw)) list = raw as FilterCondition[]
    } catch {
      /* bozuk/erişilemez — filtresiz başla */
    }
    // Bu arşivde artık olmayan sütunlara (ya da seçeneklere) ait koşullar atılıyor
    const props = new Map(board.properties.map((p) => [p.id, p]))
    list = list
      .filter((c) => c && typeof c.propertyId === 'string' && props.has(c.propertyId))
      .map((c) => {
        const opts = props.get(c.propertyId)?.options
        if (!opts) return c
        const ok = new Set(opts.map((o) => o.id))
        return { ...c, include: (c.include ?? []).filter((id) => ok.has(id)), exclude: (c.exclude ?? []).filter((id) => ok.has(id)) }
      })
      .filter(isActiveCondition)
    setCondState({ boardId: board.id, list })
  }, [board, condState.boardId])
  const conditions = useMemo(() => (board && condState.boardId === board.id ? condState.list : []), [board, condState])
  function setConditions(list: FilterCondition[]) {
    if (!board) return
    setCondState({ boardId: board.id, list })
    try {
      if (list.length) localStorage.setItem(TAKVIM_FILTER_KEY + board.id, JSON.stringify(list))
      else localStorage.removeItem(TAKVIM_FILTER_KEY + board.id)
    } catch {
      /* kapalı — sadece hatırlanmaz */
    }
  }
  const [filterOpen, setFilterOpen] = useState(false)
  // ?gun=YYYY-MM-DD ile gelinirse o günün paneli açık gelir (ana sayfadaki "Geçmiş yıllarda bugün" → o yılın o günü)
  const [openDay, setOpenDay] = useState<string | null>(() => {
    const g = params.get('gun')
    return g && /^\d{4}-\d{2}-\d{2}$/.test(g) ? g : null
  })
  const [detailRow, setDetailRow] = useState<Row | null>(null)

  const filteredRows = useMemo(() => (conditions.length ? rows.filter((r) => rowMatchesConditions(r, conditions)) : rows), [rows, conditions])
  // Ekstralar › Dizi bitirme planı: planlı dizilerin bugünden itibaren günlük bölüm hedefi takvimde
  const [plans, setPlans] = useState<Plans>({})
  const planOn = Boolean(settings.extras?.seriesPlan)
  useEffect(() => {
    if (!planOn || !activeProfileId) return setPlans({})
    fetch(`/api/profiles/${activeProfileId}/planlar`)
      .then((r) => r.json())
      .then(setPlans)
      .catch(() => {})
  }, [planOn, activeProfileId])
  const events = useMemo(() => {
    if (!board) return []
    const list = buildEvents(board, filteredRows, watched, episodes, today)
    for (const [rowId, plan] of Object.entries(plans)) {
      const row = filteredRows.find((r) => r.id === rowId)
      const seasons = episodes[rowId]
      if (!row || !seasons) continue
      const w = watched[rowId] ?? {}
      const doneToday = Object.values(w).filter((l) => l.some((d) => d.startsWith(today))).length
      for (const d of planDays(plan, remainingEpisodes(seasons, w, today), doneToday, today))
        if (d.date > today) list.push({ key: `plan:${rowId}:${d.date}`, date: d.date, row, kind: 'upcoming', sub: tt('Plan: {0} bölüm', d.n) })
    }
    return list
  }, [board, filteredRows, watched, episodes, today, plans])
  const byDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>()
    for (const ev of events) {
      const list = m.get(ev.date) ?? []
      list.push(ev)
      m.set(ev.date, list)
    }
    for (const list of m.values()) list.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
    return m
  }, [events])

  // Hızlı seçim: en son izleme verisi girdiğin 4 farklı içerik (girildiği ana göre, bkz. server'daki
  // touchRecentWatch); yetmezse izleme tarihine göre en son izlediklerinle tamamlanır.
  const recentRows = (() => {
    const seen = new Set<string>()
    const out: Row[] = []
    const byId = new Map(rows.map((r) => [r.id, r]))
    for (const id of recentIds) {
      const r = byId.get(id)
      if (!r || seen.has(id)) continue
      seen.add(id)
      out.push(r)
      if (out.length === 4) return out
    }
    const past = events.filter((e) => (e.kind === 'watch' || e.kind === 'episodes') && e.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1))
    for (const e of past) {
      if (seen.has(e.row.id)) continue
      seen.add(e.row.id)
      out.push(e.row)
      if (out.length === 4) break
    }
    return out
  })()

  if (settingsLoading || boardsLoading) return <PageSkeleton kind="calendar" />
  if (boards.length === 0) {
    return (
      <div className="px-4 py-16 text-center">
        <p className="text-neutral-500 text-sm mb-4">{tt('Takvim için önce bir arşivin olması lazım.')}</p>
        <Link to="/arsivlerim" style={primaryButtonStyle} className={`inline-block text-sm px-4 py-2 rounded-lg ${PRIMARY_BUTTON}`}>
          {tt('Arşiv Oluştur')}
        </Link>
      </div>
    )
  }
  if (boardLoading || rowsLoading || !board) return <PageSkeleton kind="calendar" />

  const hasDateProp = Boolean(resolveRole(board, 'izlemeTarihi'))
  // Adı izleme tarihine benzeyen ama tarih tipinde olmayan sütun (ör. içe aktarılmış, Metin kalmış 'İzlediğim Gün')
  const textDateProp = hasDateProp || !board ? undefined : board.properties.find((p) => p.type !== 'date' && p.type !== 'multidate' && /izle|watched|tarih/i.test(p.name))

  return (
    <div className={`max-w-7xl mx-auto px-4 ${MOBILE ? 'pt-1 pb-6 space-y-4' : 'py-8 space-y-5'}`}>
      {/* Işık efekti kendi kırpılan katmanında — kutunun kendisi kırpmıyor ki Filtre paneli dışarı taşıp açılabilsin. */}
      {/* z-10: Filtre menüsü takvimin üstünde açılsın ama kaydırınca üst menünün (z-20) üstüne çıkmasın — z-20'yken
          sayfada sonra geldiği için menünün üstünde kalıp tıklamayı engelliyordu. */}
      <section className={`relative z-10 ${MOBILE ? '' : 'rounded-3xl border border-neutral-800 bg-neutral-900/60 px-5 py-6 md:px-8'}`}>
        <div className={`${MOBILE ? 'hidden' : ''} pointer-events-none absolute inset-0 overflow-hidden rounded-3xl`}>
          <div className="absolute -top-28 -right-20 h-64 w-[36rem] max-w-[140%] rounded-full blur-3xl opacity-20" style={{ background: BRAND_GRADIENT }} />
        </div>
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className={MOBILE ? 'hidden' : ''}>
            <h1 className="text-3xl md:text-4xl font-bold text-neutral-50 tracking-tight">{tt('Takvim')}</h1>
            <p className="text-sm text-neutral-400 mt-1.5">
              <span style={{ color: BRAND_TEXT }}>{board.name}</span>{' '}{tt('— ne zaman ne izledin, sırada neler var.')}
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            {boards.length > 1 && (
              <div className="min-w-44">
                <label className="block text-xs text-neutral-500 mb-1">{tt('Hangi arşiv?')}</label>
                <Select value={selectedBoardId ?? ''} onChange={setSelectedBoardId} options={boards.map((b) => ({ value: b.id, label: b.name }))} />
              </div>
            )}
            <div className="relative">
              <button
                onClick={() => setFilterOpen((v) => !v)}
                className={`h-10 text-sm rounded-xl border px-3.5 transition ${
                  conditions.length ? 'border-[#00c0fa]/60 text-[#7fdcff] bg-[#00c0fa]/10' : 'border-neutral-700 text-neutral-300 hover:border-neutral-500'
                }`}
              >
                {ttx('Filtre{0}', conditions.length ? ` · ${conditions.length}` : '')}
              </button>
              {filterOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setFilterOpen(false)} />
                  <div className="absolute left-0 sm:left-auto sm:right-0 top-12 z-40 w-80 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto bg-neutral-900 border border-neutral-800 rounded-xl p-3 shadow-lg">
                    <MultiFilterEditor
                      board={board}
                      conditions={conditions}
                      onChange={setConditions}
                      compact
                      emptyText={tt('Takvimde sadece istediklerin görünsün: bir tık ✓ gelsin, iki tık ✕ gelmesin.')}
                    />
                  </div>
                </>
              )}
            </div>
            <div className="h-10 grid grid-cols-3 rounded-xl bg-neutral-950/60 border border-neutral-800 p-1 text-sm">
              {(['ay', 'yil', 'gunluk'] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => go({ gorunum: v })}
                  className={`px-3 rounded-lg transition ${view === v ? 'bg-neutral-800 text-neutral-50' : 'text-neutral-400 hover:text-neutral-100'}`}
                >
                  {v === 'ay' ? tt('Ay') : v === 'yil' ? tt('Yıl') : tt('Günlük')}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {!hasDateProp && (
        <p className="text-sm text-amber-400 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3">
          {textDateProp ? (
            <>
              {ttx('Takvim, izleme tarihlerini "{0}" sütunundan okuyabilir ama bu sütun şu an tarih değil, yazı olarak duruyor. Arşiv tablosunda sütun başlığına tıklayıp tipini {1} yap — içindeki tarihler (aralıklar dahil) tarihe çevrilir, takvimde görünür.', textDateProp.name, <strong>{tt('Çoklu Tarih')}</strong>)}
            </>
          ) : (
            <>
              {ttx('Bu arşivde izleme tarihlerinin tutulduğu bir sütun yok — takvimde sadece bölüm işaretlerin ve ileriye dönük tarihler görünür. Arşiv tablosuna tipi {0} olan bir "İzleme Tarihi" sütunu ekleyebilirsin.', <strong>{tt('Çoklu Tarih')}</strong>)}
            </>
          )}
        </p>
      )}

      {view === 'ay' ? (
        <MonthView
          board={board}
          year={year}
          month={month}
          today={today}
          byDay={byDay}
          onPrev={() => shiftMonth(-1)}
          onNext={() => shiftMonth(1)}
          onToday={() => go({ ay: today.slice(0, 7) })}
          onOpenDay={setOpenDay}
          onOpenRow={setDetailRow}
        />
      ) : view === 'gunluk' ? (
        <DiaryView
          board={board}
          year={year}
          today={today}
          byDay={byDay}
          episodes={episodes}
          onYear={(y) => go({ ay: `${y}-${String(month + 1).padStart(2, '0')}` })}
          onToday={() => go({ ay: today.slice(0, 7) })}
          onOpenRow={setDetailRow}
        />
      ) : (
        <YearView
          year={year}
          today={today}
          byDay={byDay}
          shelf={
            <UndatedShelf
              board={board}
              rows={filteredRows}
              year={year}
              today={today}
              onOpenRow={setDetailRow}
              onSave={async (row, entry, day) => {
                const dateProp = resolveRole(board, 'izlemeTarihi')
                if (!dateProp) return false
                try {
                  // En güncel hali: arada başka bir yerde değiştiyse ezilmesin
                  const fresh = (await api.getRows(board.id)).find((r) => r.id === row.id) ?? row
                  const list = toEntries(fresh.values[dateProp.id])
                  const i = list.indexOf(entry)
                  if (i < 0) {
                    notify(tt('Bu izleme bu arada değişmiş; sayfayı yenileyip tekrar dene.'), 'danger')
                    return false
                  }
                  const next = [...list]
                  next[i] = day
                  const values = { ...fresh.values, [dateProp.id]: dateProp.type === 'multidate' ? next.sort() : day }
                  await saveRow({ values, createdAt: fresh.createdAt, updatedAt: Date.now() }, fresh.id, fresh.values)
                  notifyDataChanged(board.id)
                  const tp = board.properties.find((p) => p.id === board.titlePropertyId)
                  notify(tt('"{0}" {1} tarihine yerleşti.', tp ? titleText(tp, row.values[tp.id]) : tt('Kayıt'), dateOnly(day)), 'success')
                  return true
                } catch (e) {
                  notify(e instanceof Error ? e.message : tt('Kaydedilemedi.'), 'danger')
                  return false
                }
              }}
            />
          }
          onYear={(y) => go({ ay: `${y}-${String(month + 1).padStart(2, '0')}` })}
          onToday={() => go({ ay: today.slice(0, 7) })}
          onPickDay={(d) => {
            go({ ay: d.slice(0, 7), gorunum: 'ay' })
            setOpenDay(d)
          }}
        />
      )}

      {openDay && (
        <DayPanel
          board={board}
          rows={rows}
          date={openDay}
          today={today}
          events={byDay.get(openDay) ?? []}
          onClose={() => setOpenDay(null)}
          onOpenRow={setDetailRow}
          episodes={episodes}
          watched={watched}
          recent={recentRows}
          onAdd={async (row, opts) => {
            const day = openDay
            const eps = opts.episodes ?? []
            let autoWatched = false
            // v1.28: kaydetme yarıda hata verirse (bölümler yazıldı, izleme tarihi yazılamadı gibi) bölüm
            // işaretleri eski haline döner, kırmızı uyarı çıkar ve panel sunucudaki duruma göre tazelenir.
            let prevEps: Record<string, string[]> | null = null
            try {
              // Bölümler: o kaydın bölüm haritasına bu günün tarihi eklenir.
              if (eps.length > 0) {
                const current = (await api.getWatched())[row.id] ?? {}
                prevEps = current
                const next = { ...current }
                for (const [s, e] of eps) {
                  const k = episodeKey(s, e)
                  const list = next[k] ?? []
                  if (!list.includes(day)) next[k] = [...list, day].sort()
                }
                autoWatched = Boolean((await api.saveRowWatched(row.id, next)).autoWatched)
              }
              // İzleme tarihi (film ya da "diziyi bitirdim") ve durum.
              const fresh = (await api.getRows(board.id)).find((r) => r.id === row.id) ?? row
              const values = { ...fresh.values }
              let changed = false
              const dateProp = resolveRole(board, 'izlemeTarihi')
              if (opts.addDate && dateProp) {
                const v = values[dateProp.id]
                if (dateProp.type === 'multidate') {
                  const list = Array.isArray(v) ? (v as string[]) : typeof v === 'string' && v ? [v] : []
                  let entry = day
                  if (opts.extendEntry && isFullDate(parseEntry(opts.extendEntry).start) && list.includes(opts.extendEntry)) {
                    // "Şu gün başladığımı bugün bitirdim": o öğe aralığa dönüşür
                    entry = makeEntry(parseEntry(opts.extendEntry).start, day)
                    values[dateProp.id] = list.map((x) => (x === opts.extendEntry ? entry : x)).sort()
                  } else {
                    if (opts.rangeStart && isFullDate(opts.rangeStart) && opts.rangeStart < day) entry = makeEntry(opts.rangeStart, day)
                    values[dateProp.id] = list.some((x) => entryTouches(x, day)) ? list : [...list, entry].sort()
                  }
                } else values[dateProp.id] = day
                changed = true
              }
              const durumProp = resolveRole(board, 'durum')
              // Bütün bölümler bittiği için sunucu diziyi İzlendi yaptıysa üstüne "İzleniyor" yazılmasın.
              // Sezon Finali / Final zaten izlendi sayılır; üstüne İzlendi yazılmaz (v1.24)
              const keepDone = opts.status === 'izlendi' && durumProp && isWatchedStatus(board, values[durumProp.id])
              if (opts.status && durumProp && !keepDone && !(autoWatched && opts.status === 'izleniyor')) {
                const statusId = resolveStatusOption(board, opts.status)
                if (statusId) {
                  values[durumProp.id] = statusId
                  changed = true
                }
              }
              if (changed) await saveRow({ values, createdAt: fresh.createdAt, updatedAt: Date.now() }, fresh.id)
            } catch (e) {
              if (prevEps) await api.saveRowWatched(row.id, prevEps).catch(() => {})
              await api.getWatched().then(setWatched).catch(() => {})
              notifyDataChanged(board.id)
              notify(e instanceof Error && e.message ? e.message : tt('Eklenemedi, tekrar dene.'), 'danger')
              throw e
            }
            setWatched(await api.getWatched().catch(() => watched))
            notifyDataChanged(board.id)
            const tp = board.properties.find((p) => p.id === board.titlePropertyId)
            const name = tp ? titleText(tp, row.values[tp.id]) : tt('Kayıt')
            notify(tt('"{0}"{1} {2} tarihine eklendi.', name, eps.length ? tt(' ({0} bölüm)', eps.length) : '', dateOnly(day)))
          }}
          onRemove={async (ev) => {
            const day = ev.date
            const tp = board.properties.find((p) => p.id === board.titlePropertyId)
            const name = tp ? titleText(tp, ev.row.values[tp.id]) : tt('Kayıt')
            const ok = await confirm({
              message: tt('"{0}" {1} tarihinden kaldırılsın mı?{2}{3} Kaydın kendisi silinmez.', name, dateOnly(day), ev.part === 'start' ? tt(' Bu izleme {0} tarihine kadar sürüyordu, tamamı kalkar.', dayLabel(parseEntry(ev.entry!).end!).split(',')[0]) : ev.part === 'end' ? tt(' Sadece bitiş günü kalkar, başladığın gün kalır.') : '', ev.episodeCount ? tt(' O gün işaretlediğin {0} bölümün işareti de kalkar.', ev.episodeCount) : ''),
              confirmLabel: tt('Kaldır'),
            })
            if (!ok) return
            // v1.28: ekleme gibi kaldırma da yarıda kalırsa bölüm işaretleri geri yazılır, kırmızı uyarı çıkar.
            let prevEps: Record<string, string[]> | null = null
            try {
              // O günün bölüm işaretleri
              if (ev.episodeCount) {
                const current = (await api.getWatched())[ev.row.id] ?? {}
                prevEps = current
                const next: Record<string, string[]> = {}
                for (const [k, ds] of Object.entries(current)) {
                  const left = (ds ?? []).filter((d) => d !== day)
                  if (left.length) next[k] = left
                }
                await api.saveRowWatched(ev.row.id, next)
              }
              // İzleme tarihinden o günü bir kez çıkar
              if (ev.kind === 'watch') {
                const dateProp = resolveRole(board, 'izlemeTarihi')
                const fresh = (await api.getRows(board.id)).find((r) => r.id === ev.row.id) ?? ev.row
                if (dateProp) {
                  const values = { ...fresh.values }
                  const v = values[dateProp.id]
                  if (Array.isArray(v)) {
                    const list = [...(v as string[])]
                    const target = ev.entry ?? day
                    const i = list.indexOf(target)
                    // Aralığın bitiş gününden kaldırılırsa sadece bitiş gider (başladığın gün kalır);
                    // başlangıç gününden ya da tek günden kaldırılırsa o izlemenin tamamı gider.
                    if (i >= 0 && ev.part === 'end') list[i] = parseEntry(target).start
                    else if (i >= 0) list.splice(i, 1)
                    values[dateProp.id] = list
                  } else if (v === day) values[dateProp.id] = dateProp.type === 'multidate' ? [] : ''
                  await saveRow({ values, createdAt: fresh.createdAt, updatedAt: Date.now() }, fresh.id)
                }
              }
            } catch (e) {
              if (prevEps) await api.saveRowWatched(ev.row.id, prevEps).catch(() => {})
              await api.getWatched().then(setWatched).catch(() => {})
              notifyDataChanged(board.id)
              notify(e instanceof Error && e.message ? e.message : tt('Kaldırılamadı, tekrar dene.'), 'danger')
              return
            }
            setWatched(await api.getWatched().catch(() => watched))
            notifyDataChanged(board.id)
            notify(tt('"{0}" bu günden kaldırıldı.', name))
          }}
        />
      )}
      {detailRow && (
        <RowDetailModal
          board={board}
          row={detailRow}
          editable
          onClose={() => {
            setDetailRow(null)
            // Detayda bölüm işaretlendiyse ya da tekrar izleme eklendiyse takvim de güncellensin.
            Promise.resolve()
              .then(() => api.getWatched())
              .then(setWatched)
              .catch(() => {})
            notifyDataChanged(board.id)
          }}
        />
      )}
    </div>
  )
}

// ---- Ortak parçalar --------------------------------------------------------------------------

function rowLook(board: Board) {
  const titleProp = board.properties.find((p) => p.id === board.titlePropertyId)
  const posterProp = resolveRole(board, 'poster')
  const bannerProp = resolveRole(board, 'banner')
  const kategoriProp = resolveRole(board, 'kategori')
  const sureProp = resolveRole(board, 'sure')
  return {
    title: (row: Row) => (titleProp ? titleText(titleProp, row.values[titleProp.id]) : '') || tt('İsimsiz'),
    poster: (row: Row) =>
      ((posterProp && (row.values[posterProp.id] as string)) || (bannerProp && (row.values[bannerProp.id] as string)) || '') as string,
    banner: (row: Row) => ((bannerProp && (row.values[bannerProp.id] as string)) || '') as string,
    kategori: (row: Row) => (kategoriProp ? kategoriProp.options?.find((o) => o.id === row.values[kategoriProp.id])?.label ?? '' : ''),
    minutes: (row: Row) => (sureProp && typeof row.values[sureProp.id] === 'number' ? (row.values[sureProp.id] as number) : 0),
  }
}

function EventItem({ ev, look, onClick, big = false }: { ev: CalEvent; look: ReturnType<typeof rowLook>; onClick: () => void; big?: boolean }) {
  const future = ev.kind === 'upcoming' || ev.kind === 'release'
  const poster = look.poster(ev.row)
  const sub = ev.sub || look.kategori(ev.row)
  return (
    <button
      onClick={onClick}
      title={`${look.title(ev.row)}${sub ? ' — ' + sub : ''}`}
      className={`w-full flex items-center gap-2 rounded-lg text-left transition min-w-0 ${big ? 'p-2' : 'p-1'} ${
        future
          ? 'border border-dashed border-neutral-700 hover:border-[#00c0fa]/60 opacity-75 hover:opacity-100'
          : 'bg-neutral-800/60 hover:bg-neutral-800 border border-transparent hover:border-neutral-600'
      }`}
    >
      <span className={`relative shrink-0 rounded overflow-hidden bg-neutral-800 ${big ? 'h-16 w-11' : 'h-9 w-6'}`}>
        {poster && <img src={poster} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-medium text-neutral-100 ${big ? 'text-sm' : 'text-[11px] leading-tight'}`}>{look.title(ev.row)}</span>
        {sub && (
          <span
            className={`block truncate ${big ? 'text-xs mt-0.5' : 'text-[10px] leading-tight'} ${
              ev.rewatch ? 'text-amber-400' : future ? 'text-[#7fdcff]' : ev.finished ? 'text-emerald-400' : 'text-neutral-500'
            }`}
          >
            {ev.rewatch && <Icon name="repeat" className="h-[1em] w-[1em] mr-0.5 align-[-0.125em]" />}
            {sub}
          </span>
        )}
      </span>
    </button>
  )
}

// ---- Ay görünümü -----------------------------------------------------------------------------

function MonthView({
  board,
  year,
  month,
  today,
  byDay,
  onPrev,
  onNext,
  onToday,
  onOpenDay,
  onOpenRow,
}: {
  board: Board
  year: number
  month: number
  today: string
  byDay: Map<string, CalEvent[]>
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  onOpenDay: (d: string) => void
  onOpenRow: (r: Row) => void
}) {
  const look = rowLook(board)
  // Kullanıcı "takvimde üstte yazan izlemelere tıklayınca ilgili içerikleri açsın" dedi: özet kutucuğuna
  // tıklayınca o sayının içindekiler (ör. bu ay izlenen filmler) liste olarak açılır, birine tıklayınca detayı.
  const [list, setList] = useState<{ title: string; events: CalEvent[] } | null>(null)
  // Vizyona girecek filmler (TMDB) — açık/kapalı tercihi hatırlanır
  const [showReleases, setShowReleases] = useState(() => localStorage.getItem('argus_takvim_vizyon') === '1')
  const [releases, setReleases] = useState<ReleaseCard[]>([])
  const [preview, setPreview] = useState<ReleaseCard | null>(null)
  const first = new Date(year, month, 1)
  const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7))
  const last = new Date(year, month + 1, 0)
  const end = new Date(year, month + 1, 0 + ((7 - last.getDay()) % 7))
  const days: string[] = []
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) days.push(ymd(d))
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`

  // Ay özeti (sadece bu ayın geçmiş kayıtları)
  const monthEvents = [...byDay.entries()].filter(([d]) => d.startsWith(monthPrefix)).flatMap(([, l]) => l)
  const past = monthEvents.filter((e) => e.kind === 'watch' || e.kind === 'episodes')
  const isSeries = (r: Row) => /dizi/i.test(look.kategori(r))
  // Aralıklı izlemelerde (başladın → bitirdin) sadece bitiş günü sayılır, film iki kez sayılmasın.
  const films = past.filter((e) => e.kind === 'watch' && e.part !== 'start' && !isSeries(e.row))
  const episodeCount = past.reduce((n, e) => n + (e.episodeCount ?? 0), 0)
  const finishedSeries = past.filter((e) => e.kind === 'watch' && e.part !== 'start' && isSeries(e.row)).length
  const filmMinutes = films.reduce((n, e) => n + look.minutes(e.row), 0)
  const activeDays = new Set(past.map((e) => e.date)).size
  const upcoming = monthEvents.filter((e) => e.kind === 'upcoming' || e.kind === 'release').length

  const finishedList = past.filter((e) => e.kind === 'watch' && e.part !== 'start' && isSeries(e.row))
  const episodeList = past.filter((e) => (e.episodeCount ?? 0) > 0)
  const upcomingList = monthEvents.filter((e) => e.kind === 'upcoming' || e.kind === 'release')
  const byDate = (a: CalEvent, b: CalEvent) => a.date.localeCompare(b.date)

  const gridFrom = days[0]
  const gridTo = days[days.length - 1]
  useEffect(() => {
    localStorage.setItem('argus_takvim_vizyon', showReleases ? '1' : '0')
    if (!showReleases) return
    let alive = true
    api
      .getReleases(board.id, gridFrom, gridTo)
      // Arşivindekiler zaten (İzlenecek'se) "Vizyona giriyor" olarak görünüyor — iki kez çıkmasın
      .then((d) => alive && setReleases(d.items.filter((c) => !c.inArchive)))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [showReleases, board.id, gridFrom, gridTo])
  const releasesByDay = new Map<string, ReleaseCard[]>()
  if (showReleases) for (const c of releases) releasesByDay.set(c.releaseDate, [...(releasesByDay.get(c.releaseDate) ?? []), c])

  // Gün başına aç/kapa: vizyon kartları önce tek küçük satır ("4 vizyon"), tıklayınca açılır (v1.23.3, öneri T1)
  const [openReleaseDays, setOpenReleaseDays] = useState<Set<string>>(new Set())
  // Ayın ısı şeridi (öneri T2): o gün kaç şey izledin (film/dizi bitirme + bölüm günleri)
  const monthDays = days.filter((d) => d.startsWith(monthPrefix))
  const heat = monthDays.map((d) => (byDay.get(d) ?? []).filter((e) => (e.kind === 'watch' && e.part !== 'start') || e.kind === 'episodes').length)
  const heatMax = Math.max(1, ...heat)
  const busiest = heat.indexOf(Math.max(...heat))

  const agendaDays = days.filter((d) => d.startsWith(monthPrefix) && ((byDay.get(d)?.length ?? 0) > 0 || releasesByDay.has(d)))

  // Ayı paylaş (v1.25): hikâye boyunda (1080×1920) PNG — ayın adı, sayılar, ayın öne çıkan afişleri, ARGUS yazısı
  const { notify } = useToast()
  const [sharing, setSharing] = useState(false)
  async function shareMonth() {
    if (sharing) return
    setSharing(true)
    try {
      // Afişler: önce filmler ve bitirilen diziler (izleme sırasıyla), sonra en çok bölüm izlenen diziler
      const seen = new Set<string>()
      const picks: { src: string; title: string }[] = []
      const add = (r: Row) => {
        if (seen.has(r.id) || picks.length >= 6) return
        seen.add(r.id)
        const src = look.poster(r)
        if (src) picks.push({ src, title: look.title(r) })
      }
      for (const e of [...films, ...finishedList].sort(byDate)) add(e.row)
      const epsByRow = new Map<string, { row: Row; n: number }>()
      for (const e of episodeList) epsByRow.set(e.row.id, { row: e.row, n: (epsByRow.get(e.row.id)?.n ?? 0) + (e.episodeCount ?? 0) })
      for (const x of [...epsByRow.values()].sort((a, b) => b.n - a.n)) add(x.row)
      const stats = [
        { value: String(films.length), label: tt('film') },
        { value: String(episodeCount), label: tt('bölüm') },
        { value: String(activeDays), label: tt('gün izleme') },
        filmMinutes > 0 ? { value: String(Math.round(filmMinutes / 60)), label: tt('saat film') } : { value: String(finishedSeries), label: tt('dizi bitirdin') },
      ]
      const title = `${TR_MONTHS[month]} ${year}`
      const ok = await drawAndDownload((withImages) => drawMonthCard({ title, stats, posters: picks }, withImages), `ARGUS ${title}.png`)
      notify(ok ? tt('Görsel indirildi — İndirilenler klasörüne bakabilirsin.') : tt('Görsel oluşturulamadı.'), ok ? 'success' : 'danger')
    } catch {
      notify(tt('Görsel oluşturulamadı.'), 'danger')
    } finally {
      setSharing(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={`${MOBILE ? 'hidden' : 'flex'} items-center gap-2`}>
          <button onClick={onPrev} aria-label={tt('Önceki ay')} className="h-9 w-9 flex items-center justify-center rounded-lg border border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-neutral-50 transition">
            <Icon name="chevronLeft" className="h-4 w-4" />
          </button>
          <h2 className="text-xl sm:text-2xl font-semibold text-neutral-50 min-w-[10rem] text-center">
            {TR_MONTHS[month]} {year}
          </h2>
          <button onClick={onNext} aria-label={tt('Sonraki ay')} className="h-9 w-9 flex items-center justify-center rounded-lg border border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-neutral-50 transition">
            <Icon name="chevronRight" className="h-4 w-4" />
          </button>
          {!today.startsWith(monthPrefix) && (
            <button onClick={onToday} className="ml-1 text-sm text-[#00c0fa] hover:underline">
              {tt('Bugün')}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <SummaryPill value={films.length} label={tt('film')} onClick={() => setList({ title: tt('Bu ay izlediğin filmler'), events: [...films].sort(byDate) })} />
          <SummaryPill value={episodeCount} label={tt('bölüm')} onClick={() => setList({ title: tt('Bu ay izlediğin bölümler'), events: [...episodeList].sort(byDate) })} />
          {finishedSeries > 0 && (
            <SummaryPill value={finishedSeries} label={tt('dizi bitirdin')} onClick={() => setList({ title: tt('Bu ay bitirdiğin diziler'), events: [...finishedList].sort(byDate) })} />
          )}
          {filmMinutes > 0 && (
            <SummaryPill value={Math.round(filmMinutes / 60)} label={tt('saat film')} onClick={() => setList({ title: tt('Bu ay izlediğin filmler'), events: [...films].sort(byDate) })} />
          )}
          <SummaryPill value={activeDays} label={tt('gün izleme')} onClick={() => setList({ title: tt('Bu ay izlediklerin'), events: [...past].filter((e) => e.part !== 'start').sort(byDate) })} />
          {upcoming > 0 && <SummaryPill value={upcoming} label={tt('yaklaşan')} accent onClick={() => setList({ title: tt('Bu ay yaklaşanlar'), events: [...upcomingList].sort(byDate) })} />}
          <button
            onClick={() => setShowReleases((v) => !v)}
            title={tt('Bu ay vizyona girecek popüler filmleri takvimde göster')}
            className={`rounded-full border px-3 py-1.5 transition ${
              showReleases ? 'border-amber-400/60 bg-amber-400/10 text-amber-300' : 'border-neutral-800 bg-neutral-900/60 text-neutral-400 hover:border-neutral-600 hover:text-neutral-200'
            }`}
          >
            <Icon name="clapper" className="h-3.5 w-3.5" /> {tt('Vizyondakiler')}
          </button>
          {past.length > 0 && (
            <button
              onClick={() => void shareMonth()}
              disabled={sharing}
              title={tt('Bu ayın özetini hikâye boyunda bir görsel olarak indir')}
              className="rounded-full border border-neutral-800 bg-neutral-900/60 px-3 py-1.5 text-neutral-400 hover:border-[#00c0fa]/60 hover:text-[#7fdcff] transition disabled:opacity-50"
            >
              {sharing ? tt('Hazırlanıyor...') : tt('Ayı paylaş')}
            </button>
          )}
        </div>
      </div>

      {/* Ayın ısı şeridi: her gün bir kare, ne kadar çok izlediysen o kadar parlak (tıklayınca o gün açılır) */}
      {!MOBILE && (
        <div className="hidden md:block">
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${monthDays.length}, minmax(0,1fr))` }}>
            {monthDays.map((d, i) => {
              const v = heat[i]
              const lvl = v === 0 ? 0 : Math.min(4, Math.ceil((v / heatMax) * 4))
              const bg = ['bg-neutral-900', 'bg-[#0b3a6e]', 'bg-[#0b5ac0]', 'bg-[#0a85e8]', 'bg-[#00c0fa] shadow-[0_0_10px_rgba(0,192,250,.55)]'][lvl]
              return (
                <button
                  key={d}
                  onClick={() => onOpenDay(d)}
                  title={`${dayLabel(d)} · ${v ? tt('{0} izleme', v) : tt('izleme yok')}`}
                  className={`h-5 rounded-[4px] transition hover:ring-1 hover:ring-neutral-400 ${bg} ${d === today ? 'ring-2 ring-white ring-offset-1 ring-offset-neutral-950' : ''} ${d > today ? 'opacity-40' : ''}`}
                />
              )
            })}
          </div>
          <div className="flex justify-between text-[10px] text-neutral-600 mt-1">
            <span>1</span>
            {heat[busiest] > 0 && <span className="text-neutral-500">{tt('en yoğun gün: {0} · {1} izleme', dayLabel(monthDays[busiest]), heat[busiest])}</span>}
            <span>{monthDays.length}</span>
          </div>
        </div>
      )}

      {/* Masaüstü: Notion gibi ızgara — günün kutusu içindekilere göre uzuyor */}
      <div className="hidden md:block rounded-2xl border border-neutral-800 overflow-hidden">
        <div className="grid grid-cols-7 bg-neutral-900/80 border-b border-neutral-800">
          {TR_DAYS.map((d) => (
            <div key={d} className={`px-2 py-2 text-xs font-medium ${TR_DAYS.indexOf(d) >= 5 ? 'text-[#7d8ea3]' : 'text-neutral-500'}`}>
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d, i) => {
            const inMonth = d.startsWith(monthPrefix)
            const list = byDay.get(d) ?? []
            const isToday = d === today
            const weekend = i % 7 >= 5
            const future = d > today
            // Günde tek bir izleme varsa görselli büyük kart: o günün kahramanı (v1.23.3, öneri T1)
            const solo = list.length === 1 && list[0].kind === 'watch' && !future && look.banner(list[0].row) ? list[0] : null
            const rel = inMonth ? (releasesByDay.get(d) ?? []) : []
            const relOpen = openReleaseDays.has(d)
            return (
              <div
                key={d}
                className={`group min-h-[7.5rem] p-1.5 border-neutral-800 ${i % 7 !== 6 ? 'border-r' : ''} ${i < days.length - 7 ? 'border-b' : ''} ${
                  isToday
                    ? 'bg-gradient-to-b from-[#00c0fa]/10 to-transparent shadow-[inset_0_2px_0_#00c0fa]'
                    : !inMonth
                      ? 'bg-neutral-950/70'
                      : weekend
                        ? 'bg-sky-500/[0.025]'
                        : 'bg-neutral-950/30'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <button
                    onClick={() => onOpenDay(d)}
                    className={`h-6 min-w-6 px-1.5 rounded-full text-xs tabular-nums transition ${
                      isToday ? 'bg-[#00c0fa] text-white font-semibold' : inMonth ? 'text-neutral-300 hover:bg-neutral-800' : 'text-neutral-600 hover:bg-neutral-800'
                    }`}
                  >
                    {parseYmd(d).getDate()}
                  </button>
                  <button
                    onClick={() => onOpenDay(d)}
                    title={tt('Bu güne ekle / günü aç')}
                    className="opacity-0 group-hover:opacity-100 h-6 w-6 rounded-md text-neutral-500 hover:text-neutral-50 hover:bg-neutral-800 transition"
                  >
                    +
                  </button>
                </div>
                <div className={`space-y-1 ${inMonth ? (future ? 'opacity-70' : '') : 'opacity-50'}`}>
                  {solo ? (
                    <button
                      onClick={() => onOpenRow(solo.row)}
                      title={look.title(solo.row)}
                      className="block w-full overflow-hidden rounded-lg bg-neutral-800/60 text-left transition hover:ring-1 hover:ring-neutral-500"
                    >
                      <span className="block aspect-video bg-neutral-800">
                        <img src={look.banner(solo.row)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      </span>
                      <span className="block px-1.5 py-1">
                        <span className="block truncate text-[11px] font-semibold text-neutral-100">{look.title(solo.row)}</span>
                        {(solo.sub || look.kategori(solo.row)) && (
                          <span className={`block truncate text-[10px] ${solo.rewatch ? 'text-amber-400' : solo.finished ? 'text-emerald-400' : 'text-neutral-500'}`}>
                            {solo.rewatch && <Icon name="repeat" className="h-[1em] w-[1em] mr-0.5 align-[-0.125em]" />}
                            {solo.sub || look.kategori(solo.row)}
                          </span>
                        )}
                      </span>
                    </button>
                  ) : (
                    list.map((ev) => <EventItem key={ev.key} ev={ev} look={look} onClick={() => onOpenRow(ev.row)} />)
                  )}
                  {rel.length > 0 &&
                    (rel.length === 1 || relOpen ? (
                      rel.map((c) => <ReleaseItem key={c.tmdbId} card={c} onClick={() => setPreview(c)} />)
                    ) : (
                      // Vizyona girenler tek satırda: üst üste binmiş minik afişler + sayı; tıklayınca açılır
                      <button
                        onClick={() => setOpenReleaseDays((s) => new Set(s).add(d))}
                        title={rel.map((c) => c.title).join(', ')}
                        className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-[10.5px] text-amber-300/90 hover:bg-amber-400/10 transition"
                      >
                        <span className="flex shrink-0">
                          {rel.slice(0, 4).map((c, k) => (
                            <span key={c.tmdbId} className="h-6 w-4 overflow-hidden rounded-[3px] bg-neutral-800 ring-[1.5px] ring-neutral-950" style={{ marginLeft: k ? -6 : 0 }}>
                              {c.poster && <img src={c.poster} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
                            </span>
                          ))}
                        </span>
                        <Icon name="clapper" className="h-3 w-3 shrink-0" />
                        {tt('{0} vizyon', rel.length)}
                      </button>
                    ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {MOBILE ? (
        <MobileMonth
          board={board}
          year={year}
          month={month}
          today={today}
          byDay={byDay}
          releasesByDay={new Map([...releasesByDay].map(([d, cs]) => [d, cs.map((c) => ({ tmdbId: c.tmdbId, title: c.title, image: c.backdrop ?? c.poster, releaseDate: c.releaseDate }))]))}
          onPrev={onPrev}
          onNext={onNext}
          onToday={onToday}
          onOpenDay={onOpenDay}
          onOpenRow={onOpenRow}
          onOpenRelease={(c) => setPreview(releases.find((r) => r.tmdbId === c.tmdbId) ?? null)}
        />
      ) : (
      // Dar tarayıcı penceresi: gün gün liste
      <div className="md:hidden space-y-3">
        {agendaDays.length === 0 && <p className="text-sm text-neutral-500 text-center py-8">{tt('Bu ay için kayıt yok.')}</p>}
        {agendaDays.map((d) => (
          <div key={d} className="rounded-2xl border border-neutral-800 bg-neutral-900/40 p-3">
            <button onClick={() => onOpenDay(d)} className={`text-sm font-semibold mb-2 ${d === today ? 'text-[#00c0fa]' : 'text-neutral-200'}`}>
              {dayLabel(d)}
            </button>
            <div className="space-y-1.5">
              {(byDay.get(d) ?? []).map((ev) => (
                <EventItem key={ev.key} ev={ev} look={look} onClick={() => onOpenRow(ev.row)} big />
              ))}
              {releasesByDay.get(d)?.map((c) => <ReleaseItem key={c.tmdbId} card={c} onClick={() => setPreview(c)} big />)}
            </div>
          </div>
        ))}
      </div>

      )}

      {/* Kullanıcı "bitirdin sadece dizide mi, filmde de varsa onu da yaz" dedi — işaretlerin hepsi film ve dizide ortak */}
      <div className={`${MOBILE ? 'hidden' : 'grid'} text-xs text-neutral-500 rounded-xl border border-neutral-800 bg-neutral-900/40 px-4 py-3 gap-1.5 sm:grid-cols-2`}>
        <span>
          <span className="text-neutral-300">{tt('Başladın')}</span> / <span className="text-emerald-400">{tt('Bitirdin')}</span>{tt(': bir filmi ya da diziyi birkaç günde izlediysen (izleme tarihi "başladım → bitirdim" aralığıysa) başladığın ve bitirdiğin gün.')}
        </span>
        <span>
          <span className="text-emerald-400">{tt('· bitirdin')}</span>{' '}{tt('(bölümlerin yanında): o gün son bölümleri izleyip diziyi bitirdin.')}
        </span>
        <span>
          <span className="text-amber-400 inline-flex items-center gap-1"><Icon name="repeat" className="h-3 w-3" />{tt('Tekrar izledin')}</span>{tt(': daha önce izlediğin bir filmi yeniden izlediğin gün.')}
        </span>
        <span>
          <span className="inline-block h-2.5 w-5 align-middle rounded border border-dashed border-neutral-600 mr-1" />
          {tt('Kesik çizgili: yaklaşan — yeni bölüm ya da vizyon tarihi.')}
        </span>
        {showReleases && (
          <span>
            <span className="inline-block h-2.5 w-5 align-middle rounded border border-dashed border-amber-400/60 mr-1" />
            {tt('Sarı: bu ay vizyona giren, arşivinde olmayan popüler filmler (TMDB). Tıklayınca fragmanı ve ekleme seçenekleri açılır.')}
          </span>
        )}
        <span className="sm:col-span-2 text-neutral-600">{tt('Bir güne izlediğin bir şeyi eklemek için günün numarasına tıkla.')}</span>
      </div>

      {list && (
        <SummaryListModal
          title={list.title}
          events={list.events}
          look={look}
          onClose={() => setList(null)}
          onOpenRow={(r) => {
            setList(null)
            onOpenRow(r)
          }}
        />
      )}
      {preview && (
        <TmdbPreviewModal
          boardId={board.id}
          card={preview}
          onClose={() => setPreview(null)}
          onAdded={() => setReleases((rs) => rs.filter((c) => c.tmdbId !== preview.tmdbId))}
        />
      )}
    </div>
  )
}

function SummaryPill({ value, label, accent = false, onClick }: { value: number; label: string; accent?: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={!onClick || value === 0}
      className={`rounded-full border px-3 py-1.5 transition enabled:hover:border-neutral-500 enabled:cursor-pointer disabled:cursor-default ${
        accent ? 'border-[#00c0fa]/40 bg-[#00c0fa]/10 text-[#7fdcff]' : 'border-neutral-800 bg-neutral-900/60 text-neutral-400'
      }`}
    >
      <span className={`font-semibold tabular-nums ${accent ? '' : 'text-neutral-100'}`}>{value}</span> {label}
    </button>
  )
}

type ReleaseCard = ArchiveCard & { releaseDate: string }

function ReleaseItem({ card, onClick, big = false }: { card: ReleaseCard; onClick: () => void; big?: boolean }) {
  // Arşivdeki kayıtlarla aynı dil: tarihi gelmediyse "Vizyona giriyor", geçtiyse "Vizyona girdi"
  const label = card.releaseDate > ymd(new Date()) ? tt('Vizyona giriyor') : tt('Vizyona girdi')
  return (
    <button
      onClick={onClick}
      title={`${card.title} — ${label}`}
      className={`w-full flex items-center gap-2 rounded-lg text-left transition min-w-0 border border-dashed border-amber-400/40 hover:border-amber-300 opacity-80 hover:opacity-100 ${big ? 'p-2' : 'p-1'}`}
    >
      <span className={`relative shrink-0 rounded overflow-hidden bg-neutral-800 ${big ? 'h-16 w-11' : 'h-9 w-6'}`}>
        {card.poster && <img src={card.poster} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-medium text-neutral-100 ${big ? 'text-sm' : 'text-[11px] leading-tight'}`}>{card.title}</span>
        <span className={`block truncate text-amber-300/90 ${big ? 'text-xs mt-0.5' : 'text-[10px] leading-tight'}`}><Icon name="clapper" className="h-[1em] w-[1em] mr-1" />{label}</span>
      </span>
    </button>
  )
}

// Özet kutucuğunun listesi: gün gün, her satır tıklanınca kaydın detayı açılır
function SummaryListModal({
  title,
  events,
  look,
  onClose,
  onOpenRow,
}: {
  title: string
  events: CalEvent[]
  look: ReturnType<typeof rowLook>
  onClose: () => void
  onOpenRow: (r: Row) => void
}) {
  useEscape(true, onClose)
  const groups: [string, CalEvent[]][] = []
  for (const ev of events) {
    const last = groups[groups.length - 1]
    if (last && last[0] === ev.date) last[1].push(ev)
    else groups.push([ev.date, [ev]])
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[80vh] flex flex-col rounded-2xl border border-neutral-800 bg-neutral-900 shadow-2xl shadow-black/60"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-neutral-800">
          <div>
            <h3 className="text-lg font-semibold text-neutral-50">{title}</h3>
            <p className="text-xs text-neutral-500">{tt('{0} kayıt · birine tıklayınca detayı açılır', events.length)}</p>
          </div>
          <ModalClose onClick={onClose} />
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {groups.map(([d, evs]) => (
            <div key={d}>
              <p className="text-xs font-medium text-neutral-500 mb-1.5">{dayLabel(d)}</p>
              <div className="space-y-1.5">
                {evs.map((ev) => (
                  <EventItem key={ev.key} ev={ev} look={look} onClick={() => onOpenRow(ev.row)} big />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ---- Yıl görünümü ----------------------------------------------------------------------------

function YearView({
  year,
  today,
  byDay,
  onYear,
  onPickDay,
  onToday,
  shelf,
}: {
  year: number
  today: string
  byDay: Map<string, CalEvent[]>
  // Ayların altında "günü bilinmeyenler" rafı (v1.26, A13)
  shelf?: React.ReactNode
  onYear: (y: number) => void
  onPickDay: (d: string) => void
  // Bu yıla (bugünün ayına) dön — ay görünümündeki "Bugün" gibi (kullanıcı "yıl görünümünde yok" dedi)
  onToday: () => void
}) {
  // Günün yoğunluğu: izlenen içerik + bölüm sayısı (yaklaşanlar sayılmaz).
  const weight = (d: string) =>
    (byDay.get(d) ?? []).reduce((n, e) => (e.kind === 'watch' && e.part !== 'start' ? n + 1 : e.kind === 'episodes' ? n + (e.episodeCount ?? 1) : n), 0)

  const yearDays: string[] = []
  for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) yearDays.push(ymd(d))
  const weights = new Map(yearDays.map((d) => [d, weight(d)]))
  const max = Math.max(1, ...weights.values())
  const active = yearDays.filter((d) => (weights.get(d) ?? 0) > 0)

  // En uzun seri (art arda izleme yapılan günler)
  let best = 0
  let bestEnd = ''
  let run = 0
  for (const d of yearDays) {
    if ((weights.get(d) ?? 0) > 0) {
      run++
      if (run > best) {
        best = run
        bestEnd = d
      }
    } else run = 0
  }
  // Bugüne kadarki güncel seri
  let current = 0
  for (let d = parseYmd(today); ; d.setDate(d.getDate() - 1)) {
    const k = ymd(d)
    if (weight(k) > 0) current++
    else if (k !== today) break
    if (current > 400) break
  }
  const busiest = active.reduce((a, d) => ((weights.get(d) ?? 0) > (weights.get(a) ?? 0) ? d : a), active[0] ?? '')
  const monthTotals = TR_MONTHS.map((_, m) => yearDays.filter((d) => parseYmd(d).getMonth() === m).reduce((n, d) => n + (weights.get(d) ?? 0), 0))
  const busiestMonth = monthTotals.indexOf(Math.max(...monthTotals))
  const total = monthTotals.reduce((a, b) => a + b, 0)

  const level = (w: number) => (w === 0 ? 0 : Math.min(4, Math.ceil((w / max) * 4)))
  const levelBg = ['bg-neutral-800/70', 'bg-[#00c0fa]/25', 'bg-[#00c0fa]/45', 'bg-[#00c0fa]/70', 'bg-[#00c0fa]']

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => onYear(year - 1)} aria-label={tt('Önceki yıl')} className="h-9 w-9 flex items-center justify-center rounded-lg border border-neutral-800 text-neutral-300 hover:border-neutral-600 transition">
            <Icon name="chevronLeft" className="h-4 w-4" />
          </button>
          <YearInput year={year} onYear={onYear} />
          <button onClick={() => onYear(year + 1)} aria-label={tt('Sonraki yıl')} className="h-9 w-9 flex items-center justify-center rounded-lg border border-neutral-800 text-neutral-300 hover:border-neutral-600 transition">
            <Icon name="chevronRight" className="h-4 w-4" />
          </button>
          {!today.startsWith(String(year)) && (
            <button onClick={onToday} className="ml-1 text-sm text-[#00c0fa] hover:underline">
              {tt('Bugün')}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <YearTile label={tt('İzleme yaptığın gün')} value={String(active.length)} />
        <YearTile label={tt('Toplam izleme')} value={String(total)} sub={tt('içerik + bölüm')} />
        <YearTile label={tt('En uzun seri')} value={best ? tt('{0} gün', best) : '—'} sub={best > 1 ? (getLang() === 'tr' ? `${withLocative(dayLabel(bestEnd).split(',')[0])} bitti` : tt('{0} bitti', fmtDate(parseYmd(bestEnd).getFullYear(), parseYmd(bestEnd).getMonth(), parseYmd(bestEnd).getDate()))) : undefined} />
        <YearTile label={tt('Şu anki seri')} value={current ? tt('{0} gün', current) : '—'} sub={current ? <span className="inline-flex items-center gap-1">{tt('devam ediyor')} <Icon name="flame" className="h-3.5 w-3.5 text-orange-400" /></span> : tt('bugün bir şey izle')} />
        <YearTile
          label={tt('En yoğun')}
          value={total ? TR_MONTHS[busiestMonth] : '—'}
          sub={busiest ? tt('en dolu gün: {0}', dateOnly(busiest)) : undefined}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {TR_MONTHS.map((name, m) => {
          const first = new Date(year, m, 1)
          const lead = (first.getDay() + 6) % 7
          const count = new Date(year, m + 1, 0).getDate()
          return (
            <div key={name} className="rounded-2xl border border-neutral-800 bg-neutral-900/40 p-3">
              <div className="flex items-baseline justify-between mb-2">
                <p className="text-sm font-semibold text-neutral-100">{name}</p>
                <p className="text-[11px] text-neutral-500 tabular-nums">{monthTotals[m] || ''}</p>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: lead }, (_, i) => (
                  <span key={`b${i}`} />
                ))}
                {Array.from({ length: count }, (_, i) => {
                  const d = ymd(new Date(year, m, i + 1))
                  const w = weights.get(d) ?? 0
                  return (
                    <button
                      key={d}
                      onClick={() => onPickDay(d)}
                      title={`${dayLabel(d)}${w ? tt(' — {0} izleme', w) : ''}`}
                      className={`aspect-square rounded-[4px] ${levelBg[level(w)]} ${d === today ? 'ring-2 ring-[#00c0fa] ring-offset-1 ring-offset-neutral-900' : ''} hover:ring-1 hover:ring-neutral-400 transition`}
                    />
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-neutral-500">
        {tt('Az')}
        {levelBg.map((c, i) => (
          <span key={i} className={`h-3 w-3 rounded-[3px] ${c}`} />
        ))}
        {tt('Çok · Bir güne tıklayınca o ayın takviminde açılır.')}
      </div>
      {shelf}
    </div>
  )
}

// ---- Günlük görünümü (Arayüz Önerileri 3 · K2, v1.27.2) --------------------------------------------
// Letterboxd'daki izleme günlüğü gibi: seçili yılın izlemeleri ay ay, en yeni üstte; her izleme bir satır (gün, afiş,
// ad, alt bilgi, puan yıldızları, tekrar izlemede dönen ok). Veri ay/yıl görünümüyle aynı (filtre dahil); dizilerde
// aynı gün aynı dizinin bölümleri zaten tek olay. Aralıklı izlemelerde sadece bitiş günü sayılır.
function Stars({ value }: { value: number }) {
  // 10 üzerinden ortalama → 5 yıldız, yarım yıldız hassasiyetiyle
  const v = Math.round(value) / 2
  const label = tt('{0} / 10', value.toFixed(1))
  return (
    <span className="flex items-center gap-px" title={label} aria-label={label}>
      {Array.from({ length: 5 }, (_, i) => {
        const fill = Math.max(0, Math.min(1, v - i))
        return (
          <span key={i} className="relative h-3.5 w-3.5">
            <Icon name="star" className="absolute inset-0 h-3.5 w-3.5 text-neutral-700" />
            {fill > 0 && (
              <span className="absolute inset-y-0 left-0 flex overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Icon name="star" className="h-3.5 w-3.5 text-amber-400" />
              </span>
            )}
          </span>
        )
      })}
    </span>
  )
}

function DiaryView({
  board,
  year,
  today,
  byDay,
  episodes,
  onYear,
  onToday,
  onOpenRow,
}: {
  board: Board
  year: number
  today: string
  byDay: Map<string, CalEvent[]>
  episodes: EpisodesMap
  onYear: (y: number) => void
  onToday: () => void
  onOpenRow: (row: Row) => void
}) {
  const look = rowLook(board)
  const puanProp = resolveRole(board, 'puan')
  const vizyonProp = resolveRole(board, 'vizyon')
  const series = (row: Row) => (episodes[row.id]?.length ?? 0) > 0 || isSeriesRow(board, row)
  const prefix = String(year)
  const days = [...byDay.keys()].filter((d) => d.startsWith(prefix) && d <= today).sort().reverse()
  const months = new Map<number, { date: string; ev: CalEvent }[]>()
  for (const d of days)
    for (const ev of byDay.get(d) ?? []) {
      if (!(ev.kind === 'episodes' || (ev.kind === 'watch' && ev.part !== 'start'))) continue
      const m = Number(d.slice(5, 7)) - 1
      const list = months.get(m) ?? []
      list.push({ date: d, ev })
      months.set(m, list)
    }

  function subtitle(ev: CalEvent) {
    const bits: string[] = []
    const kat = look.kategori(ev.row)
    if (kat) bits.push(kat)
    if (ev.kind === 'episodes') bits.push(ev.sub)
    else {
      const y = vizyonProp ? String(ev.row.values[vizyonProp.id] ?? '').slice(0, 4) : ''
      if (/^\d{4}$/.test(y)) bits.push(y)
      // Filmde "Bitirdin" gürültü; dizide "bitirdin" haberi kalır
      if (ev.sub && !ev.rewatch && series(ev.row)) bits.push(ev.sub)
    }
    return bits.join(' · ')
  }
  // Ay başlığındaki özet: "10 film · 11 bölüm" (bölümü olmayan dizi izlemeleri "dizi" olarak)
  function totals(list: { ev: CalEvent }[]) {
    let films = 0
    let eps = 0
    let other = 0
    for (const { ev } of list) {
      if (ev.episodeCount) eps += ev.episodeCount
      else if (ev.kind === 'watch' && !series(ev.row)) films++
      else other++
    }
    const out: string[] = []
    if (films) out.push(tt('{0} film', films))
    if (eps) out.push(tt('{0} bölüm', eps))
    if (other) out.push(tt('{0} dizi', other))
    return out.join(' · ')
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button onClick={() => onYear(year - 1)} aria-label={tt('Önceki yıl')} className="h-9 w-9 flex items-center justify-center rounded-lg border border-neutral-800 text-neutral-300 hover:border-neutral-600 transition">
          <Icon name="caret" className="h-3.5 w-3.5 rotate-180" />
        </button>
        <YearInput year={year} onYear={onYear} />
        <button onClick={() => onYear(year + 1)} aria-label={tt('Sonraki yıl')} className="h-9 w-9 flex items-center justify-center rounded-lg border border-neutral-800 text-neutral-300 hover:border-neutral-600 transition">
          <Icon name="caret" className="h-3.5 w-3.5" />
        </button>
        {!today.startsWith(prefix) && (
          <button onClick={onToday} className="ml-1 text-sm text-[#00c0fa] hover:underline">
            {tt('Bugün')}
          </button>
        )}
      </div>
      {months.size === 0 ? (
        <p className="rounded-2xl border border-neutral-800 bg-neutral-900/40 px-5 py-10 text-center text-sm text-neutral-500">{tt('{0} yılında günlüğe düşen bir izleme yok.', year)}</p>
      ) : (
        [...months.entries()].map(([m, list]) => (
          <section key={m} className="rounded-2xl border border-neutral-800 overflow-hidden">
            <header className="flex items-center justify-between gap-3 bg-neutral-900 px-4 py-3">
              <h2 className="text-[15px] font-extrabold text-neutral-50">
                {TR_MONTHS[m]} {year}
              </h2>
              <span className="text-xs font-semibold text-neutral-500 tabular-nums">{totals(list)}</span>
            </header>
            {list.map(({ date, ev }, i) => {
              const d = parseYmd(date)
              // Aynı günün ikinci satırında gün numarası tekrar yazılmaz
              const firstOfDay = i === 0 || list[i - 1].date !== date
              const avg = puanProp ? ratingAverage(ev.row.values[puanProp.id], puanProp) : null
              const poster = look.poster(ev.row)
              return (
                <button
                  key={ev.key}
                  onClick={() => onOpenRow(ev.row)}
                  className="w-full grid grid-cols-[44px_36px_1fr_auto] sm:grid-cols-[56px_40px_1fr_96px_28px] items-center gap-3 sm:gap-3.5 px-3 sm:px-4 py-2 border-t border-neutral-800/70 text-left hover:bg-neutral-900/70 transition"
                >
                  <span className={`text-center leading-none ${firstOfDay ? '' : 'invisible'}`}>
                    <b className="block text-2xl font-extrabold text-neutral-100 tabular-nums">{d.getDate()}</b>
                    <small className="text-[10px] uppercase tracking-wider text-neutral-500">{TR_DAYS[(d.getDay() + 6) % 7]}</small>
                  </span>
                  <span className="block w-9 sm:w-10 aspect-[2/3] rounded overflow-hidden bg-neutral-800">
                    {poster && <img src={poster} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-neutral-100">{look.title(ev.row)}</span>
                    <span className={`block truncate text-xs mt-0.5 ${ev.finished && series(ev.row) ? 'text-emerald-400' : 'text-neutral-500'}`}>{subtitle(ev)}</span>
                  </span>
                  <span className="hidden sm:flex">{avg !== null && <Stars value={avg} />}</span>
                  <span className="flex justify-end">
                    {ev.rewatch && (
                      <span title={tt('Tekrar izledin')} className="text-sky-300">
                        <Icon name="repeat" className="h-4 w-4" />
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </section>
        ))
      )}
    </div>
  )
}

// ---- Günü bilinmeyenler rafı (v1.26, A13) ------------------------------------------------------
// İzleme tarihi sadece yıl ("2019") ya da hiç bilinmiyor ("?") diye girilenler takvimde bir güne konamıyor; o yıl ne
// izlediğinin bir kısmı kayıp gibi duruyordu. Yıl görünümünün altında küçük afişlerle listelenir; birine tıklayınca
// gün verilebilir (o izleme o güne taşınır) ya da kaydın detayı açılır. "?" olanlar ayrı bir düğmeyle açılır.
type UndatedItem = { row: Row; entry: string; n: number }
function UndatedShelf({
  board,
  rows,
  year,
  today,
  onOpenRow,
  onSave,
}: {
  board: Board
  rows: Row[]
  year: number
  today: string
  onOpenRow: (row: Row) => void
  onSave: (row: Row, entry: string, day: string) => Promise<boolean>
}) {
  const [showUnknown, setShowUnknown] = useState(false)
  const [picked, setPicked] = useState<UndatedItem | null>(null)
  const [day, setDay] = useState('')
  const [busy, setBusy] = useState(false)
  const dateProp = resolveRole(board, 'izlemeTarihi')
  const posterProp = resolveRole(board, 'poster')
  const coverProp = board.properties.find((p) => p.id === board.coverPropertyId && p.type === 'image')
  const titleProp = board.properties.find((p) => p.id === board.titlePropertyId)
  const { inYear, unknown } = useMemo(() => {
    const inYear: UndatedItem[] = []
    const unknown: UndatedItem[] = []
    if (!dateProp) return { inYear, unknown }
    const y = String(year)
    for (const row of rows) {
      toEntries(row.values[dateProp.id]).forEach((e, n) => {
        if (isYearOnly(e) && e === y) inYear.push({ row, entry: e, n })
        else if (isUnknownDate(e)) unknown.push({ row, entry: e, n })
      })
    }
    return { inYear, unknown }
  }, [rows, dateProp, year])
  // Yıl değişince açık seçim kapansın; ?gun=… gibi #gunu-bilinmeyenler ile gelinince rafa kaydır
  useEffect(() => {
    setPicked(null)
    setShowUnknown(false)
  }, [year])
  useEffect(() => {
    if (window.location.hash !== '#gunu-bilinmeyenler') return
    // Bu yılda yıllık izleme yoksa ama tarihi hiç bilinmeyenler varsa doğrudan onlar açılsın
    if (inYear.length === 0 && unknown.length > 0) setShowUnknown(true)
    const t = setTimeout(() => document.getElementById('gunu-bilinmeyenler')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    return () => clearTimeout(t)
  }, [])

  if (!dateProp || (inYear.length === 0 && unknown.length === 0)) return null
  const list = showUnknown ? unknown : inYear
  const name = (r: Row) => (titleProp ? titleText(titleProp, r.values[titleProp.id]) : '')
  const img = (r: Row) => (posterProp && (r.values[posterProp.id] as string)) || (coverProp && (r.values[coverProp.id] as string)) || ''
  const yearStart = `${year}-01-01`
  const yearEnd = `${year}-12-31` < today ? `${year}-12-31` : today
  function pick(it: UndatedItem) {
    if (picked && picked.row.id === it.row.id && picked.n === it.n) return setPicked(null)
    setPicked(it)
    setDay('')
  }
  async function save() {
    if (!picked || !day || busy) return
    setBusy(true)
    const ok = await onSave(picked.row, picked.entry, day)
    setBusy(false)
    if (ok) setPicked(null)
  }

  return (
    <section id="gunu-bilinmeyenler" className="rounded-2xl border border-neutral-800 bg-neutral-900/40 p-4 scroll-mt-24">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
        <h3 className="text-sm font-semibold text-neutral-100">
          {showUnknown
            ? tt('Tarihi hiç bilinmeyen {0} izleme', unknown.length)
            : inYear.length
              ? tt('{0} yılında, günü bilinmeyen {1} izleme', year, inYear.length)
              : tt('{0} yılında günü bilinmeyen izleme yok', year)}
        </h3>
        {list.length > 0 && <span className="text-xs text-neutral-500">{tt('Birine tıkla, hatırlıyorsan gününü ver — takvime yerleşsin.')}</span>}
        <span className="flex-1" />
        {unknown.length > 0 && (
          <button
            onClick={() => {
              setShowUnknown((v) => !v)
              setPicked(null)
            }}
            className={`text-xs rounded-full border px-3 py-1 transition ${showUnknown ? 'border-[#00c0fa]/60 bg-[#00c0fa]/15 text-neutral-50' : 'border-neutral-700 text-neutral-400 hover:text-neutral-100'}`}
          >
            {showUnknown ? tt('{0} yılına dön', year) : tt('Yılı da bilinmeyenler ({0})', unknown.length)}
          </button>
        )}
      </div>
      {list.length > 0 && (
        <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
          {list.map((it) => {
            const on = picked?.row.id === it.row.id && picked.n === it.n
            const src = img(it.row)
            return (
              <button
                key={`${it.row.id}:${it.n}`}
                onClick={() => pick(it)}
                title={name(it.row)}
                className={`relative w-[72px] shrink-0 aspect-[2/3] rounded-lg overflow-hidden bg-neutral-800 transition ${on ? 'ring-2 ring-[#00c0fa] ring-offset-2 ring-offset-neutral-900' : 'hover:brightness-110'}`}
              >
                {src ? (
                  <img src={src} alt={name(it.row)} loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center p-1 text-center text-[10px] text-neutral-400">{name(it.row)}</span>
                )}
                <span className="absolute bottom-1 left-1 text-[9px] font-semibold bg-black/75 text-neutral-200 rounded px-1">{it.entry}</span>
              </button>
            )
          })}
        </div>
      )}
      {picked && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-950/60 p-2.5">
          <span className="min-w-0 flex-1 basis-40 text-sm text-neutral-100 truncate">{name(picked.row)}</span>
          <DateField
            value={day}
            min={picked.entry === '?' ? undefined : yearStart}
            max={picked.entry === '?' ? today : yearEnd}
            onChange={setDay}
            onEnter={save}
            ariaLabel={tt('İzlediğin gün')}
            className="w-40"
          />
          <button onClick={save} disabled={!day || busy} style={primaryButtonStyle} className={`text-sm px-3.5 py-1.5 rounded-lg disabled:opacity-50 ${PRIMARY_BUTTON}`}>
            {busy ? tt('Kaydediliyor…') : tt('Bu güne yerleştir')}
          </button>
          <button onClick={() => onOpenRow(picked.row)} className="text-sm px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-300 hover:border-neutral-500 transition">
            {tt('Detayı aç')}
          </button>
        </div>
      )}
    </section>
  )
}

function YearTile({ label, value, sub }: { label: string; value: string; sub?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-neutral-800 bg-neutral-900/50 px-4 py-3">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-xl font-semibold text-neutral-50 mt-0.5">{value}</p>
      {sub && <p className="text-[11px] text-neutral-500 mt-0.5 truncate">{sub}</p>}
    </div>
  )
}


// ---- Gün paneli (sağdan açılır) + takvimden ekleme / kaldırma ----------------------------------

type AddOptions = {
  episodes?: [number, number][]
  addDate: boolean
  status?: 'izleniyor' | 'izlendi'
  // Film: daha önce başlanan tek günlük izlemeyi bu güne kadar uzat ("dün başladım, bugün bitirdim")
  extendEntry?: string
  // Dizi bitirildiğinde: ilk izlenen bölümün günü → bu gün aralığı
  rangeStart?: string
}

function DayPanel({
  board,
  rows,
  date,
  today,
  events,
  episodes,
  watched,
  recent,
  onClose,
  onOpenRow,
  onAdd,
  onRemove,
}: {
  board: Board
  rows: Row[]
  date: string
  today: string
  events: CalEvent[]
  episodes: EpisodesMap
  watched: WatchedMap
  // Hızlı seçim için en son izlenenler
  recent: Row[]
  onClose: () => void
  onOpenRow: (r: Row) => void
  onAdd: (row: Row, opts: AddOptions) => Promise<void>
  onRemove: (ev: CalEvent) => Promise<void>
}) {
  const look = rowLook(board)
  const [q, setQ] = useState('')
  const [markStatus, setMarkStatus] = useState(true)
  const [busy, setBusy] = useState(false)
  // Dizi seçilince bölüm seçme adımı
  const [picked, setPicked] = useState<Row | null>(null)
  const [season, setSeason] = useState<number | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [finished, setFinished] = useState(false)

  const dateProp = resolveRole(board, 'izlemeTarihi')
  const hasDurum = Boolean(resolveRole(board, 'durum') && resolveStatusOption(board, 'izlendi'))
  const canAdd = date <= today
  const results = q.trim() ? rows.filter((r) => searchFold(look.title(r)).includes(searchFold(q.trim()))).slice(0, 8) : []
  const seasonsOf = (r: Row) => (episodes[r.id] ?? []).filter((s) => s.seasonNumber > 0 && s.episodes.length > 0)

  useEscape(true, () => {
    if (picked) setPicked(null)
    else onClose()
  })

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    try {
      await fn()
    } catch {
      // Hata uyarısı onAdd/onRemove içinde gösterildi; seçim ekranı açık kalır (v1.28)
    } finally {
      setBusy(false)
    }
  }

  // Film için: bu günden önceki son 30 gün içinde başlanmış (bitişi olmayan) bir izleme varsa
  // "yeni izleme mi, yoksa o gün başladığını bu gün mü bitirdin?" diye sorulur.
  function openStart(r: Row): string | null {
    if (!dateProp) return null
    const list = toEntries(r.values[dateProp.id])
    const limit = new Date(parseYmd(date).getTime() - 30 * 864e5)
    const cands = list.filter((x) => {
      const e = parseEntry(x)
      // v1.28: "2019" / "?" gibi günü bilinmeyenler aralık başı olamaz
      return !e.end && isFullDate(e.start) && e.start < date && parseYmd(e.start) >= limit
    })
    return cands.sort().pop() ?? null
  }
  const [filmChoice, setFilmChoice] = useState<{ row: Row; entry: string } | null>(null)

  function pick(r: Row) {
    const seasons = seasonsOf(r)
    if (seasons.length === 0) {
      // Film (ya da bölüm bilgisi olmayan kayıt): doğrudan izleme tarihi.
      if (!dateProp) return
      const open = openStart(r)
      if (open) {
        setFilmChoice({ row: r, entry: open })
        return
      }
      run(async () => {
        await onAdd(r, { addDate: true, status: markStatus && hasDurum ? 'izlendi' : undefined })
        setQ('')
      })
      return
    }
    setPicked(r)
    setSeason(seasons[0].seasonNumber)
    setChosen(new Set())
    setFinished(false)
  }

  // Arama/hızlı seçim satırının altındaki bilgi: filmde kaç kez ve en son ne zaman, dizide en son
  // izlenen bölüm. Daha önce izlenmiş olsa da yine eklenebilir (bir şeyi birkaç günde izlemek olur).
  function watchInfo(r: Row): string {
    const series = seasonsOf(r).length > 0
    if (series) {
      let last: { d: string; k: string } | null = null
      for (const [k, ds] of Object.entries(watched[r.id] ?? {})) for (const d of ds ?? []) if (!last || dateSortKey(d) > dateSortKey(last.d)) last = { d, k }
      if (!last) return tt('Dizi · henüz bölüm işaretlemedin')
      const [sn, en] = last.k.split('-')
      return tt('Dizi · en son {0} ({1})', `S${sn}${EP()}${en}`, shortDate(last.d))
    }
    const v = dateProp ? r.values[dateProp.id] : undefined
    const all = (Array.isArray(v) ? (v as string[]) : typeof v === 'string' && v ? [v] : []).filter(Boolean)
    const dates = all.filter(isFullDate).map(entryEnd).sort()
    if (all.length === 0) return tt('Henüz izlemedin')
    const onDay = toEntries(v).some((x) => entryTouches(x, date)) ? tt(' · bu gün zaten ekli') : ''
    const times = all.length === 1 ? tt('İzledin') : tt('{0} kez izledin', all.length)
    if (dates.length === 0) return tt('{0} (tarihi bilinmiyor){1}', times, onDay)
    return tt('{0}, en son {1}{2}', times, shortDate(dates[dates.length - 1]), onDay)
  }

  function rowButton(r: Row) {
    const series = seasonsOf(r).length > 0
    return (
      <button
        key={r.id}
        disabled={busy || (!series && !dateProp)}
        onClick={() => pick(r)}
        className="w-full flex items-center gap-2 rounded-lg p-1.5 hover:bg-neutral-800 text-left transition disabled:opacity-50"
      >
        <span className="h-10 w-7 rounded overflow-hidden bg-neutral-800 shrink-0">
          {look.poster(r) && <img src={look.poster(r)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm text-neutral-200 truncate">{look.title(r)}</span>
          <span className="block text-[11px] text-neutral-500 truncate">{watchInfo(r)}</span>
        </span>
        <span className="inline-flex items-center gap-0.5 text-xs text-[#00c0fa] shrink-0">
          {series ? (
            <>
              {tt('Bölüm seç')}
              <Icon name="chevronRight" className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              <Icon name="plus" className="h-3.5 w-3.5" />
              {tt('Ekle')}
            </>
          )}
        </span>
      </button>
    )
  }

  const pickedSeasons = picked ? seasonsOf(picked) : []
  const currentSeason = pickedSeasons.find((s) => s.seasonNumber === season)
  const epKey = (s: number, e: number) => `${s}-${e}`
  const toggleEp = (k: string) =>
    setChosen((prev) => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  const seasonKeys = currentSeason ? currentSeason.episodes.map((e) => epKey(currentSeason.seasonNumber, e.episodeNumber)) : []
  const allSeasonChosen = seasonKeys.length > 0 && seasonKeys.every((k) => chosen.has(k))

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={onClose}>
      <aside
        className="h-full w-full sm:w-[440px] bg-neutral-900 border-l border-neutral-800 overflow-y-auto p-5 space-y-5 animate-[argus-toast-in_.2s_ease-out]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-neutral-500">{date === today ? tt('Bugün') : date > today ? tt('İleride') : tt('Geçmiş')}</p>
            <h2 className="text-lg font-semibold text-neutral-50">{dayLabel(date)}</h2>
          </div>
          <ModalClose onClick={onClose} />
        </div>

        {events.length > 0 ? (
          <div className="space-y-1.5">
            {events.map((ev) => {
              const removable = ev.kind === 'watch' || ev.kind === 'episodes'
              return (
                <div key={ev.key} className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    <EventItem ev={ev} look={look} onClick={() => onOpenRow(ev.row)} big />
                  </div>
                  {removable && (
                    <button
                      disabled={busy}
                      onClick={() => run(() => onRemove(ev))}
                      title={tt('Bu günden kaldır')}
                      aria-label={tt('Bu günden kaldır')}
                      className="h-9 w-9 shrink-0 flex items-center justify-center rounded-lg border border-neutral-800 text-neutral-500 hover:text-rose-400 hover:border-rose-500/50 transition disabled:opacity-50"
                    >
                      <Icon name="trash" className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-neutral-500">{tt('Bu gün için bir şey yok.')}</p>
        )}

        {canAdd && filmChoice && (
          <div className="rounded-xl border border-[#00c0fa]/30 bg-neutral-950/40 p-3 space-y-2.5">
            <p className="text-sm text-neutral-100">
              {ttx('{0} — {1} tarihinde başlamışsın.', <span className="font-medium">{look.title(filmChoice.row)}</span>, shortDate(parseEntry(filmChoice.entry).start))}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await onAdd(filmChoice.row, { addDate: true, extendEntry: filmChoice.entry, status: markStatus && hasDurum ? 'izlendi' : undefined })
                    setFilmChoice(null)
                    setQ('')
                  })
                }
                style={primaryButtonStyle}
                className={`text-xs px-3 py-1.5 rounded-lg ${PRIMARY_BUTTON}`}
              >
                {ttx('Bu gün bitirdim ({0} → {1})', shortDate(parseEntry(filmChoice.entry).start), shortDate(date))}</button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await onAdd(filmChoice.row, { addDate: true, status: markStatus && hasDurum ? 'izlendi' : undefined })
                    setFilmChoice(null)
                    setQ('')
                  })
                }
                className="text-xs px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-300 hover:border-neutral-500"
              >
                {tt('Yeni bir izleme')}
              </button>
              <button onClick={() => setFilmChoice(null)} className="text-xs text-neutral-500 hover:text-neutral-200 px-2">
                {tt('Vazgeç')}
              </button>
            </div>
          </div>
        )}

        {canAdd && !picked && !filmChoice && (
          <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-3 space-y-2.5">
            <p className="text-sm font-medium text-neutral-100">{tt('Bu gün şunu izledim')}</p>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tt('Arşivinde ara...')}
              className="w-full rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-500"
            />
            {hasDurum && (
              <label className="flex items-center gap-2 text-xs text-neutral-400 cursor-pointer">
                <input type="checkbox" checked={markStatus} onChange={(e) => setMarkStatus(e.target.checked)} />
                {tt('Durumunu da güncelle (film: İzlendi · dizi: İzleniyor, bitirdiysen İzlendi)')}
              </label>
            )}
            {!q.trim() && recent.length > 0 && (
              <div>
                <p className="text-[11px] text-neutral-500 mb-1">{tt('Son izlediklerin — tek tıkla seç')}</p>
                <div className="space-y-1">{recent.map(rowButton)}</div>
              </div>
            )}
            {results.length > 0 && <div className="space-y-1">{results.map(rowButton)}</div>}
            {q.trim() && results.length === 0 && <p className="text-xs text-neutral-500">{tt('Arşivinde bulunamadı.')}</p>}
          </div>
        )}

        {canAdd && picked && (
          <div className="rounded-xl border border-[#00c0fa]/30 bg-neutral-950/40 p-3 space-y-3">
            <div className="flex items-center gap-2">
              <span className="h-12 w-8 rounded overflow-hidden bg-neutral-800 shrink-0">
                {look.poster(picked) && <img src={look.poster(picked)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-neutral-100 truncate">{look.title(picked)}</p>
                <p className="text-xs text-neutral-500">{tt('Bu gün hangi bölümleri izledin? Yeşil tikli olanları daha önce de izlemişsin, yine eklenebilir.')}</p>
              </div>
              <button onClick={() => setPicked(null)} className="inline-flex items-center gap-0.5 text-xs text-neutral-500 hover:text-neutral-100">
                <Icon name="chevronLeft" className="h-3.5 w-3.5" />
                {tt('Geri')}
              </button>
            </div>

            {/* Sezonlar alt satıra sarılır — tek satırda gizli kaydırma çubuğuyla 5. sezondan sonrası fareyle görülemiyordu */}
            <div className="flex flex-wrap gap-1.5">
              {pickedSeasons.map((s) => {
                const n = s.episodes.filter((e) => chosen.has(epKey(s.seasonNumber, e.episodeNumber))).length
                return (
                  <button
                    key={s.seasonNumber}
                    onClick={() => setSeason(s.seasonNumber)}
                    className={`shrink-0 text-xs rounded-full border px-3 py-1.5 transition ${
                      season === s.seasonNumber ? 'border-[#00c0fa] text-[#7fdcff] bg-[#00c0fa]/10' : 'border-neutral-700 text-neutral-400 hover:text-neutral-100'
                    }`}
                  >
                    {ttx('{0}. sezon{1}', s.seasonNumber, n ? ` · ${n}` : '')}
                  </button>
                )
              })}
            </div>

            {currentSeason && (
              <div>
                <button
                  onClick={() =>
                    setChosen((prev) => {
                      const next = new Set(prev)
                      for (const k of seasonKeys) {
                        if (allSeasonChosen) next.delete(k)
                        else next.add(k)
                      }
                      return next
                    })
                  }
                  className="text-xs text-[#00c0fa] hover:underline mb-1.5"
                >
                  {allSeasonChosen ? tt('Bu sezonun seçimini kaldır') : tt('Bu sezonun hepsini seç')}
                </button>
                <div className="max-h-64 overflow-y-auto space-y-0.5 pr-1">
                  {currentSeason.episodes.map((e) => {
                    const k = epKey(currentSeason.seasonNumber, e.episodeNumber)
                    const future = Boolean(e.airDate && e.airDate > date)
                    return (
                      <label
                        key={k}
                        className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm cursor-pointer hover:bg-neutral-800 ${future ? 'opacity-50' : ''}`}
                      >
                        <input type="checkbox" checked={chosen.has(k)} onChange={() => toggleEp(k)} />
                        <span className="text-neutral-500 tabular-nums w-8 shrink-0">{ttx('B{0}', e.episodeNumber)}</span>
                        <span className="text-neutral-200 truncate flex-1">{e.name}</span>
                        {future && <span className="text-[10px] text-neutral-500 shrink-0">{tt('henüz çıkmamıştı')}</span>}
                        {(() => {
                          const ds = sortDates(watched[picked!.id]?.[k] ?? [])
                          if (ds.length === 0) return null
                          const today0 = ds.includes(date)
                          return (
                            <span
                              className={`text-[10px] shrink-0 ${today0 ? 'text-[#7fdcff]' : 'text-emerald-400'}`}
                              title={tt('İzlediğin tarihler: {0}', ds.map(shortDate).join(', '))}
                            >
                              {today0 ? (
                                tt('bu gün işaretli')
                              ) : (
                                <span className="inline-flex items-center gap-0.5">
                                  <Icon name="check" className="h-2.5 w-2.5" />
                                  {`${shortDate(ds[ds.length - 1])}${ds.length > 1 ? ` +${ds.length - 1}` : ''}`}
                                </span>
                              )}
                            </span>
                          )
                        })()}
                      </label>
                    )
                  })}
                </div>
              </div>
            )}

            {dateProp && (
              <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                <input type="checkbox" checked={finished} onChange={(e) => setFinished(e.target.checked)} />
                {tt('Diziyi bu gün bitirdim (izleme tarihi olarak da eklensin)')}
              </label>
            )}

            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setPicked(null)} className="text-sm text-neutral-400 hover:text-neutral-100 px-3 py-1.5">
                {tt('Vazgeç')}
              </button>
              <button
                disabled={busy || (chosen.size === 0 && !finished)}
                onClick={() =>
                  run(async () => {
                    const eps = [...chosen].map((k) => k.split('-').map(Number) as [number, number])
                    // Diziyi bitirdiysen izleme tarihi "ilk izlediğin bölümün günü → bu gün" aralığı olur.
                    // v1.28: sadece tam günler sayılır; "2019" ya da "?" ile "2019/2026-12-12" gibi geçersiz
                    // aralık kuruluyordu. Tam gün yoksa aralık kurulmaz, sadece bu gün yazılır.
                    const firstSeen = Object.values(watched[picked.id] ?? {}).flat().filter((d) => d && isFullDate(d)).sort()[0]
                    await onAdd(picked, {
                      episodes: eps,
                      addDate: finished,
                      rangeStart: finished && firstSeen && firstSeen < date ? firstSeen : undefined,
                      status: markStatus && hasDurum ? (finished ? 'izlendi' : 'izleniyor') : undefined,
                    })
                    setPicked(null)
                    setQ('')
                  })
                }
                style={primaryButtonStyle}
                className={`text-sm px-4 py-1.5 rounded-lg ${PRIMARY_BUTTON}`}
              >
                {chosen.size ? tt('{0} bölümü ekle', chosen.size) : tt('Ekle')}
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  )
}
