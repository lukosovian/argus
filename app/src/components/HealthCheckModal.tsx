import { useCallback, useEffect, useRef, useState } from 'react'
import { notifyDataChanged } from '../lib/dataEvents'
import type { Board, PropertyDef, PropertyValue, Row } from '../types'
import { titleText } from '../types'
import { api } from '../lib/api'
import { BRAND_GRADIENT, PRIMARY_BUTTON, primaryButtonStyle } from '../lib/theme'
import Icon from './Icon'
import ModalClose from './ModalClose'
import LoadError from './LoadError'
import { HealthIcon } from './toolbarIcons'
import { resolveRole, resolveStatusOption, watchedStatusIds } from '../lib/roles'
import { formatEntry, toEntries, UNKNOWN_DATE } from '../lib/dateRange'
import { useToast } from '../hooks/useToast'
import UndatedSeriesSection from './UndatedSeriesSection'
import ArchiveVerifySection from './ArchiveVerifySection'
import { useEscape } from '../hooks/useEscape'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { tt, ttx } from '../lib/i18n'
import { useProfiles } from '../hooks/useProfiles'
import HealthFixDeck, { HealthRing, type FixIssue } from './HealthFixDeck'
import { MediaCleanupRow } from './settings/StorageCare'
import { MOBILE } from '../lib/mobile/ui'

const MAX_SHOWN = 40
const collator = new Intl.Collator('tr', { sensitivity: 'base', numeric: true })
const collate = (a: string, b: string) => collator.compare(a, b)

// Ayarlar/Yardım'daki gibi bir "?" değil, arşivin kendi içindeki sorunlu kayıtları TEK YERDE
// listeleyen bir panel — kullanıcı "sağlık kontrolü" önerisini onayladı: eksik kapak görseli,
// eksik görünen (poster/sinopsis/ülke/yönetmen/fragmandan biri boş) ve diskte artık var olmayan
// bir dosyaya işaret eden (elden silinmiş) görsel bağlantıları. İlk ikisi board+rows'tan saf
// istemci tarafında hesaplanabiliyor (BoardView zaten bunları TMDB toplu güncelleme için
// hesaplıyor, aynı listeler buraya prop olarak geliyor) — üçüncüsü sadece sunucu diski
// kontrol edebildiği için modal açılınca ayrı bir istek atılıyor.
export default function HealthCheckModal({
  board,
  rows,
  missingImageRows,
  incompleteRows: incompleteRowsAll,
  incompleteChecks,
  onIgnore,
  onIgnoreMany,
  onUnignore,
  onResetIgnored,
  onOpenRow,
  onMerge,
  onIgnoreDuplicate,
  onSetValues,
  onRematch,
  onIgnoreVerify,
  onClose,
}: {
  board: Board
  rows: Row[]
  missingImageRows: Row[]
  incompleteRows: Row[]
  // "Eksik görünen" sayılmak için kontrol edilen sütunlar (bkz. BoardView'daki
  // incompletenessChecks) — her kaydın yanında TAM OLARAK hangilerinin boş olduğunu
  // gösterebilmek için. Kullanıcı "bişeyi yok diyo ama nesi yok tam bilemiyorum" dedi.
  incompleteChecks: PropertyDef[]
  // "Bu kayıtta bu alan yok, bir daha sorma" — örn. TMDB'de hiç fragmanı olmayan filmler
  // listede sonsuza kadar "eksik" görünmesin diye (bkz. board.healthIgnore).
  onIgnore: (rowIds: string[], propertyId: string) => void
  // Toplu "sorma": her kaydın kendi eksik alanları (tek kayıtla, üst üste kaydetmede kaybolmasın)
  onIgnoreMany: (pairs: { rowId: string; propertyId: string }[]) => void
  // "Sorulmayanlar"dan geri alma: kullanıcı "bir daha gelmesin dediklerimi sonradan gelsin
  // diyebileyim" dedi — tek tek (kayıt + alan) ya da bir alanın hepsi birden.
  onUnignore: (pairs: { rowId: string; propertyId: string }[]) => void
  onResetIgnored: () => void
  onOpenRow: (row: Row) => void
  // Mükerrer kayıtlar: `keepId` kalır, diğerlerinin dolu alanları ona aktarılıp silinir (sunucuda).
  onMerge: (keepId: string, removeIds: string[]) => Promise<void>
  // "Bunlar farklı" — bu grup bir daha mükerrer diye gösterilmez (board.duplicateIgnore).
  onIgnoreDuplicate: (rowIds: string[]) => void
  // Kayıtlara toplu değer yazma (durum/izleme tarihi uyumsuzluklarını düzeltmek için)
  onSetValues: (changes: { rowId: string; values: Record<string, PropertyValue> }[]) => Promise<void>
  // Arşiv doğrulama (v1.24): "Hangisi?" listesiyle yeniden eşleştir / "Doğru, dokunma"
  onRematch: (row: Row) => Promise<void>
  onIgnoreVerify: (rowId: string) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  useEscape(true, onClose)
  const [brokenLoading, setBrokenLoading] = useState(true)
  // v1.28 (H7): sağlık bilgisi gelmeyince her bölüm "Sorun yok" diyordu — artık "Yüklenemedi · Tekrar dene"
  const [healthFailed, setHealthFailed] = useState(false)
  const [brokenImages, setBrokenImages] = useState<{ rowId: string; propertyName: string; value: string }[]>([])
  const [duplicates, setDuplicates] = useState<string[][]>([])
  const [merging, setMerging] = useState(false)
  // TMDB'de olmadığı son güncellemede görülen alanlar (rowId → sütun id'leri) ve tarihsiz bölümü olan diziler
  const [tmdbMissing, setTmdbMissing] = useState<Record<string, { props: string[]; at: number | null }>>({})
  const [undated, setUndated] = useState<{ rowId: string; seasons: { season: number; total: number; undated: number }[]; todo?: boolean }[]>([])
  const [suspicious, setSuspicious] = useState<string[]>([])
  const [toFinale, setToFinale] = useState<{ rowId: string; to: 'final' | 'sezonFinali' }[]>([])
  const { confirm, notify } = useToast()

  const load = useCallback(
    (quiet = false) => {
      let cancelled = false
      if (!quiet) setBrokenLoading(true)
      api
        .getBoardHealth(board.id)
        .then((res) => {
          if (!cancelled) {
            setHealthFailed(false)
            setBrokenImages(res.brokenImages)
            setDuplicates((res.duplicates ?? []).map((g) => g.rowIds))
            setTmdbMissing(res.tmdbMissing ?? {})
            setUndated(res.undatedSeries ?? [])
            setToFinale(res.seriesToFinale ?? [])
          }
        })
        .catch(() => {
          if (!cancelled) {
            setBrokenImages([])
            setHealthFailed(true)
          }
        })
        .finally(() => {
          if (!cancelled) setBrokenLoading(false)
        })
      return () => {
        cancelled = true
      }
    },
    [board.id],
  )
  useEffect(() => load(), [load])

  const titleProp = board.properties.find((p) => p.id === board.titlePropertyId)
  function rowTitle(row: Row): string {
    return titleProp ? titleText(titleProp, row.values[titleProp.id]) || tt('İsimsiz') : tt('İsimsiz')
  }
  function rowById(id: string): Row | undefined {
    return rows.find((r) => r.id === id)
  }

  const isEmpty = (v: PropertyValue | undefined) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
  // TMDB'de olmayan (son güncellemede de bulunamayan) boş alanlar — eksik sayılmaz, ayrı listede durur
  function tmdbLacks(row: Row): PropertyDef[] {
    const ids = new Set(tmdbMissing[row.id]?.props ?? [])
    const ignored = new Set(board.healthIgnore?.[row.id] ?? [])
    return incompleteChecks.filter((p) => ids.has(p.id) && !ignored.has(p.id) && isEmpty(row.values[p.id]))
  }
  function missingFields(row: Row): PropertyDef[] {
    const ignored = new Set(board.healthIgnore?.[row.id] ?? [])
    const lacks = new Set(tmdbMissing[row.id]?.props ?? [])
    return incompleteChecks.filter((p) => {
      if (ignored.has(p.id) || lacks.has(p.id)) return false
      const v = row.values[p.id]
      return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
    })
  }

  // Eksik alanlara göre süzme — "Hepsi" (null) ya da tek bir sütun. Her düğmede o alanı boş
  // olan kayıt sayısı yazıyor, böylece neyin ne kadar eksik olduğu bir bakışta görülüyor.
  const [missingFilter, setMissingFilter] = useState<string | null>(null)
  // Genel Güncelleme'nin listesi (BoardView) TMDB'de olmayanları da içerir — her güncellemede yeniden bakılsın diye;
  // burada sadece gerçekten eksik olanlar.
  const incompleteRows = incompleteRowsAll.filter((r) => missingFields(r).length > 0)
  const tmdbLackRows = rows.filter((r) => tmdbLacks(r).length > 0)
  // "TMDB'de yeniden bak": eksik kayıtlar sırayla, daha önce eşleştikleri yapımla yeniden doldurulur. TMDB'de gerçekten
  // olmayanlar "TMDB'de olmayan bilgiler"e geçer. Kullanıcı "eksik bilgisi olanları toplu yok sayma yok" dedi.
  const [recheck, setRecheck] = useState<{ done: number; total: number } | null>(null)
  const stopRecheck = useRef(false)
  // H13: pencere kapanınca tarama arkada sürmesin — sıradaki kayda geçmeden durur
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stopRecheck.current = true
    }
  }, [])
  async function recheckAll(list: Row[]) {
    stopRecheck.current = false
    setRecheck({ done: 0, total: list.length })
    let filled = 0
    let skipped = 0
    let done = 0
    for (let i = 0; i < list.length; i++) {
      if (stopRecheck.current) break
      try {
        const r = await api.fetchTmdb(board.id, list[i].id, [], false, { recheck: true })
        if ((r as { skipped?: boolean }).skipped) skipped++
        else if (r.filled?.length) filled++
      } catch {
        /* tek kayıt hatası diğerlerini durdurmasın */
      }
      done = i + 1
      if (mounted.current) setRecheck({ done, total: list.length })
    }
    notifyDataChanged(board.id)
    if (!mounted.current) {
      // Pencere kapatıldı: tarama durdu, ne kadarının bittiği söylensin
      if (done < list.length) notify(tt('Sağlık Kontrolü kapatıldı, TMDB taraması durdu ({0}/{1}). {2} kayıt tamamlandı.', done, list.length, filled), 'success')
      return
    }
    setRecheck(null)
    load(true)
    const parts = [filled ? tt('{0} kayıt TMDB\'den tamamlandı.', filled) : tt('TMDB\'de yeni bilgi çıkmadı.')]
    if (skipped) parts.push(tt('{0} kayıt hiç TMDB ile eşleşmemiş; onları kaydı açıp Güncelle ile eşleştirebilirsin.', skipped))
    notify(parts.join(' '), 'success')
  }

  const missingCounts = incompleteChecks.map((p) => ({
    prop: p,
    count: incompleteRows.filter((r) => missingFields(r).some((m) => m.id === p.id)).length,
  }))
  const shownIncomplete = missingFilter
    ? incompleteRows.filter((r) => missingFields(r).some((m) => m.id === missingFilter))
    : incompleteRows
  const filterProp = incompleteChecks.find((p) => p.id === missingFilter)
  const ignoredCount = Object.values(board.healthIgnore ?? {}).reduce((n, ids) => n + ids.length, 0)
  // Sorulmayan (kayıt, alan) çiftleri — silinmiş kayıtlar/sütunlar atlanır.
  const ignoredPairs = Object.entries(board.healthIgnore ?? {}).flatMap(([rowId, propIds]) => {
    const row = rowById(rowId)
    if (!row) return []
    return propIds.flatMap((pid) => {
      const prop = board.properties.find((p) => p.id === pid)
      return prop ? [{ row, prop }] : []
    })
  })
  const [ignoredFilter, setIgnoredFilter] = useState<string | null>(null)
  const ignoredProps = [...new Map(ignoredPairs.map((x) => [x.prop.id, x.prop])).values()]
  const shownIgnored = ignoredFilter ? ignoredPairs.filter((x) => x.prop.id === ignoredFilter) : ignoredPairs
  function filledCount(row: Row): number {
    return board.properties.filter((p) => {
      const v = row.values[p.id]
      return !(v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0))
    }).length
  }
  // Mükerrer gruplar — silinmiş kayıtlar düşülür; her grupta en çok alanı dolu olan önce (o kalır).
  const dupGroups = duplicates
    .map((ids) => ids.map(rowById).filter((r): r is Row => Boolean(r)))
    .filter((g) => g.length > 1)
    .map((g) => [...g].sort((a, b) => filledCount(b) - filledCount(a) || a.createdAt - b.createdAt))
    .sort((a, b) => collate(rowTitle(a[0]), rowTitle(b[0])))
  const dupRowCount = dupGroups.reduce((n, g) => n + g.length - 1, 0)

  // Grupları ayırt etmeye yarayan kısa özet: "Film · 2019 · İzlendi · 2 izleme · puanlı · 14 alan dolu".
  function rowSummary(row: Row): string {
    const parts: string[] = []
    for (const key of ['kategori', 'vizyon', 'durum'] as const) {
      const p = resolveRole(board, key)
      const v = p ? row.values[p.id] : null
      if (!p || !v) continue
      if (key === 'vizyon') parts.push(String(v).slice(0, 4))
      else parts.push(titleText(p, v))
    }
    const dates = resolveRole(board, 'izlemeTarihi')
    const dv = dates ? row.values[dates.id] : null
    const n = Array.isArray(dv) ? dv.length : dv ? 1 : 0
    if (n > 0) parts.push(tt('{0} izleme', n))
    const puan = resolveRole(board, 'puan')
    const pv = puan ? row.values[puan.id] : null
    if (pv && typeof pv === 'object' && Object.keys(pv).length > 0) parts.push(tt('puanlı'))
    parts.push(tt('{0} alan dolu', filledCount(row)))
    return parts.filter(Boolean).join(' · ')
  }

  async function merge(keep: Row, group: Row[], ask = true) {
    // v1.28 (A10): listede tek grup "Birleştir" / "Bu kalsın" da onay istesin — diğer kayıtlar siliniyor.
    // (Tek tek düzelt kartında soru zaten kartın kendisi; orada ikinci kez sorulmuyor.)
    const others = group.filter((r) => r.id !== keep.id)
    if (ask) {
      const ok = await confirm({
        message: tt('"{0}" kalacak; {1} kayıt ona birleştirilip silinecek (dolu alanları aktarılır). Devam edilsin mi?', rowTitle(keep), others.length),
        confirmLabel: tt('Birleştir'),
      })
      if (!ok) return
    }
    setMerging(true)
    try {
      await onMerge(
        keep.id,
        group.filter((r) => r.id !== keep.id).map((r) => r.id),
      )
      setDuplicates((prev) => prev.filter((ids) => !ids.includes(keep.id)))
    } finally {
      setMerging(false)
    }
  }

  async function mergeAll() {
    const ok = await confirm({
      message: tt('{0} grupta bilgisi az olan {1} kayıt silinecek; dolu alanları (izleme tarihleri, puan...) kalan kayda aktarılacak. Devam edilsin mi?', dupGroups.length, dupRowCount),
      confirmLabel: tt('Hepsini birleştir'),
    })
    if (!ok) return
    setMerging(true)
    try {
      for (const g of dupGroups) {
        await onMerge(
          g[0].id,
          g.slice(1).map((r) => r.id),
        )
      }
      setDuplicates([])
    } finally {
      setMerging(false)
    }
  }

  // Durum ile izleme tarihi uyuşmayanlar: "İzlendi" ama hiç tarihi yok (takvim/istatistik/Flashback'te
  // görünmüyor) ve "İzlenecek" ama izleme tarihi girilmiş (muhtemelen izlenmiş).
  const durumProp = resolveRole(board, 'durum')
  const dateProp = resolveRole(board, 'izlemeTarihi')
  const izlendiId = resolveStatusOption(board, 'izlendi')
  const izlenecekId = resolveStatusOption(board, 'izlenecek')
  const izlendiLabel = durumProp?.options?.find((o) => o.id === izlendiId)?.label ?? tt('İzlendi')
  const izlenecekLabel = durumProp?.options?.find((o) => o.id === izlenecekId)?.label ?? tt('İzlenecek')
  const hasDates = (r: Row) => (dateProp ? toEntries(r.values[dateProp.id]).length > 0 : false)
  // v1.24: Sezon Finali / Final de izlendi sayılır
  const doneIds = watchedStatusIds(board)
  const watchedNoDate = durumProp && dateProp && doneIds.size ? rows.filter((r) => doneIds.has(r.values[durumProp.id] as string) && !hasDates(r)) : []
  const kategoriProp = resolveRole(board, 'kategori')
  const kindOf = (r: Row) => (kategoriProp ? titleText(kategoriProp, r.values[kategoriProp.id]) : '')
  const statusOf = (r: Row) => (durumProp ? titleText(durumProp, r.values[durumProp.id]) : '')
  const fmtDay = (iso: string) => {
    const d = new Date(`${iso}T12:00:00`)
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  }
  const datesOf = (r: Row) => (dateProp ? toEntries(r.values[dateProp.id]) : [])
  const todoWithDate = durumProp && dateProp && izlenecekId ? rows.filter((r) => r.values[durumProp.id] === izlenecekId && hasDates(r)) : []
  const [fixing, setFixing] = useState(false)
  async function fix(changes: { rowId: string; values: Record<string, PropertyValue> }[]) {
    setFixing(true)
    try {
      await onSetValues(changes)
    } finally {
      setFixing(false)
    }
  }
  const unknownDate = (r: Row) => ({ rowId: r.id, values: { [dateProp!.id]: dateProp!.type === 'multidate' ? [UNKNOWN_DATE] : UNKNOWN_DATE } })
  const markWatched = (r: Row) => ({ rowId: r.id, values: { [durumProp!.id]: izlendiId! } })

  const ignoredByRow = new Map<string, { row: Row; props: PropertyDef[] }>()
  for (const x of shownIgnored) {
    const e = ignoredByRow.get(x.row.id)
    if (e) e.props.push(x.prop)
    else ignoredByRow.set(x.row.id, { row: x.row, props: [x.prop] })
  }

  // A21: "Tek tek düzelt" — bütün sorunlar tek tek kart olarak (bkz. HealthFixDeck)
  const [deck, setDeck] = useState(false)
  const posterProp = resolveRole(board, 'poster')
  const posterOf = (r: Row) => {
    const v = posterProp ? r.values[posterProp.id] : null
    return typeof v === 'string' && v ? v : null
  }
  const guard = async (fn: () => Promise<unknown> | unknown) => {
    try {
      await fn()
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Kaydedilemedi'), 'danger')
      throw e
    }
  }
  const tmdbAgain = (row: Row) =>
    guard(async () => {
      const r = await api.fetchTmdb(board.id, row.id, [], false, { recheck: true })
      if ((r as { skipped?: boolean }).skipped) notify(tt('Bu kayıt TMDB ile eşleşmemiş; kaydı açıp Güncelle ile eşleştirebilirsin.'))
      else if (!r.filled?.length) notify(tt('TMDB\'de yeni bilgi çıkmadı.'))
      notifyDataChanged(board.id)
      load(true)
    })
  const todayYmd = () => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const dateValue = (v: string) => (dateProp!.type === 'multidate' ? [v] : v)
  const fixIssues: FixIssue[] = []
  for (const g of dupGroups)
    fixIssues.push({
      key: `dup:${g.map((r) => r.id).join('|')}`,
      row: g[0],
      label: rowTitle(g[0]),
      group: tt('Mükerrer kayıt'),
      question: tt('Bu yapım {0} kez eklenmiş. Birleştirilsin mi?', g.length),
      detail: g.map(rowSummary).join('  ·  vs  ·  '),
      actions: [
        { label: tt('Birleştir'), kind: 'primary', run: () => guard(() => merge(g[0], g, false)) },
        {
          label: tt('Bunlar farklı'),
          run: () => {
            onIgnoreDuplicate(g.map((r) => r.id))
            setDuplicates((prev) => prev.filter((ids) => !ids.includes(g[0].id)))
          },
        },
      ],
    })
  if (durumProp && dateProp) {
    for (const row of [...watchedNoDate].sort((a, b) => collate(rowTitle(a), rowTitle(b))))
      fixIssues.push({
        key: `nodate:${row.id}`,
        row,
        label: rowTitle(row),
        group: tt('Tarih yok'),
        question: tt('Bu {0}, {1} ama ne zaman izlediğin yazmıyor.', kindOf(row).toLocaleLowerCase('tr') || tt('kayıt'), izlendiLabel),
        actions: [
          { label: tt('Bugün'), kind: 'primary', run: () => guard(() => onSetValues([{ rowId: row.id, values: { [dateProp.id]: dateValue(todayYmd()) } }])) },
          { label: tt('Sadece yıl'), input: 'year', run: (y) => guard(() => onSetValues([{ rowId: row.id, values: { [dateProp.id]: dateValue(String(y)) } }])) },
          { label: tt('Hatırlamıyorum'), kind: 'dashed', run: () => guard(() => onSetValues([unknownDate(row)])) },
        ],
      })
    for (const row of [...todoWithDate].sort((a, b) => collate(rowTitle(a), rowTitle(b))))
      fixIssues.push({
        key: `todo:${row.id}`,
        row,
        label: rowTitle(row),
        group: tt('Durum uyuşmuyor'),
        question: tt('Durumu {0} ama izleme tarihi girilmiş: {1}', izlenecekLabel, datesOf(row).map((d) => formatEntry(d, fmtDay)).join(', ')),
        actions: [{ label: tt('{0} yap', izlendiLabel), kind: 'primary', run: () => guard(() => onSetValues([markWatched(row)])) }],
      })
  }
  for (const u of undated) {
    const row = rowById(u.rowId)
    if (!row) continue
    const eps = u.seasons.reduce((n, s) => n + s.undated, 0)
    const dates = datesOf(row)
    const apply = (date: string) =>
      guard(async () => {
        const r = await api.dateEpisodes(board.id, [{ rowId: row.id }], date)
        notify(tt('{0} bölüme tarih yazıldı', r.episodes), 'success')
        notifyDataChanged(board.id)
        load(true)
      })
    fixIssues.push({
      key: `undated:${row.id}`,
      row,
      label: rowTitle(row),
      group: tt('Tarihsiz bölümler'),
      question: tt('Bu dizinin {0} bölümünün izleme tarihi yok.', eps),
      detail: dates.length ? tt('Dizinin izleme tarihi: {0}', dates.map((d) => formatEntry(d, fmtDay)).join(', ')) : undefined,
      actions: [
        ...(dates.length ? [{ label: tt('Dizinin tarihinden'), kind: 'primary' as const, title: tt('Bölümler dizinin izleme tarihlerine yayılır'), run: () => apply('kayit') }] : []),
        { label: tt('Sadece yıl'), input: 'year' as const, run: (y?: string) => apply(String(y)) },
        { label: tt('Hatırlamıyorum'), kind: 'dashed' as const, run: () => apply('?') },
      ],
    })
  }
  for (const x of toFinale) {
    const row = rowById(x.rowId)
    if (!row) continue
    fixIssues.push({
      key: `finale:${row.id}`,
      row,
      label: rowTitle(row),
      group: tt('Dizi durumu'),
      question: x.to === 'final' ? tt('Dizi bitmiş: Final olarak işaretlensin mi?') : tt('Dizi sürüyor: Sezon Finali olarak işaretlensin mi?'),
      actions: [
        {
          label: tt('Geçir'),
          kind: 'primary',
          run: () =>
            guard(async () => {
              await api.seriesToFinale(board.id, [row.id])
              notifyDataChanged(board.id)
              load(true)
            }),
        },
      ],
    })
  }
  for (const row of [...incompleteRows].sort((a, b) => collate(rowTitle(a), rowTitle(b)))) {
    const miss = missingFields(row)
    fixIssues.push({
      key: `eksik:${row.id}`,
      row,
      label: rowTitle(row),
      group: tt('Eksik bilgi'),
      question: tt('Eksik: {0}', miss.map((p) => p.name).join(', ')),
      actions: [
        { label: tt('TMDB\'de bak'), kind: 'primary', run: () => tmdbAgain(row) },
        { label: tt('Kaydı aç'), stay: true, run: () => onOpenRow(row) },
        { label: tt('Bir daha sorma'), kind: 'dashed', run: () => onIgnoreMany(miss.map((p) => ({ rowId: row.id, propertyId: p.id }))) },
      ],
    })
  }
  for (const row of [...missingImageRows].sort((a, b) => collate(rowTitle(a), rowTitle(b))))
    fixIssues.push({
      key: `gorsel:${row.id}`,
      row,
      label: rowTitle(row),
      group: tt('Görsel yok'),
      question: tt('Bu kaydın hiç görseli yok.'),
      actions: [
        { label: tt('TMDB\'den getir'), kind: 'primary', run: () => tmdbAgain(row) },
        { label: tt('Kaydı aç'), stay: true, run: () => onOpenRow(row) },
      ],
    })

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={tt('Sağlık Kontrolü')} className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-sm flex items-start justify-center px-4 py-10 overflow-y-auto" onClick={onClose}>
      <div className="w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-1">
          <div className="flex items-center gap-3">
            <span className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center text-white" style={{ background: BRAND_GRADIENT }}>
              <HealthIcon className="h-5 w-5" />
            </span>
            <h2 className="text-xl font-semibold text-neutral-50">{tt('Sağlık Kontrolü')}</h2>
          </div>
          <ModalClose onClick={onClose} />
        </div>
        <p className="text-sm text-neutral-500 mt-2 mb-4">
          {tt('Bu arşivdeki dikkat edilmesi gereken kayıtlar — bir başlığa tıklayınca liste açılır, bir kayda tıklayınca detayı açılır.')}
        </p>
        {healthFailed && !brokenLoading && !deck ? (
          <LoadError onRetry={() => load()} message={tt('Sağlık bilgileri yüklenemedi.')} />
        ) : (
        <>
        {(() => {
          // Özet: en az bir sorunu olan kayıt sayısı (aynı kayıt iki listede olsa da bir kez sayılır).
          const problem = new Set(
            [...missingImageRows, ...incompleteRows, ...dupGroups.flatMap((g) => g.slice(1)), ...watchedNoDate, ...todoWithDate].map((r) => r.id).concat(undated.map((u) => u.rowId), suspicious),
          ).size
          const healthy = rows.length ? Math.round(((rows.length - problem) / rows.length) * 100) : 100
          return (
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-4 mb-5 flex items-center gap-4">
              <HealthRing pct={healthy} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-neutral-100">{ttx('Arşivin %{0} sağlıklı', healthy)}</p>
                <p className="text-xs text-neutral-400 mt-0.5">
                  {ttx('{0} kayıt ·', rows.length)}{' '}{problem > 0 ? <span className="text-amber-400">{ttx('{0} tanesinde sorun var', problem)}</span> : <span className="text-emerald-400">{tt('sorun yok')}</span>}
                </p>
              </div>
              {!deck && fixIssues.length > 0 && (
                <button onClick={() => setDeck(true)} style={primaryButtonStyle} className={`shrink-0 rounded-lg px-3.5 py-2 text-sm ${PRIMARY_BUTTON}`} title={tt('Sorunlar tek tek kart olarak sorulur')}>
                  {tt('Düzeltmeye başla')}
                </button>
              )}
            </div>
          )
        })()}

        {deck ? (
          <HealthFixDeck issues={fixIssues} poster={posterOf} onOpenRow={onOpenRow} onExit={() => setDeck(false)} />
        ) : (
        <div className="space-y-3">
          <DuplicateSection
            groups={dupGroups}
            loading={brokenLoading}
            busy={merging}
            rowTitle={rowTitle}
            rowSummary={rowSummary}
            onOpenRow={onOpenRow}
            onMerge={merge}
            onMergeAll={mergeAll}
            onIgnore={(g) => {
              onIgnoreDuplicate(g.map((r) => r.id))
              setDuplicates((prev) => prev.filter((ids) => !ids.includes(g[0].id)))
            }}
          />
          {durumProp && dateProp && (
            <>
              <HealthSection
                title={tt('{0} ama izleme tarihi yok', izlendiLabel)}
                hint={tt('Bunlar Takvim\'de, İstatistikler\'de ve Flashback\'te görünmüyor. Kayda tıklayıp tarihi ya da "Sadece yıl" ile yılını yazabilirsin; hiç hatırlamıyorsan "Hatırlamıyorum".')}
                count={watchedNoDate.length}
                filters={
                  watchedNoDate.length > 1 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      <button
                        disabled={fixing}
                        onClick={() => fix(watchedNoDate.map(unknownDate))}
                        className="text-xs rounded-full px-2.5 py-1 border border-dashed border-neutral-600 text-neutral-300 hover:text-neutral-50 hover:border-neutral-400 transition disabled:opacity-50"
                      >
                        {ttx('Hiçbirini hatırlamıyorum ({0} kayıt)', watchedNoDate.length)}
                      </button>
                    </div>
                  )
                }
                items={watchedNoDate.map((row) => ({
                  key: row.id,
                  row,
                  label: rowTitle(row),
                  tags: [kindOf(row), statusOf(row) !== izlendiLabel ? statusOf(row) : ''].filter(Boolean).map((label) => ({ label })),
                  action: { label: tt('Hatırlamıyorum'), title: tt('Tarih bilinmiyor olarak işaretle, bir daha sorulmaz'), disabled: fixing, onClick: () => fix([unknownDate(row)]) },
                }))}
                onOpenRow={onOpenRow}
              />
              <HealthSection
                title={tt('{0} ama izleme tarihi var', izlenecekLabel)}
                hint={tt('İzleme tarihi girilmiş ama durumu hâlâ {0}. Büyük ihtimalle izlemişsin.', izlenecekLabel)}
                count={todoWithDate.length}
                filters={
                  todoWithDate.length > 1 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      <button
                        disabled={fixing}
                        onClick={() => fix(todoWithDate.map(markWatched))}
                        className="text-xs rounded-full px-2.5 py-1 border border-dashed border-neutral-600 text-neutral-300 hover:text-neutral-50 hover:border-neutral-400 transition disabled:opacity-50"
                      >
                        {ttx('Hepsini {0} yap ({1} kayıt)', izlendiLabel, todoWithDate.length)}
                      </button>
                    </div>
                  )
                }
                items={todoWithDate.map((row) => ({
                  key: row.id,
                  row,
                  label: rowTitle(row),
                  tags: [kindOf(row), ...datesOf(row).map((d) => formatEntry(d, fmtDay))].filter(Boolean).map((label) => ({ label })),
                  action: { label: tt('{0} yap', izlendiLabel), disabled: fixing, onClick: () => fix([markWatched(row)]) },
                }))}
                onOpenRow={onOpenRow}
              />
            </>
          )}
          <UndatedSeriesSection
            items={undated.flatMap((u) => {
              const row = rowById(u.rowId)
              return row ? [{ row, label: rowTitle(row), seasons: u.seasons, dates: datesOf(row), todo: u.todo, todoLabel: izlenecekLabel }] : []
            })}
            loading={brokenLoading}
            onOpenRow={onOpenRow}
            onApply={async (items, date) => {
              try {
                const r = await api.dateEpisodes(board.id, items, date)
                notify(tt('{0} bölüme tarih yazıldı', r.episodes), 'success')
                notifyDataChanged(board.id)
                load(true)
              } catch (e) {
                notify(e instanceof Error ? e.message : tt('Kaydedilemedi'), 'danger')
              }
            }}
          />
          {toFinale.length > 0 && (
            <HealthSection
              title={tt('İzlendi olan diziler')}
              hint={tt('Diziler artık bitince Sezon Finali (dizi sürüyor) ya da Final (dizi bitti) oluyor; üçü de izlendi sayılır. Eski dizilerini de tek tuşla geçirebilirsin. Sezon Finali\'ndeki dizi bitince kendiliğinden Final olur.')}
              count={toFinale.length}
              neutral
              filters={
                <div className="flex flex-wrap gap-1.5 mb-2">
                  <button
                    disabled={fixing}
                    onClick={async () => {
                      setFixing(true)
                      try {
                        const r = await api.seriesToFinale(board.id)
                        notify(tt('{0} dizi geçirildi: {1} Sezon Finali, {2} Final.', r.changed, r.sezonFinali, r.final), 'success')
                        notifyDataChanged(board.id)
                        load(true)
                      } catch (e) {
                        notify(e instanceof Error ? e.message : tt('Kaydedilemedi'), 'danger')
                      } finally {
                        setFixing(false)
                      }
                    }}
                    className="text-xs rounded-full px-2.5 py-1 border border-[#00c0fa]/60 text-[#7fdcff] hover:bg-[#00c0fa]/10 transition disabled:opacity-50"
                  >
                    {tt('Hepsini geçir ({0} dizi)', toFinale.length)}
                  </button>
                </div>
              }
              items={toFinale.flatMap((x) => {
                const row = rowById(x.rowId)
                return row
                  ? [
                      {
                        key: row.id,
                        row,
                        label: rowTitle(row),
                        tags: [{ label: x.to === 'final' ? tt('→ Final') : tt('→ Sezon Finali') }],
                        action: {
                          label: tt('Geçir'),
                          disabled: fixing,
                          onClick: async () => {
                            setFixing(true)
                            try {
                              await api.seriesToFinale(board.id, [row.id])
                              notifyDataChanged(board.id)
                              load(true)
                            } finally {
                              setFixing(false)
                            }
                          },
                        },
                      },
                    ]
                  : []
              })}
              onOpenRow={onOpenRow}
            />
          )}
          <ArchiveVerifySection
            boardId={board.id}
            rows={rows}
            rowTitle={rowTitle}
            verifyIgnore={board.verifyIgnore ?? []}
            onOpenRow={onOpenRow}
            onRematch={onRematch}
            onWriteNames={async (row, names) => {
              const origProp = resolveRole(board, 'orjinalAdi')
              const values: Record<string, PropertyValue> = {}
              if (titleProp && titleProp.type === 'text' && names.tr) values[titleProp.id] = names.tr
              if (origProp && names.orig) values[origProp.id] = names.orig
              if (Object.keys(values).length) await onSetValues([{ rowId: row.id, values }])
            }}
            onIgnore={onIgnoreVerify}
            onCount={setSuspicious}
          />
          <HealthSection
            title={tt('Hiç görseli olmayan kayıtlar')}
            hint={tt('Hiçbir görsel sütununda (Poster, Banner, Kapak Adı...) değeri yok.')}
            count={missingImageRows.length}
            items={missingImageRows.map((row) => ({ key: row.id, row, label: rowTitle(row), tags: [] }))}
            onOpenRow={onOpenRow}
          />
          <HealthSection
            title={tt('Eksik bilgisi olan kayıtlar')}
            hint={tt('Her kaydın yanında boş olan alanlar yazıyor. Gerçekten olmayan bir şeyse (ör. fragmanı hiç yok) yanındaki × ile bir daha sorma.')}
            count={incompleteRows.length}
            filters={
              incompleteRows.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  <div className="w-full flex flex-wrap items-center gap-1.5 mb-1">
                    {recheck ? (
                      <>
                        <span className="text-xs text-[#7fdcff]">{tt('TMDB\'de bakılıyor... {0}/{1}', recheck.done, recheck.total)}</span>
                        <button onClick={() => (stopRecheck.current = true)} className="text-xs rounded-full px-2.5 py-1 border border-neutral-700 text-neutral-400 hover:text-neutral-50">
                          {tt('Durdur')}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => void recheckAll(shownIncomplete)}
                          title={tt('Kayıtlar daha önce eşleştikleri yapımla TMDB\'den yeniden doldurulur. TMDB\'de gerçekten olmayanlar eksik listesinden çıkar.')}
                          className="text-xs rounded-full px-2.5 py-1 border border-[#00c0fa]/60 text-[#7fdcff] hover:bg-[#00c0fa]/10 transition"
                        >
                          {ttx('TMDB\'de yeniden bak ({0} kayıt)', shownIncomplete.length)}
                        </button>
                        {!filterProp && (
                          <button
                            onClick={async () => {
                              const ok = await confirm({
                                message: tt('{0} kaydın eksik alanları bir daha sorulmayacak. "Sorulmayanlar"dan geri açabilirsin. Devam edilsin mi?', shownIncomplete.length),
                                confirmLabel: tt('Hepsini yok say'),
                              })
                              if (!ok) return
                              onIgnoreMany(shownIncomplete.flatMap((r) => missingFields(r).map((p) => ({ rowId: r.id, propertyId: p.id }))))
                            }}
                            className="text-xs rounded-full px-2.5 py-1 border border-dashed border-neutral-600 text-neutral-400 hover:text-neutral-50 hover:border-neutral-400 transition"
                          >
                            {ttx('Hepsini yok say ({0} kayıt)', shownIncomplete.length)}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  <FilterChip active={missingFilter === null} onClick={() => setMissingFilter(null)}>
                    {ttx('Hepsi ({0})', incompleteRows.length)}</FilterChip>
                  {missingCounts
                    .filter((m) => m.count > 0)
                    .map((m) => (
                      <FilterChip key={m.prop.id} active={missingFilter === m.prop.id} onClick={() => setMissingFilter(m.prop.id)}>
                        {ttx('{0} yok ({1})', m.prop.name, m.count)}</FilterChip>
                    ))}
                  {filterProp && shownIncomplete.length > 0 && (
                    <button
                      onClick={() => {
                        onIgnore(
                          shownIncomplete.map((r) => r.id),
                          filterProp.id,
                        )
                        setMissingFilter(null)
                      }}
                      className="text-xs rounded-full px-2.5 py-1 border border-dashed border-neutral-600 text-neutral-400 hover:text-neutral-50 hover:border-neutral-400 transition"
                    >
                      {ttx('Bu {0} kayıtta "{1}" sorulmasın', shownIncomplete.length, filterProp.name)}
                    </button>
                  )}
                </div>
              )
            }
            footer={
              ignoredCount > 0 && (
                <p className="text-xs text-neutral-600 mt-2 px-2.5">
                  {ttx('{0} alan "sorma" olarak işaretli — aşağıdaki "Sorulmayanlar"dan geri açabilirsin.', ignoredCount)}
                </p>
              )
            }
            items={shownIncomplete.map((row) => ({
              key: row.id,
              row,
              label: rowTitle(row),
              tags: missingFields(row).map((p) => ({
                label: p.name,
                dismissTitle: tt('Bu kayıtta {0} yok — bir daha sorma', p.name),
                onDismiss: () => onIgnore([row.id], p.id),
              })),
            }))}
            onOpenRow={onOpenRow}
          />
          {tmdbLackRows.length > 0 && (
            <HealthSection
              title={tt("TMDB'de olmayan bilgiler")}
              hint={tt("Son güncellemede TMDB'de de bulunamadı, o yüzden eksik sayılmıyor. Her güncellemede (toplu ya da tek) yeniden bakılır; TMDB'ye eklenirse kendiliğinden dolar.")}
              count={tmdbLackRows.length}
              neutral
              items={tmdbLackRows.map((row) => ({ key: row.id, row, label: rowTitle(row), tags: tmdbLacks(row).map((p) => ({ label: p.name })) }))}
              onOpenRow={onOpenRow}
            />
          )}
          {ignoredPairs.length > 0 && (
            <HealthSection
              title={tt('Sorulmayanlar')}
              hint={tt('"Bir daha sorma" dediğin alanlar. Yanındaki ↺ ile o alan yine sorulur.')}
              count={ignoredByRow.size}
              neutral
              filters={
                <div className="flex flex-wrap gap-1.5 mb-2">
                  <FilterChip active={ignoredFilter === null} onClick={() => setIgnoredFilter(null)}>
                    {ttx('Hepsi ({0})', ignoredPairs.length)}</FilterChip>
                  {ignoredProps.map((p) => (
                    <FilterChip key={p.id} active={ignoredFilter === p.id} onClick={() => setIgnoredFilter(p.id)}>
                      {p.name} ({ignoredPairs.filter((x) => x.prop.id === p.id).length})
                    </FilterChip>
                  ))}
                  <button
                    onClick={() => {
                      if (ignoredFilter) onUnignore(shownIgnored.map((x) => ({ rowId: x.row.id, propertyId: x.prop.id })))
                      else onResetIgnored()
                      setIgnoredFilter(null)
                    }}
                    className="text-xs rounded-full px-2.5 py-1 border border-dashed border-neutral-600 text-neutral-400 hover:text-neutral-50 hover:border-neutral-400 transition"
                  >
                    {ignoredFilter
                      ? tt('Bu {0} kayıtta "{1}" yine sorulsun', shownIgnored.length, ignoredProps.find((p) => p.id === ignoredFilter)?.name)
                      : tt('Hepsi yine sorulsun')}
                  </button>
                </div>
              }
              items={[...ignoredByRow.values()].map(({ row, props }) => ({
                key: row.id,
                row,
                label: rowTitle(row),
                tags: props.map((p) => ({
                  label: p.name,
                  undo: true,
                  dismissTitle: tt('Bu kayıtta {0} yine sorulsun', p.name),
                  onDismiss: () => onUnignore([{ rowId: row.id, propertyId: p.id }]),
                })),
              }))}
              onOpenRow={onOpenRow}
            />
          )}
          <HealthSection
            title={tt('Görsel dosyası silinmiş kayıtlar')}
            hint={tt('Sütunda bir görsel kayıtlı ama dosyası medya klasöründe artık yok.')}
            count={brokenImages.length}
            loading={brokenLoading}
            items={brokenImages.flatMap((b, i) => {
              const row = rowById(b.rowId)
              return row ? [{ key: `${b.rowId}-${i}`, row, label: rowTitle(row), tags: [{ label: b.propertyName }] }] : []
            })}
            onOpenRow={onOpenRow}
          />
          <OrphanSection />
          {/* v1.26 (Y9): medya klasöründeki sahipsiz görseller — sadece PC'de (telefondan temizlenemez) */}
          {!MOBILE && (
            <div className="border border-neutral-800 rounded-xl px-4 py-3">
              <h3 className="text-sm font-semibold text-neutral-50">{tt('Kullanılmayan görseller')}</h3>
              <p className="text-xs text-neutral-500 mt-0.5 mb-2">{tt('Silinen kayıtlardan ya da değişen afişlerden kalan görseller. Temizlenenler 30 gün çöp klasöründe bekler.')}</p>
              <MediaCleanupRow compact />
            </div>
          )}
        </div>
        )}
        </>
        )}
      </div>
    </div>
  )
}

// Mükerrer kayıtlar — gruplar halinde (aynı içerik iki-üç kez eklenmiş). Her grupta en çok alanı dolu olan
// üstte ve "kalır" işaretli; "Birleştir" diğerlerinin dolu alanlarını ona aktarıp onları siler. Başka bir
// kaydın kalmasını istersen o satırdaki "Bu kalsın". Aynı adlı ama gerçekten farklı yapımlar için "Bunlar farklı".
function DuplicateSection({
  groups,
  loading,
  busy,
  rowTitle,
  rowSummary,
  onOpenRow,
  onMerge,
  onMergeAll,
  onIgnore,
}: {
  groups: Row[][]
  loading: boolean
  busy: boolean
  rowTitle: (row: Row) => string
  rowSummary: (row: Row) => string
  onOpenRow: (row: Row) => void
  onMerge: (keep: Row, group: Row[]) => void
  onMergeAll: () => void
  onIgnore: (group: Row[]) => void
}) {
  const [open, setOpen] = useState(false)
  const count = groups.length
  return (
    <div className="border border-neutral-800 rounded-xl">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={loading || count === 0}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left disabled:cursor-default"
      >
        <div>
          <h3 className="text-sm font-semibold text-neutral-50">{tt('Mükerrer kayıtlar')}</h3>
          <p className="text-xs text-neutral-500 mt-0.5">{tt('Aynı içerik birden fazla kez eklenmiş (aynı TMDB yapımı ya da aynı Türkçe/orijinal ad).')}</p>
        </div>
        <span
          className={`shrink-0 text-xs font-semibold rounded-full px-2.5 py-1 ${
            loading ? 'text-neutral-500' : count === 0 ? 'text-emerald-500 bg-emerald-500/10' : 'text-amber-500 bg-amber-500/10'
          }`}
        >
          {loading ? tt('Kontrol ediliyor...') : count === 0 ? tt('Sorun yok') : <span className="inline-flex items-center gap-1">{tt('{0} grup', count)}<Icon name={open ? 'chevronUp' : 'chevronDown'} className="h-3 w-3" /></span>}
        </span>
      </button>
      {open && count > 0 && (
        <div className="px-4 pb-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-neutral-500">
              {tt('"Birleştir": en dolu kayıt kalır, diğerlerinin dolu alanları (izleme tarihleri, puan, bölüm işaretleri...) ona aktarılıp silinir.')}
            </p>
            {count > 1 && (
              <button
                onClick={onMergeAll}
                disabled={busy}
                className="text-xs rounded-full px-2.5 py-1 border border-dashed border-neutral-600 text-neutral-300 hover:text-neutral-50 hover:border-neutral-400 transition disabled:opacity-50"
              >
                {ttx('Hepsini birleştir ({0} grup)', count)}
              </button>
            )}
          </div>
          <div className="space-y-2 max-h-[50vh] overflow-y-auto">
            {groups.map((g) => (
              <div key={g.map((r) => r.id).join('|')} className="rounded-lg border border-neutral-800 bg-neutral-950/40 p-2">
                <ul className="space-y-0.5">
                  {g.map((row, i) => (
                    <li key={row.id} className="flex items-center gap-3 rounded-md hover:bg-neutral-800 px-2 py-1 transition">
                      <button onClick={() => onOpenRow(row)} className="flex-1 min-w-0 text-left py-0.5">
                        <span className="block text-sm text-neutral-200 hover:text-[#00c0fa] truncate">{rowTitle(row)}</span>
                        <span className="block text-[11px] text-neutral-500 truncate">{rowSummary(row)}</span>
                      </button>
                      {i === 0 ? (
                        <span className="shrink-0 text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded px-1.5 py-0.5">{tt('kalır')}</span>
                      ) : (
                        <button
                          onClick={() => onMerge(row, g)}
                          disabled={busy}
                          title={tt('Bu kayıt kalsın, diğerleri buna birleştirilsin')}
                          className="shrink-0 text-[11px] text-neutral-400 hover:text-neutral-50 border border-neutral-700 hover:border-neutral-500 rounded px-1.5 py-0.5 transition disabled:opacity-50"
                        >
                          {tt('Bu kalsın')}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="flex justify-end gap-1.5 mt-1.5">
                  <button
                    onClick={() => onIgnore(g)}
                    disabled={busy}
                    className="text-xs rounded-full px-2.5 py-1 border border-neutral-700 text-neutral-400 hover:text-neutral-50 hover:border-neutral-500 transition disabled:opacity-50"
                  >
                    {tt('Bunlar farklı')}
                  </button>
                  <button
                    onClick={() => onMerge(g[0], g)}
                    disabled={busy}
                    className="text-xs rounded-full px-2.5 py-1 border border-[#00c0fa]/60 text-[#7fdcff] hover:bg-[#00c0fa]/10 transition disabled:opacity-50"
                  >
                    {tt('Birleştir')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`text-xs rounded-full px-2.5 py-1 border transition ${
        active
          ? 'border-[#00c0fa] text-[#00c0fa] bg-neutral-800'
          : 'border-neutral-700 text-neutral-400 hover:text-neutral-50 hover:border-neutral-500'
      }`}
    >
      {children}
    </button>
  )
}

type HealthTag = { label: string; dismissTitle?: string; onDismiss?: () => void; undo?: boolean }
type HealthItem = {
  key: string
  row: Row
  label: string
  tags: HealthTag[]
  // Satırın sağında tek tıkla düzeltme düğmesi (ör. "İzlendi yap")
  action?: { label: string; title?: string; disabled?: boolean; onClick: () => void }
}

// Her bölüm kapalı gelir (başlık + sayı), tıklayınca açılır — üç uzun liste alt alta tek
// seferde dökülünce panel okunmaz oluyordu. Açıkken ilk MAX_SHOWN kayıt görünür, kalanlar
// "Tümünü göster" ile açılır (eskiden sadece "+N kayıt daha" yazıyordu, görmenin yolu yoktu).
function HealthSection({
  title,
  hint,
  count,
  items,
  filters,
  footer,
  loading = false,
  neutral = false,
  onOpenRow,
}: {
  title: string
  hint: string
  count: number
  items: HealthItem[]
  filters?: React.ReactNode
  footer?: React.ReactNode
  loading?: boolean
  // Sorun değil, bilgi listesi (Sorulmayanlar) — sayı rozeti gri.
  neutral?: boolean
  onOpenRow: (row: Row) => void
}) {
  const [open, setOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  // Alfabetik (kullanıcı isteği)
  const sorted = [...items].sort((a, b) => collate(a.label, b.label))
  const visible = showAll ? sorted : sorted.slice(0, MAX_SHOWN)
  return (
    <div className="border border-neutral-800 rounded-xl">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={loading || count === 0}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left disabled:cursor-default"
      >
        <div>
          <h3 className="text-sm font-semibold text-neutral-50">{title}</h3>
          <p className="text-xs text-neutral-500 mt-0.5">{hint}</p>
        </div>
        <span
          className={`shrink-0 text-xs font-semibold rounded-full px-2.5 py-1 ${
            loading ? 'text-neutral-500' : neutral ? 'text-neutral-300 bg-neutral-800' : count === 0 ? 'text-emerald-500 bg-emerald-500/10' : 'text-amber-500 bg-amber-500/10'
          }`}
        >
          {loading ? tt('Kontrol ediliyor...') : count === 0 ? tt('Sorun yok') : <span className="inline-flex items-center gap-1">{tt('{0} kayıt', count)}<Icon name={open ? 'chevronUp' : 'chevronDown'} className="h-3 w-3" /></span>}
        </span>
      </button>
      {open && count === 0 && footer && <div className="px-4 pb-3">{footer}</div>}
      {open && count > 0 && (
        <div className="px-4 pb-4">
          {filters}
          <ul className="space-y-0.5 max-h-[50vh] overflow-y-auto">
            {visible.map((item) => (
              <li key={item.key} className="flex items-center gap-3 rounded-lg hover:bg-neutral-800 px-2.5 py-1 transition">
                <button
                  onClick={() => onOpenRow(item.row)}
                  className="flex-1 min-w-0 text-left text-sm text-neutral-300 hover:text-[#00c0fa] py-0.5 truncate"
                >
                  {item.label}
                </button>
                {item.tags.length > 0 && (
                  <span className="flex flex-wrap justify-end gap-1 shrink-0">
                    {item.tags.map((t) => (
                      <span
                        key={t.label}
                        className="inline-flex items-center gap-1 text-[11px] text-neutral-400 bg-neutral-800 border border-neutral-700 rounded px-1.5 py-0.5"
                      >
                        {t.label}
                        {t.onDismiss && (
                          <button
                            onClick={t.onDismiss}
                            title={t.dismissTitle}
                            aria-label={t.dismissTitle}
                            className={`text-neutral-500 leading-none ${t.undo ? 'hover:text-emerald-400' : 'hover:text-rose-400'}`}
                          >
                            <Icon name={t.undo ? 'refresh' : 'close'} className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </span>
                )}
                {item.action && (
                  <button
                    onClick={item.action.onClick}
                    disabled={item.action.disabled}
                    title={item.action.title}
                    className="shrink-0 text-[11px] text-[#7fdcff] border border-[#00c0fa]/50 hover:bg-[#00c0fa]/10 rounded px-1.5 py-0.5 transition disabled:opacity-50"
                  >
                    {item.action.label}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {items.length > MAX_SHOWN && (
            <button onClick={() => setShowAll((v) => !v)} className="mt-2 text-xs text-[#00c0fa] hover:underline px-2.5">
              {showAll ? tt('Daha az göster') : tt('Tümünü göster (+{0} kayıt daha)', items.length - MAX_SHOWN)}
            </button>
          )}
          {footer}
        </div>
      )}
    </div>
  )
}

// Artık veriler (v1.25): silinmiş kayıt/arşivlerden dosyalarda kalan TMDB eşleşmesi, bölümler, kadro, işaretler…
// Sunucu sayar (bkz. server/routes/orphans.js); geçmişten geri getirilebilecek kayıtlarınki korunur.
const ORPHAN_FILE_NAMES: Record<string, string> = {
  'tmdb.json': 'TMDB eşleşmesi',
  'episodes.json': 'Bölüm listesi',
  'cast.json': 'Oyuncu kadrosu',
  'watched.json': 'Bölüm işaretleri',
  'songs.json': 'Şarkılar',
  'progress.json': 'Yarım kalanlar',
  'planlar.json': 'Bitirme planları',
  'recent-watch.json': 'Son izlenenler',
  'koleksiyon.json': 'Koleksiyon sembolleri',
}
function OrphanSection() {
  const { activeProfileId } = useProfiles()
  const { confirm, notify } = useToast()
  const [data, setData] = useState<{ files: Record<string, number>; total: number; protected: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  // v1.28 (H7): sunucu cevap vermezse sonsuza kadar "Kontrol ediliyor..." kalıyordu
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const base = activeProfileId ? `/api/profiles/${activeProfileId}/orphans` : null
  useEffect(() => {
    if (!base) return
    let cancelled = false
    setFailed(false)
    fetch(base)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('orphans'))))
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [base, attempt])
  const total = data?.total ?? 0
  const clean = async () => {
    if (!base) return
    const ok = await confirm({
      message: tt('Silinmiş kayıtlardan kalan {0} artık veri temizlenecek. Geçmişten geri getirilebilecek kayıtlarınki korunur. Devam edilsin mi?', total),
      confirmLabel: tt('Temizle'),
    })
    if (!ok) return
    setBusy(true)
    try {
      const r = await fetch(`${base}/clean`, { method: 'POST' })
      if (!r.ok) throw new Error(tt('Temizlenemedi'))
      const out = (await r.json()) as { total: number }
      notify(tt('{0} artık veri temizlendi.', out.total), 'success')
      setData({ files: {}, total: 0, protected: data?.protected ?? 0 })
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Temizlenemedi'), 'danger')
    } finally {
      setBusy(false)
    }
  }
  if (failed && !data)
    return (
      <div className="border border-neutral-800 rounded-xl">
        <LoadError className="py-5" message={tt('Artık veriler kontrol edilemedi.')} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    )
  return (
    <div className="border border-neutral-800 rounded-xl">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={!data || total === 0}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left disabled:cursor-default"
      >
        <div>
          <h3 className="text-sm font-semibold text-neutral-50">{tt('Artık veriler')}</h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            {tt('Silinmiş kayıtlardan dosyalarda kalan bilgiler (TMDB eşleşmesi, bölümler, kadro…). Arşivini etkilemez; geçmişten geri getirilebilecek kayıtlarınki korunur.')}
          </p>
        </div>
        <span
          className={`shrink-0 text-xs font-semibold rounded-full px-2.5 py-1 ${
            !data ? 'text-neutral-500' : total === 0 ? 'text-emerald-500 bg-emerald-500/10' : 'text-neutral-300 bg-neutral-800'
          }`}
        >
          {!data ? tt('Kontrol ediliyor...') : total === 0 ? tt('Sorun yok') : <span className="inline-flex items-center gap-1">{tt('{0} artık', total)}<Icon name={open ? 'chevronUp' : 'chevronDown'} className="h-3 w-3" /></span>}
        </span>
      </button>
      {open && total > 0 && data && (
        <div className="px-4 pb-4">
          <ul className="space-y-0.5 mb-3">
            {Object.entries(data.files).map(([file, n]) => (
              <li key={file} className="flex items-center justify-between text-sm text-neutral-300 px-2.5 py-1">
                <span>{ORPHAN_FILE_NAMES[file] ? tt(ORPHAN_FILE_NAMES[file]) : file}</span>
                <span className="text-xs text-neutral-400">{n}</span>
              </li>
            ))}
          </ul>
          <button
            onClick={clean}
            disabled={busy}
            className="text-sm rounded-lg px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-100 disabled:opacity-50 transition"
          >
            {busy ? tt('Temizleniyor...') : tt('Temizle')}
          </button>
        </div>
      )}
    </div>
  )
}
