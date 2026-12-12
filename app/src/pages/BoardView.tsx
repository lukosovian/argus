import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { searchFold } from '../lib/search'
import RowEditorModal from '../components/RowEditorModal'
import MobileBoardList from '../components/mobile/MobileBoardList'
import MobileViewChips from '../components/mobile/MobileViewChips'
import { MOBILE } from '../lib/mobile/ui'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useBoard } from '../hooks/useBoard'
import { useBoards } from '../hooks/useBoards'
import { useRows } from '../hooks/useRows'
import { api, bulkJobApi, type BulkJob, type TmdbChoice } from '../lib/api'
import { careApi } from '../lib/api'
import TmdbChoiceModal from '../components/TmdbChoiceModal'
import {
  emptyRow,
  makeId,
  ratingAverage,
  titleText,
  type PropertyDef,
  type PropertyType,
  type PropertyValue,
  type Row,
  type Board,
  type SavedView,
} from '../types'
import MultiFilterEditor from '../components/MultiFilterEditor'
import { decodeConditions, encodeConditions, rowMatchesConditions, type FilterCondition } from '../lib/filters'
import { hasAnyImage } from '../lib/rowMeta'
import { ROLE_DEFS, assignRole, lockRolesForProperty, resolveRole, type RoleKey, type StatusKey } from '../lib/roles'
import BoardTable, { type BoardTableHandle } from '../components/BoardTable'
import { makeOptionTools } from '../components/table/optionTools'
import RowDetailModal from '../components/RowDetailModal'
import HealthCheckModal from '../components/HealthCheckModal'
import TableGuideModal from '../components/TableGuideModal'
import DiscoverModal from '../components/DiscoverModal'
import TmdbFillAdviceModal from '../components/TmdbFillAdviceModal'
import HistoryModal from '../components/HistoryModal'
import BulkUpdatePanel, { type BulkLogEntry, type BulkState } from '../components/BulkUpdatePanel'
import { beginBusy } from '../lib/busy'
import { useBulkJob } from '../components/table/useBulkJob'
import { restoreDeletedRows, runBatched } from '../components/table/batch'
import { downloadRowsCsv } from '../components/table/exportCsv'
import SavedViews from '../components/table/SavedViews'
import BoardGallery from '../components/BoardGallery'
import BoardKanban from '../components/table/BoardKanban'
import { useCellUndo, type CellChange, type UndoStep } from '../components/table/useCellUndo'
import { rawFromCopy, textToValue } from '../components/table/clipboard'
import { formatValue, propName } from '../lib/history'
import { isWatchedStatus, resolveStatusOption } from '../lib/roles'
import { entryTouches, isFullDate, isUnknownDate, isYearOnly } from '../lib/dateRange'
import { todayIso, type TableLayout } from '../types'
import { withQuietRating } from '../lib/quietRating'
import { isModalOpen, isPopoverOpen, isTypingTarget } from '../components/table/keys'
import ToggleSwitch from '../components/ToggleSwitch'
import Select from '../components/Select'
import { useToast } from '../hooks/useToast'
import { CHIP_OFF, CHIP_ON, PRIMARY_BUTTON, primaryButtonStyle, SECONDARY_BUTTON } from '../lib/theme'
import { OPTION_COLORS, PROPERTY_TYPE_LABELS, rowOrder } from '../types'
import { parseDateEntries, parseDateLoose } from '../lib/csvImport'
import { entryEnd } from '../lib/dateRange'
import { onDataChanged } from '../lib/dataEvents'
import {
  BulkRefreshIcon,
  ColumnsIcon,
  CompassIcon,
  FilterIcon,
  GearIcon,
  HealthIcon,
  HistoryIcon,
  InfoIcon,
  SearchIcon,
  SortIcon,
} from '../components/toolbarIcons'
import { useEscape } from '../hooks/useEscape'
import Icon from '../components/Icon'
import RowPeek, { readPeekOpen, writePeekOpen } from '../components/table/RowPeek'
import { tt, ttx } from '../lib/i18n'
import { COLUMN_NAMES, nameOf } from '../lib/names'
import EmptyState from '../components/EmptyState'
import PageSkeleton from '../components/Skeleton'

// v1.28: çizgi ikonlar ortak dolgulu ikonlara geçti
function CloseIcon() {
  return <Icon name="close" className="h-3.5 w-3.5" />
}

function ArrowLeftIcon() {
  return <Icon name="chevronLeft" className="h-4 w-4" />
}

// Doldurulan alan → o alanın sütun görevi (Genel Güncelleme öncesi "tablonda bu sütun yok" listesi için).
const FIELD_ROLE: Record<string, RoleKey> = {
  kategori: 'kategori',
  orjinalAdi: 'orjinalAdi',
  vizyonTarihi: 'vizyon',
  sinopsis: 'sinopsis',
  poster: 'poster',
  banner: 'banner',
  tur: 'tur',
  ulke: 'ulke',
  yonetmen: 'yonetmen',
  sure: 'sure',
  yasSiniri: 'yas',
  video: 'video',
  kadro: 'oyuncular',
}

// Tabloda sütunu hiç olmayan alanlar ("kullanma" diye bilerek kapatılmış görevler hariç).
// Bir alanın şu an yazdığı sütun (görevinden ya da adından) ve yazabileceği uygun sütunlar.
// Kullanıcı "adamın sütun adı farklı olabilir (ör. Sinopsis yerine Özet)" dedi — dişli menüsünde
// ve Genel Güncelleme öncesi pencerede hangi sütuna yazılacağı seçilebiliyor.
function fieldColumn(board: Board, key: string): PropertyDef | undefined {
  if (key === 'kapakAdi') {
    return (
      board.properties.find((p) => p.type === 'image' && p.id === board.titleImagePropertyId) ??
      board.properties.find((p) => p.type === 'image' && p.name.trim().toLocaleLowerCase('tr') === 'kapak adı')
    )
  }
  const role = FIELD_ROLE[key]
  return role ? resolveRole(board, role) : undefined
}

function fieldCandidates(board: Board, key: string): PropertyDef[] {
  const types: PropertyType[] = key === 'kapakAdi' ? ['image'] : (ROLE_DEFS.find((d) => d.key === FIELD_ROLE[key])?.types ?? [])
  return board.properties.filter((p) => p.id !== board.titlePropertyId && types.includes(p.type))
}

function missingFillColumns(board: Board): { key: string; label: string }[] {
  return FETCHABLE_FIELDS.filter((f) => {
    if (f.key === 'kapakAdi') {
      return !board.properties.some(
        (p) => p.type === 'image' && (p.id === board.titleImagePropertyId || p.name.trim().toLocaleLowerCase('tr') === 'kapak adı'),
      )
    }
    const role = FIELD_ROLE[f.key]
    if (!role || board.roles?.[role] === null) return false
    return !resolveRole(board, role)
  })
}

const FETCHABLE_FIELDS: { key: string; label: string }[] = [
  { key: 'kategori', label: tt('Kategori') },
  { key: 'orjinalAdi', label: tt('Orjinal Adı') },
  { key: 'vizyonTarihi', label: tt('Vizyon Tarihi') },
  { key: 'sinopsis', label: tt('Sinopsis') },
  { key: 'poster', label: tt('Poster') },
  { key: 'banner', label: tt('Banner') },
  { key: 'kapakAdi', label: tt('Kapak Adı (logo)') },
  { key: 'tur', label: tt('Tür') },
  { key: 'ulke', label: tt('Ülke') },
  { key: 'yonetmen', label: tt('Yönetmen') },
  { key: 'sure', label: tt('Süre') },
  { key: 'yasSiniri', label: tt('Yaş Sınırı') },
  { key: 'video', label: tt('Fragman') },
  { key: 'sezonlar', label: tt('Sezon/Bölüm listesi (dizi)') },
  { key: 'kadro', label: tt('Oyuncular/Kadro') },
  // Sütun değil, davranış: kullanıcı "başlık konusu herkes için bir seçenek olsun" dedi (yeni kullanıcı
  // denemesinde "Pulp Fiction" gibi bilerek İngilizce yazılan adlar "Ucuz Roman" oluyordu).
  { key: 'turkceAdi', label: tt('Başlığı Türkçe adla değiştir (varsayılan kapalı)') },
]
// Bir sütuna yazmayan alanlar (sütun seçimi yok)
const NO_COLUMN_FIELDS = new Set(['sezonlar', 'turkceAdi'])

// "API eşitle" (tek satır yenile düğmesi ve toplu "Genel Güncelleme") hangi alanları doldursun — kullanıcı
// kimi sütunu TMDB'nin hiç ellememesini isteyebilir (ör. elle özenle yazdığı bir Sinopsis'in
// yerine TMDB'ninkinin gelmesini istemeyebilir, ya da o sütunu hiç kullanmıyordur). Aynı
// localStorage deseni (bkz. ColumnVisibilityPopover): arşive özel, kalıcı.
// Her alanın ARGUS'ta nerede işe yaradığı — dişli menüsünde küçük açıklama olarak.
const FIELD_HINTS: Record<string, string> = {
  kategori: tt('Film mi dizi mi — arama da daha isabetli olur'),
  orjinalAdi: tt('TMDB aramasında kullanılır'),
  vizyonTarihi: tt('Yıl, sıralama ve istatistikler'),
  sinopsis: tt('Detay penceresi, vitrin ve Ne İzlesem özeti'),
  poster: tt('Kartlar, Ne İzlesem ve detay penceresi'),
  banner: tt('Vitrin ve detay penceresinin büyük görseli'),
  kapakAdi: tt('Vitrinde ve detayda adın yerine çıkan logo'),
  tur: tt('Filtreler, otomatik satırlar, modlar, istatistikler'),
  ulke: tt('Filtreler, otomatik satırlar, istatistikler'),
  yonetmen: tt('Detay penceresi ve arama'),
  sure: tt('Detay, vitrin ve toplam izleme süresi'),
  yasSiniri: tt('Yaş sınırı rozeti'),
  video: tt('Vitrinde ve detayda oynayan fragman'),
  sezonlar: tt('Bölümler, bölüm işaretleme, Yeni Bölümler satırı'),
  kadro: tt('Oyuncu fotoğrafları, oyuncuya göre filtre'),
  turkceAdi: tt('Adı İngilizce ya da orijinal diliyle yazdıysan TMDB\'deki Türkçe adı gelir (Pulp Fiction → Ucuz Roman)'),
}

// "API'den hangi alanlar çekilsin" (dişli). Kullanıcı "daha anlaşılır olsun, kullanıcıda olmayan
// sütunların yanında 'sende yok, ekle' olsun" dedi: her alanın ne işe yaradığı yazıyor, tabloda
// sütunu olmayanlarda tek tıkla ekleme var, hepsini açmak da tek tık.
function TmdbFieldsPopover({
  excludedKeys,
  onToggle,
  onOpenAll,
  board,
  onSetColumn,
  overwriteExisting,
  onToggleOverwrite,
}: {
  excludedKeys: Set<string>
  onToggle: (key: string) => void
  onOpenAll: () => void
  board: Board
  // propertyId ya da '__new__' (yeni sütun ekle)
  onSetColumn: (key: string, propertyId: string) => void
  overwriteExisting: boolean
  onToggleOverwrite: () => void
}) {
  const [open, setOpen] = useState(false)
  useEscape(open, () => setOpen(false))
  const closedCount = FETCHABLE_FIELDS.filter((f) => f.key !== 'turkceAdi' && excludedKeys.has(f.key)).length
  const unmapped = FETCHABLE_FIELDS.filter((f) => !NO_COLUMN_FIELDS.has(f.key) && !fieldColumn(board, f.key))

  return (
    <div className="relative">
      <ToolbarIconButton
        onClick={() => setOpen((v) => !v)}
        title={tt('TMDB\'den neler gelsin — Güncelle ve Genel Güncelleme\'nin dolduracağı alanlar')}
        active={excludedKeys.size > 0 || overwriteExisting || unmapped.length > 0}
      >
        <GearIcon />
      </ToolbarIconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-40 w-[22rem] max-w-[calc(100vw-2rem)] bg-neutral-900 border border-neutral-800 rounded-xl shadow-lg">
            <div className="p-3 border-b border-neutral-800">
              <p className="text-sm font-semibold text-neutral-100">{tt('TMDB\'den neler gelsin?')}</p>
              <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                {tt('"Güncelle" ve "Genel Güncelleme" açık olan alanları doldurur; her birinin altında hangi sütununa yazacağı var, istersen değiştir. Önerimiz hepsinin açık olması — ARGUS en iyi böyle çalışır ve görünür.')}
              </p>
              <div className="flex items-center gap-3 mt-2 text-xs">
                <span className={closedCount ? 'text-amber-400' : 'text-emerald-400'}>
                  {closedCount ? (
                    tt('{0} alan kapalı', closedCount)
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Icon name="check" className="h-3.5 w-3.5" />
                      {tt('Hepsi açık')}
                    </span>
                  )}
                </span>
                {unmapped.length > 0 && <span className="text-amber-400">{ttx('{0} alanın sütunu yok', unmapped.length)}</span>}
                {closedCount > 0 && (
                  <button onClick={onOpenAll} className="ml-auto text-[#00c0fa] hover:underline">
                    {tt('Hepsini aç')}
                  </button>
                )}
              </div>
            </div>
            <div className="max-h-[22rem] overflow-y-auto p-1.5 space-y-0.5">
              {FETCHABLE_FIELDS.map((f) => {
                const on = !excludedKeys.has(f.key)
                const col = NO_COLUMN_FIELDS.has(f.key) ? undefined : fieldColumn(board, f.key)
                const cands = NO_COLUMN_FIELDS.has(f.key) ? [] : fieldCandidates(board, f.key)
                return (
                  <div key={f.key} className="px-2 py-2 rounded-md hover:bg-neutral-800/70">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm truncate ${on ? 'text-neutral-200' : 'text-neutral-500'}`}>{f.label}</p>
                        <p className="text-[11px] text-neutral-500 truncate">{FIELD_HINTS[f.key]}</p>
                      </div>
                      <ToggleSwitch checked={on} onChange={() => onToggle(f.key)} label={f.label} />
                    </div>
                    {on && !NO_COLUMN_FIELDS.has(f.key) && (
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="text-[11px] text-neutral-500 shrink-0">{tt('→ Yazdığı sütun')}</span>
                        <Select
                          value={col?.id ?? ''}
                          onChange={(v) => onSetColumn(f.key, v)}
                          placeholder={cands.length ? tt('Seçilmedi') : tt('Sende yok')}
                          options={[...cands.map((c) => ({ value: c.id, label: c.name })), { value: '__new__', label: tt('+ Yeni "{0}" sütunu ekle', f.key === 'kapakAdi' ? tt('Kapak Adı') : ROLE_DEFS.find((d) => d.key === FIELD_ROLE[f.key])?.defaultName ?? f.label) }]}
                          className="flex-1 min-w-0"
                        />
                        {!col && <span className="text-[10px] text-amber-400 shrink-0">{cands.length ? tt('seç') : 'yok'}</span>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <div className="flex items-center justify-between gap-2 p-3 border-t border-neutral-800">
              <span>
                <span className="block text-sm text-neutral-300">{tt('Dolu alanları da güncelle')}</span>
                <span className="block text-[11px] text-neutral-500">{tt('Kapalıyken sadece boş alanlar doldurulur, yazdıkların ezilmez.')}</span>
              </span>
              <ToggleSwitch checked={overwriteExisting} onChange={onToggleOverwrite} label={tt('Dolu alanları da güncelle')} />
            </div>
          </div>
        </>
      )}
    </div>
  )
}

type BulkMode = 'fill' | 'bolum'
type BulkScope = 'all' | 'visible' | 'selected'

// Genel Güncelleme düğmesinin menüsü: ne yapılsın (eksikleri doldur / sadece bölümleri yenile) ve hangi
// kayıtlara (bütün arşiv / filtreyle-aramayla görünenler / tabloda seçilenler).
function BulkUpdatePopover({
  total,
  visible,
  selected,
  overwrite,
  onStart,
}: {
  total: number
  // Filtre ya da arama yoksa null (görünenler = bütün arşiv)
  visible: number | null
  selected: number
  overwrite: boolean
  onStart: (mode: BulkMode, scope: BulkScope) => void
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<BulkMode>('fill')
  const [scope, setScope] = useState<BulkScope>('all')
  useEscape(open, () => setOpen(false))
  function toggle() {
    if (!open) setScope(selected > 0 ? 'selected' : visible !== null ? 'visible' : 'all')
    setOpen((v) => !v)
  }
  const choice = (active: boolean) =>
    `w-full text-left rounded-lg border px-3 py-2 transition ${
      active ? 'border-[#00c0fa]/60 bg-[#00c0fa]/10' : 'border-neutral-800 hover:border-neutral-700 hover:bg-neutral-800/60'
    }`
  const dot = (active: boolean) => (
    <span className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${active ? 'border-[#00c0fa] bg-[#00c0fa]/40' : 'border-neutral-600'}`} />
  )
  const scopes: { key: BulkScope; label: string; count: number }[] = [
    { key: 'all', label: tt('Bütün arşiv'), count: total },
    ...(visible !== null ? [{ key: 'visible' as const, label: tt('Görünen kayıtlar (filtre/arama)'), count: visible }] : []),
    ...(selected > 0 ? [{ key: 'selected' as const, label: tt('Seçili kayıtlar'), count: selected }] : []),
  ]

  return (
    <div className="relative">
      <ToolbarIconButton onClick={toggle} title={tt('Genel Güncelleme — TMDB\'den toplu doldur ya da bölümleri yenile')} active={open}>
        <BulkRefreshIcon />
      </ToolbarIconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-40 w-[20rem] max-w-[calc(100vw-2rem)] bg-neutral-900 border border-neutral-800 rounded-xl shadow-lg p-3 space-y-3">
            <div>
              <p className="text-sm font-semibold text-neutral-100">{tt('Genel Güncelleme')}</p>
              <p className="text-xs text-neutral-500 mt-0.5">{tt('TMDB\'den ne gelsin, hangi kayıtlara?')}</p>
            </div>
            <div className="space-y-1.5">
              <button onClick={() => setMode('fill')} className={choice(mode === 'fill')}>
                <span className="flex gap-2.5">
                  {dot(mode === 'fill')}
                  <span>
                    <span className="block text-sm text-neutral-200">{overwrite ? tt('Bütün bilgileri güncelle') : tt('Eksik bilgileri doldur')}</span>
                    <span className="block text-[11px] text-neutral-500 leading-snug">
                      {overwrite
                        ? tt('"Dolu alanları da güncelle" açık: dolu alanların üzerine de TMDB\'nin güncel bilgisi yazılır')
                        : tt('Poster, sinopsis, ülke… boş olanlar dolar (dişli menüsünde açık alanlar)')}
                    </span>
                  </span>
                </span>
              </button>
              <button onClick={() => setMode('bolum')} className={choice(mode === 'bolum')}>
                <span className="flex gap-2.5">
                  {dot(mode === 'bolum')}
                  <span>
                    <span className="block text-sm text-neutral-200">{tt('Sadece bölümleri yenile')}</span>
                    <span className="block text-[11px] text-neutral-500 leading-snug">
                      {tt('Dizilerin sezon/bölüm listesi yenilenir, yeni çıkan bölümler gelir. Başka hiçbir şey değişmez; filmler atlanır.')}
                    </span>
                  </span>
                </span>
              </button>
            </div>
            {scopes.length > 1 && (
              <div>
                <p className="text-[11px] uppercase tracking-wide text-neutral-500 mb-1.5">{tt('Hangi kayıtlar?')}</p>
                <div className="space-y-1">
                  {scopes.map((s) => (
                    <button key={s.key} onClick={() => setScope(s.key)} className={choice(scope === s.key)}>
                      <span className="flex items-center gap-2.5">
                        {dot(scope === s.key)}
                        <span className="flex-1 text-sm text-neutral-200">{s.label}</span>
                        <span className="text-xs text-neutral-500 tabular-nums">{s.count}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              onClick={() => {
                setOpen(false)
                onStart(mode, scopes.some((s) => s.key === scope) ? scope : 'all')
              }}
              style={primaryButtonStyle}
              className={`w-full text-sm px-3 py-2 rounded-lg ${PRIMARY_BUTTON}`}
            >
              {tt('Başlat')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// Toolbar ikon butonları (arama/filtre/sırala) için ortak görünüm — ikisi de "kapalıyken
// ikon, tıklanınca genişleyen" mantığıyla çalışıyor (bkz. GlobalSearch.tsx'teki aynı desen).
// Kullanıcı ikonların ne işe yaradığının belli olmadığını söyleyince (26 Eylül 2026) üzerine gelince
// altta küçük bir ad etiketi çıkıyor — tarayıcının geç açılan kendi ipucu (title) yerine anında.
// Kullanıcı "arşivdeki tablonun bir yerine en alta in ve en üste çık butonu eklensin" dedi. Sol altta
// (sağ alt bildirimlerin yeri), sayfa kaydırılabilecek kadar uzunsa görünüyor.
// En üstte "Yenile" (kullanıcı "yukarı aşağı okunun üstüne sayfayı yenileme ekle" dedi): arşivi ve kayıtları
// sunucudan yeniden okur — başka bir pencerede/ARGUS'ta yapılan değişiklikler gelsin; kaldığın yerde kalırsın.
function ScrollEndsButtons({ onRefresh }: { onRefresh: () => Promise<void> }) {
  const [refreshing, setRefreshing] = useState(false)
  const [scrollable, setScrollable] = useState(false)
  // v1.28: eskiden sayfa uzunluğu her saniye ölçülüyordu; artık sadece sayfa boyu ya da pencere değişince
  useEffect(() => {
    const check = () => setScrollable(document.documentElement.scrollHeight > window.innerHeight + 200)
    check()
    // html/body/#root %100 boyda — içerik uzayınca boyu değişen #root'un ilk çocuğu gözleniyor
    const ro = new ResizeObserver(check)
    const root = document.getElementById('root')
    ro.observe(root?.firstElementChild ?? document.body)
    // satır eklenince/süzülünce de (ResizeObserver kaçırırsa) yeniden ölç
    let raf = 0
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(check)
    })
    if (root) mo.observe(root, { childList: true, subtree: true })
    window.addEventListener('resize', check)
    return () => {
      mo.disconnect()
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('resize', check)
    }
  }, [])
  const btn =
    'h-9 w-9 flex items-center justify-center rounded-full bg-neutral-900/90 border border-neutral-700 text-neutral-300 hover:text-[#00c0fa] hover:border-[#00c0fa]/60 shadow-lg shadow-black/40 backdrop-blur-sm transition'
  const arrow = (up: boolean) => <Icon name={up ? 'arrowUp' : 'arrowDown'} className="h-4 w-4" />
  // v1.28: en alttaki satırların seçim kutularının üstüne biniyordu — düğmeler biraz daha kenara alındı ve
  // tablonun altına boşluk bırakıldı (BoardTable'ın altındaki h-36), en alta inince son satırlar düğmelerin üstünde kalıyor.
  return (
    <div className="fixed left-2 bottom-6 z-40 flex flex-col gap-2">
      <button
        onClick={async () => {
          if (refreshing) return
          setRefreshing(true)
          try {
            await onRefresh()
          } finally {
            setRefreshing(false)
          }
        }}
        title={tt('Sayfayı yenile')}
        aria-label={tt('Sayfayı yenile')}
        className={btn}
      >
        <Icon name="refresh" className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
      </button>
      {scrollable && (
        <>
          <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} title={tt('En üste çık')} aria-label={tt('En üste çık')} className={btn}>
            {arrow(true)}
          </button>
          <button
            onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })}
            title={tt('En alta in')}
            aria-label={tt('En alta in')}
            className={btn}
          >
            {arrow(false)}
          </button>
        </>
      )}
    </div>
  )
}

function ToolbarIconButton({
  onClick,
  title,
  active,
  badge,
  children,
}: {
  onClick: () => void
  title: string
  active?: boolean
  // v1.28: köşede küçük sayı rozeti (ör. Sağlık Kontrolü'ndeki sorun sayısı); 0 ya da boşsa görünmez
  badge?: number
  children: React.ReactNode
}) {
  const short = title.split(' — ')[0]
  return (
    <span className="relative group/tip inline-flex">
      <button
        onClick={onClick}
        aria-label={title}
        className={`h-9 w-9 flex items-center justify-center rounded-lg transition ${
          active ? 'text-[#00c0fa] bg-[#015eea]/10' : 'text-neutral-400 hover:text-[#00c0fa] hover:bg-neutral-800'
        }`}
      >
        {children}
      </button>
      {badge ? (
        <span aria-hidden className="pointer-events-none absolute -right-0.5 -top-0.5 min-w-4 h-4 rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-4 text-center tabular-nums text-white">
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
      {/* v1.28: ipucu klavyeyle odaklanınca da görünür (eskiden sadece fareyle) */}
      <span className="pointer-events-none absolute left-1/2 top-full mt-1.5 -translate-x-1/2 z-40 whitespace-nowrap rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-[11px] text-neutral-200 shadow-lg opacity-0 group-hover/tip:opacity-100 group-has-[:focus-visible]/tip:opacity-100 transition-opacity delay-150">
        {short}
      </span>
    </span>
  )
}

function ToolbarDivider() {
  return <span aria-hidden className="mx-1 h-6 w-px bg-neutral-800" />
}

// v1.28: dolgulu çubuklar (çizgi ikon yerine)
function DensityIcon({ roomy }: { roomy: boolean }) {
  const ys = roomy ? [4, 10.5, 17] : [3.5, 8.25, 13, 17.75]
  const h = roomy ? 3 : 2.5
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden>
      {ys.map((y) => (
        <rect key={y} x="3.5" y={y} width="17" height={h} rx="1.2" />
      ))}
    </svg>
  )
}

// Tablo / Galeri / Pano seçimi (v1.26, A9/A10)
function LayoutSwitch({ value, onChange }: { value: TableLayout; onChange: (v: TableLayout) => void }) {
  // v1.28: dolgulu ikonlar (pano: üç farklı boyda dolgulu sütun)
  const items: { key: TableLayout; label: string; icon: React.ReactNode }[] = [
    { key: 'tablo', label: tt('Tablo'), icon: <Icon name="table" className="h-4 w-4" /> },
    { key: 'galeri', label: tt('Galeri — afiş duvarı'), icon: <Icon name="grid" className="h-4 w-4" /> },
    {
      key: 'pano',
      label: tt('Pano — kartları sürükleyerek durum değiştir'),
      icon: (
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden>
          <rect x="3.5" y="4" width="4.5" height="16" rx="1.2" />
          <rect x="9.75" y="4" width="4.5" height="10" rx="1.2" />
          <rect x="16" y="4" width="4.5" height="13" rx="1.2" />
        </svg>
      ),
    },
  ]
  return (
    <div className="flex items-center rounded-lg border border-neutral-800 bg-neutral-900 p-0.5" role="radiogroup" aria-label={tt('Görünüm')}>
      {items.map((it) => (
        <button
          key={it.key}
          role="radio"
          aria-checked={value === it.key}
          onClick={() => onChange(it.key)}
          title={it.label}
          className={`h-8 w-8 flex items-center justify-center rounded-md transition ${value === it.key ? 'bg-neutral-700 text-[#7fdcff]' : 'text-neutral-500 hover:text-neutral-100'}`}
        >
          {it.icon}
        </button>
      ))}
    </div>
  )
}

// Sırala menüsündeki "Son eklenen" / "Son düzenlenen" (G7) — sütun değil, kaydın kendi zamanı
const META_SORT_CREATED = '__eklendi__'
const META_SORT_UPDATED = '__duzenlendi__'

const SORTABLE_TYPES = new Set<PropertyType>(['text', 'longtext', 'url', 'number', 'date', 'multidate', 'select', 'multiselect', 'rating', 'checkbox'])

// Farklı sütun tiplerini tek bir karşılaştırılabilir değere indirger — sıralama butonunun
// "neye göre sıralayacağını seçeceğim" ihtiyacı için, tip bazlı tek bir yer.
function sortValue(row: Row, property: PropertyDef, lastEpisode?: string): string | number | boolean {
  const v = row.values[property.id]
  if (property.type === 'rating') return ratingAverage(v, property) ?? -Infinity
  if (property.type === 'number') return typeof v === 'number' ? v : -Infinity
  if (property.type === 'checkbox') return Boolean(v)
  // En son (en büyük) tarihe göre sıralanır — ISO ("YYYY-MM-DD") string'ler zaten
  // sözlüksel sırayla kronolojik sırayla aynı, ekstra bir tarih ayrıştırmaya gerek yok.
  if (property.type === 'multidate') {
    const dates = Array.isArray(v) ? (v as string[]).map(entryEnd) : []
    // Dizide bölümlere girilmiş en son tarih de sayılır (tabloda görünen tarihle aynı)
    if (lastEpisode) dates.push(lastEpisode)
    return dates.length > 0 ? dates.slice().sort().at(-1)! : ''
  }
  // Seçimlerde seçeneklerin sütundaki kendi sırası (ör. İzlenecek → İzleniyor → İzlendi), alfabetik değil.
  // Çoklu seçimde kaydın en öndeki seçeneği sayılır. Seçeneği olmayan (boş) kayıt en sonda.
  if (property.type === 'select' || property.type === 'multiselect') {
    const ids = Array.isArray(v) ? (v as string[]) : typeof v === 'string' && v ? [v] : []
    let best = Infinity
    for (const id of ids) {
      const i = property.options?.findIndex((o) => o.id === id) ?? -1
      if (i >= 0 && i < best) best = i
    }
    return best === Infinity ? -Infinity : best
  }
  return typeof v === 'string' ? v.toLocaleLowerCase('tr') : ''
}

// Kendi taslak state'ini kendi içinde tutuyor — böylece isim yazılırken tetiklenen
// render sadece bu küçük input'u etkiliyor, binlerce oyuncu seçeneğini tarayan koca
// tabloyu (BoardTable) her tuş vuruşunda yeniden render etmiyor.
function BoardNameInput({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)

  function commit() {
    if (draft !== null && draft.trim() && draft !== name) onSave(draft.trim())
    setDraft(null)
  }

  return (
    <input
      value={draft ?? name}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className="text-xl font-semibold text-neutral-50 bg-transparent outline-none border-b border-transparent hover:border-neutral-700 focus:border-neutral-500 w-full min-w-0"
    />
  )
}

// Aynı sebepten BoardNameInput gibi kendi taslağını tutuyor: `onSearch` her tuş vuruşunda
// değil, 200ms'lik bir yazma duraklamasından sonra tetikleniyor — kutu anında yazılabilir
// kalırken, 837 satırı filtreleyip koca (memoize edilmemiş) BoardTable'ı yeniden render
// eden asıl pahalı iş yazarken değil, yazma durunca bir kere çalışıyor. Daha önce denenen
// `useDeferredValue` tek başına yetmedi — React'in "acil" render geçişi (input'u güncelleyen)
// BoardTable'ı hâlâ senkron olarak (memo'lanmamış bir bileşen olduğu için) tekrar çağırıyordu;
// gerçek çözüm BoardView'ın kendisinin her tuş vuruşunda hiç re-render olmaması.
// Tıklanmadan sadece bir büyüteç ikonu olarak durur — ana sayfadaki GlobalSearch ile aynı mantık.
// `focusSignal` her arttığında kutu açılıp imleç içine konur ("/" kısayolu, v1.25).
function TableSearchInput({ onSearch, initial = '', focusSignal = 0 }: { onSearch: (value: string) => void; initial?: string; focusSignal?: number }) {
  const [open, setOpen] = useState(Boolean(initial))
  const [draft, setDraft] = useState(initial)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [seenSignal, setSeenSignal] = useState(focusSignal)
  if (focusSignal !== seenSignal) {
    setSeenSignal(focusSignal)
    if (!open) setOpen(true)
  }
  useEffect(() => {
    if (!focusSignal) return
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [focusSignal])

  function handleChange(value: string) {
    setDraft(value)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => onSearch(value), 200)
  }

  function close() {
    if (timerRef.current) clearTimeout(timerRef.current)
    setDraft('')
    onSearch('')
    setOpen(false)
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  if (!open) {
    return (
      <ToolbarIconButton onClick={() => setOpen(true)} title={tt('Ara')}>
        <SearchIcon />
      </ToolbarIconButton>
    )
  }

  return (
    <div className="relative flex items-center">
      <input
        ref={inputRef}
        autoFocus
        value={draft}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && close()}
        placeholder={tt('Ara...')}
        className="bg-neutral-900 border border-neutral-700 rounded-lg pl-3 pr-8 py-1.5 text-sm text-neutral-100 outline-none focus:border-[#00c0fa] w-48"
      />
      <button
        onClick={close}
        title={tt('Aramayı kapat')}
        className="absolute right-2 h-5 w-5 flex items-center justify-center rounded-full text-neutral-500 hover:text-neutral-50 hover:bg-neutral-700 transition"
      >
        <CloseIcon />
      </button>
    </div>
  )
}

// Filtre de aynı şekilde kapalıyken bir huni ikonu, tıklayınca aşağı açılan bir panelde
// çoklu / ters filtre (bkz. MultiFilterEditor). Bir filtre aktifken ikon mavi kalıyor
// (uygulanmış olduğunu hatırlatmak için) — panel kapalı olsa bile.
function FilterPopover({
  board,
  conditions,
  onChange,
}: {
  board: Board
  conditions: FilterCondition[]
  onChange: (c: FilterCondition[]) => void
}) {
  const [open, setOpen] = useState(false)
  useEscape(open, () => setOpen(false))
  return (
    <div className="relative">
      <ToolbarIconButton onClick={() => setOpen((v) => !v)} title={tt('Filtrele')} active={conditions.length > 0}>
        <FilterIcon />
      </ToolbarIconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-40 w-80 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto bg-neutral-900 border border-neutral-800 rounded-xl p-3 shadow-lg">
            <p className="text-sm font-semibold text-neutral-100 mb-2">{tt('Filtrele')}</p>
            <MultiFilterEditor
              board={board}
              conditions={conditions}
              onChange={onChange}
              compact
              ranges
              emptyText={tt('Bir sütunu aç: seçimlerde göstermek istediklerine bir kez (✓), gizlemek istediklerine iki kez (✕) tıkla; puan ve tarihlerde aralık seç, her sütunda boş / dolu olanları ayır.')}
            />
          </div>
        </>
      )}
    </div>
  )
}

// Sıralama da aynı ikon+panel deseninde: hangi sütuna göre (ve hangi yönde) sıralanacağı.
function SortPopover({
  sortableProps,
  sortPropertyId,
  sortDirection,
  onChange,
}: {
  sortableProps: PropertyDef[]
  sortPropertyId: string | null
  sortDirection: 'asc' | 'desc'
  onChange: (propertyId: string | null, direction: 'asc' | 'desc') => void
}) {
  const [open, setOpen] = useState(false)
  useEscape(open, () => setOpen(false))
  if (sortableProps.length === 0) return null

  return (
    <div className="relative">
      <ToolbarIconButton onClick={() => setOpen((v) => !v)} title={tt('Sırala')} active={Boolean(sortPropertyId)}>
        <SortIcon />
      </ToolbarIconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-40 w-56 bg-neutral-900 border border-neutral-800 rounded-xl p-2 shadow-lg space-y-2">
            {sortPropertyId && (
              <div className="flex gap-1 px-1">
                <button
                  onClick={() => onChange(sortPropertyId, 'asc')}
                  className={`flex-1 text-xs rounded-lg px-2 py-1 transition ${
                    sortDirection === 'asc' ? 'bg-neutral-700 text-neutral-50' : 'bg-neutral-800 text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {tt('Artan')}
                </button>
                <button
                  onClick={() => onChange(sortPropertyId, 'desc')}
                  className={`flex-1 text-xs rounded-lg px-2 py-1 transition ${
                    sortDirection === 'desc' ? 'bg-neutral-700 text-neutral-50' : 'bg-neutral-800 text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {tt('Azalan')}
                </button>
              </div>
            )}
            <div className="max-h-52 overflow-y-auto space-y-0.5">
              <button
                onClick={() => onChange(null, sortDirection)}
                className={`block w-full text-left text-xs rounded-lg px-2 py-1.5 transition ${
                  !sortPropertyId ? 'bg-neutral-700 text-neutral-50' : 'text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                {tt('Varsayılan (eklenme sırası)')}
              </button>
              {/* G7: kaydın kendi zamanları — az önce eklenen / değiştirilen kaydı bulmak için (en yeni üstte) */}
              {(
                [
                  [META_SORT_CREATED, tt('Son eklenen')],
                  [META_SORT_UPDATED, tt('Son düzenlenen')],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => onChange(key, sortPropertyId === key ? sortDirection : 'desc')}
                  className={`block w-full text-left text-xs rounded-lg px-2 py-1.5 transition ${
                    sortPropertyId === key ? 'bg-neutral-700 text-neutral-50' : 'text-neutral-300 hover:bg-neutral-800'
                  }`}
                >
                  {label}
                </button>
              ))}
              <div className="my-1 border-t border-neutral-800" />
              {sortableProps.map((p) => (
                <button
                  key={p.id}
                  onClick={() => onChange(p.id, sortDirection)}
                  className={`block w-full text-left text-xs rounded-lg px-2 py-1.5 transition ${
                    sortPropertyId === p.id ? 'bg-neutral-700 text-neutral-50' : 'text-neutral-300 hover:bg-neutral-800'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

// "…" menüsü (v1.25): CSV olarak dışa aktarma, bir Seçim sütununa göre gruplama ve alt özet satırı.
function TableMorePopover({
  exportCount,
  exportSelected,
  onExport,
  groupOptions,
  groupById,
  onGroupBy,
  showFooter,
  onToggleFooter,
}: {
  exportCount: number
  exportSelected: boolean
  onExport: () => void
  groupOptions: PropertyDef[]
  groupById: string | null
  onGroupBy: (propertyId: string | null) => void
  showFooter: boolean
  onToggleFooter: () => void
}) {
  const [open, setOpen] = useState(false)
  useEscape(open, () => setOpen(false))
  const opt = (active: boolean) =>
    `block w-full text-left text-xs rounded-lg px-2 py-1.5 transition ${active ? 'bg-neutral-700 text-neutral-50' : 'text-neutral-300 hover:bg-neutral-800'}`
  return (
    <div className="relative">
      <ToolbarIconButton onClick={() => setOpen((v) => !v)} title={tt('Diğer — CSV olarak indir, grupla, özet satırı')} active={Boolean(groupById)}>
        <Icon name="more" className="h-4 w-4" />
      </ToolbarIconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-40 w-64 bg-neutral-900 border border-neutral-800 rounded-xl p-2 shadow-lg space-y-2">
            <button
              onClick={() => {
                setOpen(false)
                onExport()
              }}
              className="w-full text-left rounded-lg px-2 py-2 hover:bg-neutral-800 transition"
            >
              <span className="block text-sm text-neutral-200">{tt('CSV olarak indir')}</span>
              <span className="block text-[11px] text-neutral-500">
                {exportSelected ? tt('Seçili {0} kayıt, görünen sütunlarla (Excel\'de açılır)', exportCount) : tt('Görünen {0} kayıt, görünen sütunlarla (Excel\'de açılır)', exportCount)}
              </span>
            </button>
            <div className="border-t border-neutral-800 pt-2">
              <p className="text-[11px] uppercase tracking-wide text-neutral-500 px-2 mb-1">{tt('Grupla')}</p>
              {groupOptions.length === 0 ? (
                <p className="text-[11px] text-neutral-500 px-2">{tt('Gruplamak için bir Seçim sütunu gerekiyor (ör. Durum, Kategori).')}</p>
              ) : (
                <div className="max-h-44 overflow-y-auto space-y-0.5">
                  <button onClick={() => onGroupBy(null)} className={opt(!groupById)}>
                    {tt('Gruplama yok')}
                  </button>
                  {groupOptions.map((p) => (
                    <button key={p.id} onClick={() => onGroupBy(p.id)} className={opt(groupById === p.id)}>
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-neutral-800 pt-2 px-2">
              <span>
                <span className="block text-sm text-neutral-300">{tt('Alt özet satırı')}</span>
                <span className="block text-[11px] text-neutral-500">{tt('Kayıt sayısı, ortalamalar, boş hücreler')}</span>
              </span>
              <ToggleSwitch checked={showFooter} onChange={onToggleFooter} label={tt('Alt özet satırı')} />
            </div>
          </div>
        </>
      )}
    </div>
  )
}

// Yavaşlık şikayeti üzerine eklendi: özellikle görsel sütunları (Banner/Poster/KAPAK ADI) her
// satırda birer <img> yüklüyor — kullanıcı istemediği sütunları burada kapatıp tabloyu daha
// hafif tutabilir. Aynı ikon+panel deseninde (bkz. Filtre/Sırala), her sütun için bir onay
// kutusu. Başlık sütunu listede yok — kapatılabilir bir şey değil, tablonun kimliği o.
function ColumnVisibilityPopover({
  columns,
  hiddenIds,
  onToggle,
  addedOn,
  onToggleAdded,
}: {
  columns: PropertyDef[]
  hiddenIds: Set<string>
  onToggle: (propertyId: string) => void
  // Otomatik "Eklendi" sütunu (G7)
  addedOn?: boolean
  onToggleAdded?: () => void
}) {
  const [open, setOpen] = useState(false)
  useEscape(open, () => setOpen(false))
  if (columns.length === 0) return null

  return (
    <div className="relative">
      <ToolbarIconButton onClick={() => setOpen((v) => !v)} title={tt('Sütunları göster/gizle')} active={hiddenIds.size > 0}>
        <ColumnsIcon />
      </ToolbarIconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-40 w-64 bg-neutral-900 border border-neutral-800 rounded-xl p-2 shadow-lg">
            <p className="text-[11px] text-neutral-500 px-2 pb-1.5">
              {tt('Kapattığın sütunlar kalıcı olarak gizlenir, veriler silinmez.')}
            </p>
            <div className="max-h-64 overflow-y-auto space-y-0.5">
              {columns.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-neutral-800">
                  <span className="text-sm text-neutral-300 truncate">{p.name}</span>
                  <ToggleSwitch checked={!hiddenIds.has(p.id)} onChange={() => onToggle(p.id)} label={p.name} />
                </div>
              ))}
            </div>
            {onToggleAdded && (
              <div className="mt-1 flex items-center justify-between gap-2 border-t border-neutral-800 px-2 pt-2 pb-1">
                <span className="min-w-0">
                  <span className="block text-sm text-neutral-300 truncate">{tt('Eklendi')}</span>
                  <span className="block text-[11px] text-neutral-500">{tt('Otomatik: "3 gün önce" gibi')}</span>
                </span>
                <ToggleSwitch checked={Boolean(addedOn)} onChange={onToggleAdded} label={tt('Eklendi')} />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export default function BoardView() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { board, loading: boardLoading, setProperties, saveBoard, reload: reloadBoard } = useBoard(id)
  const { rows, loading: rowsLoading, saveRow, removeRow, reload: reloadRows } = useRows(id)
  const { boards, loading: boardsLoading } = useBoards()
  const { confirm, notify } = useToast()
  const boardTableRef = useRef<BoardTableHandle>(null)
  // "Geri al" bildirimleri sonradan tıklanınca o anki (eski) kopya değil en güncel arşiv/kayıtlar kullanılsın
  const boardRef = useRef(board)
  const rowsRef = useRef(rows)
  useEffect(() => {
    boardRef.current = board
    rowsRef.current = rows
  })
  // Dizilerde bölümlere girilmiş en son izleme tarihi — İzleme Tarihi sütunu dizide bunu gösterir ve
  // ona göre sıralanır (bkz. BoardTable › lastEpisodeDates). Detayda bölüm işaretlenince yenilenir.
  const [lastEpisodeDates, setLastEpisodeDates] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    let alive = true
    const load = () =>
      api
        .getWatched()
        .then((w) => {
          const m = new Map<string, string>()
          for (const [rowId, eps] of Object.entries(w ?? {})) {
            let best = ''
            for (const dates of Object.values(eps ?? {}))
              for (const d of Array.isArray(dates) ? dates : []) {
                const e = entryEnd(String(d))
                if (/^\d{4}-\d{2}-\d{2}$/.test(e) && e > best) best = e
              }
            if (best) m.set(rowId, best)
          }
          if (alive) setLastEpisodeDates(m)
        })
        .catch(() => {})
    load()
    // Sadece bölüm tarihleri (ya da bilinmeyen bir şey) değişince — her kayıt değişikliğinde değil
    const off = onDataChanged((_b, kind) => {
      if (kind === 'watched' || kind === 'all') load()
    })
    return () => {
      alive = false
      off()
    }
  }, [id])
  // "+ Yeni Ekle" ile satır eklendiğinde kaydırma hedefi buraya konur — `rows`/`filteredRows`
  // state güncellemesi asenkron olduğu için satırı ekleyen fonksiyonun hemen ardından değil,
  // aşağıdaki effect'te o satır gerçekten listede belirince kaydırılıyor (yarış durumunu önler).
  const [pendingScrollRowId, setPendingScrollRowId] = useState<string | null>(null)
  // Altı-noktalı tutamacın yanındaki göz ikonu — ana sayfadaki kart tıklamasıyla açılan aynı
  // RowDetailModal'ı tablo görünümünden de açabilmek için.
  const [detailRow, setDetailRow] = useState<Row | null>(null)
  // Tablonun sağındaki önizleme paneli (T1): açık/kapalı hatırlanır; hangi satırı gösterdiği hatırlanmaz
  const [peekOpen, setPeekOpen] = useState(readPeekOpen)
  const [peekRowId, setPeekRowId] = useState<string | null>(null)
  const peekOpenRef = useRef(peekOpen)
  peekOpenRef.current = peekOpen
  const onPeekRow = useCallback((row: Row, explicit: boolean) => {
    if (explicit) {
      setPeekOpen(true)
      writePeekOpen(true)
    } else if (!peekOpenRef.current) return
    setPeekRowId(row.id)
  }, [])
  // Telefonda kayıt düzenleme / yeni kayıt formu (masaüstündeki tablo hücreleri yerine)
  const [editRow, setEditRow] = useState<Row | 'new' | null>(null)

  // Bir arşiv açıkken profil değiştirilirse (bkz. useBoard.ts'nin activeProfileId bağımlılığı),
  // URL'deki board id yeni profilde muhtemelen yok — eskiden bu hep "Arşiv bulunamadı" gösterip
  // kullanıcıyı elle Arşivlerim'e dönmeye zorluyordu, kendi arşivi başka bir yerde duruyor
  // olabilecekken bile. Artık: yeni profilde tek arşiv varsa doğrudan oraya atlanır (tek
  // makul seçenek), hiç arşiv yoksa aşağıdaki mesaj gösterilir, birden fazla arşiv varsa
  // hangisi olduğu tahmin edilemeyeceğinden seçim listesine (Arşivlerim) yönlendirilir.
  useEffect(() => {
    if (boardLoading || boardsLoading || board) return
    if (boards.length === 1) navigate(`/board/${boards[0].id}`, { replace: true })
    else if (boards.length > 1) navigate('/arsivlerim', { replace: true })
  }, [boardLoading, boardsLoading, board, boards, navigate])

  // TableSearchInput kendi anlık yazdığını kendi içinde tutuyor, buraya sadece 200ms'lik
  // yazma duraklamasından sonra bildiriyor (bkz. TableSearchInput'un başındaki not).
  const [search, setSearch] = useState('')
  // Dışarıdan arama temizlenince (boş sonuçtaki düğme) arama kutusu kendi taslağını da sıfırlasın diye yeniden kurulur
  const [searchResetKey, setSearchResetKey] = useState(0)
  const savedSort = (() => {
    try {
      const raw = id ? localStorage.getItem(`argus_table_sort_${id}`) : null
      return raw ? (JSON.parse(raw) as { p: string | null; d: 'asc' | 'desc' }) : null
    } catch {
      return null
    }
  })()
  const [sortPropertyId, setSortPropertyId] = useState<string | null>(() => savedSort?.p ?? null)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(() => (savedSort?.d === 'desc' ? 'desc' : 'asc'))
  // Seçilen sıralama bu tarayıcıda arşive özel saklanır — kullanıcı "başlığa göre sıralıyorum, ana sayfaya gidip
  // geri gelince eski haline dönüyor" dedi.
  const sortKeyName = id ? `argus_table_sort_${id}` : null
  useEffect(() => {
    if (!sortKeyName) return
    try {
      const raw = localStorage.getItem(sortKeyName)
      const v = raw ? (JSON.parse(raw) as { p: string | null; d: 'asc' | 'desc' }) : null
      setSortPropertyId(v?.p ?? null)
      setSortDirection(v?.d === 'desc' ? 'desc' : 'asc')
    } catch {
      setSortPropertyId(null)
    }
  }, [sortKeyName])
  function changeSort(propertyId: string | null, direction: 'asc' | 'desc') {
    setSortPropertyId(propertyId)
    setSortDirection(direction)
    try {
      if (sortKeyName) {
        if (propertyId) localStorage.setItem(sortKeyName, JSON.stringify({ p: propertyId, d: direction }))
        else localStorage.removeItem(sortKeyName)
      }
    } catch {
      // saklanamasa da bu oturumda çalışır
    }
  }

  // Hangi sütunların kapalı olduğu bu tarayıcıda kalıcı (localStorage) — sekme/tarayıcı/
  // bilgisayar kapansa da kaybolmasın diye. Arşive özel (id bazlı anahtar): farklı arşivlerin
  // sütunları birbirini etkilemesin.
  // Satır sıklığı ("Rahat" / "Sıkı") — gizli sütunlar gibi bu tarayıcıda, arşive özel saklanıyor.
  const densityKey = id ? `argus_table_density_${id}` : null
  const [density, setDensity] = useState<'rahat' | 'siki'>('siki')
  useEffect(() => {
    if (!densityKey) return
    try {
      setDensity(localStorage.getItem(densityKey) === 'rahat' ? 'rahat' : 'siki')
    } catch {
      setDensity('siki')
    }
  }, [densityKey])
  function toggleDensity() {
    const next = density === 'rahat' ? 'siki' : 'rahat'
    setDensity(next)
    try {
      if (densityKey) localStorage.setItem(densityKey, next)
    } catch {
      // saklanamasa da bu oturumda çalışır
    }
  }

  const hiddenColumnsKey = id ? `argus_hidden_columns_${id}` : null
  const [hiddenColumnIds, setHiddenColumnIds] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!hiddenColumnsKey) return
    try {
      const raw = localStorage.getItem(hiddenColumnsKey)
      setHiddenColumnIds(raw ? new Set(JSON.parse(raw)) : new Set())
    } catch {
      setHiddenColumnIds(new Set())
    }
  }, [hiddenColumnsKey])

  function toggleColumnHidden(propertyId: string) {
    if (!hiddenColumnsKey) return
    setHiddenColumnIds((prev) => {
      const next = new Set(prev)
      if (next.has(propertyId)) next.delete(propertyId)
      else next.add(propertyId)
      try {
        localStorage.setItem(hiddenColumnsKey, JSON.stringify([...next]))
      } catch {
        // localStorage dolu/kapalı olabilir — sorun değil, sadece bu oturumda hatırlanmaz
      }
      return next
    })
  }
  function setHiddenColumns(next: Set<string>) {
    setHiddenColumnIds(next)
    try {
      if (hiddenColumnsKey) localStorage.setItem(hiddenColumnsKey, JSON.stringify([...next]))
    } catch {
      // saklanamasa da bu oturumda çalışır
    }
  }

  // Gruplama (v1.25): hangi Seçim sütununa göre gruplandığı arşiv başına bu tarayıcıda saklanır.
  const groupKeyName = id ? `argus_table_group_${id}` : null
  const [groupById, setGroupById] = useState<string | null>(null)
  useEffect(() => {
    try {
      setGroupById(groupKeyName ? localStorage.getItem(groupKeyName) : null)
    } catch {
      setGroupById(null)
    }
  }, [groupKeyName])
  function changeGroupBy(propertyId: string | null) {
    setGroupById(propertyId)
    try {
      if (groupKeyName) {
        if (propertyId) localStorage.setItem(groupKeyName, propertyId)
        else localStorage.removeItem(groupKeyName)
      }
    } catch {
      // saklanamasa da bu oturumda çalışır
    }
  }

  // Tablonun altındaki özet satırı (v1.25) — varsayılan açık, kapatılırsa bu tarayıcıda hatırlanır.
  const FOOTER_KEY = 'argus_table_footer_hidden'
  const [showFooter, setShowFooter] = useState(() => {
    try {
      return localStorage.getItem(FOOTER_KEY) !== '1'
    } catch {
      return true
    }
  })
  function toggleFooter() {
    const next = !showFooter
    setShowFooter(next)
    try {
      if (next) localStorage.removeItem(FOOTER_KEY)
      else localStorage.setItem(FOOTER_KEY, '1')
    } catch {
      // saklanamasa da bu oturumda çalışır
    }
  }

  // Görünüm türü (v1.26, A9/A10): tablo, afiş galerisi ya da durum panosu — arşiv başına bu tarayıcıda (ve kayıtlı görünümde)
  const layoutKey = id ? `argus_table_layout_${id}` : null
  const [layout, setLayout] = useState<TableLayout>('tablo')
  // Galerinin "yeni kaydın adı" kutusu açık mı (araç çubuğundaki "+ Yeni Ekle" ve N tuşu da açar)
  const [galleryAdd, setGalleryAdd] = useState(false)
  useEffect(() => {
    try {
      const v = layoutKey ? localStorage.getItem(layoutKey) : null
      setLayout(v === 'galeri' || v === 'pano' ? v : 'tablo')
    } catch {
      setLayout('tablo')
    }
  }, [layoutKey])
  function changeLayout(next: TableLayout) {
    setLayout(next)
    // Tablonun seçimi galeride/panoda görünmüyor — "Seçili kayıtlar" yanlış kalmasın
    if (next !== 'tablo') setSelectedRowIds([])
    try {
      if (layoutKey) {
        if (next === 'tablo') localStorage.removeItem(layoutKey)
        else localStorage.setItem(layoutKey, next)
      }
    } catch {
      // saklanamasa da bu oturumda çalışır
    }
  }

  // "Eklendi" sütunu (G7): 'auto' = sadece "Son eklenen / Son düzenlenen" sıralamasında görünür
  const ADDED_COL_KEY = 'argus_table_added_col'
  const [addedCol, setAddedCol] = useState<'auto' | 'on' | 'off'>(() => {
    try {
      const v = localStorage.getItem(ADDED_COL_KEY)
      return v === 'on' || v === 'off' ? v : 'auto'
    } catch {
      return 'auto'
    }
  })
  function saveAddedCol(next: 'auto' | 'on' | 'off') {
    setAddedCol(next)
    try {
      if (next === 'auto') localStorage.removeItem(ADDED_COL_KEY)
      else localStorage.setItem(ADDED_COL_KEY, next)
    } catch {
      // saklanamasa da bu oturumda çalışır
    }
  }

  // "/" tabloda aramayı açar (üstteki genel aramanın yerine — sadece arşiv sayfasında), "N" yeni kayıt ekler.
  // Yakalama aşamasında dinleniyor ki genel aramanın "/" dinleyicisine hiç ulaşmasın.
  const [searchFocus, setSearchFocus] = useState(0)
  useEffect(() => {
    if (MOBILE) return
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key !== '/' && e.key.toLocaleLowerCase('tr') !== 'n') return
      if (isTypingTarget(e.target) || isModalOpen() || isPopoverOpen() || document.querySelector('[data-table-busy="1"]')) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === '/') setSearchFocus((n) => n + 1)
      else void createRowRef.current?.()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Genel Güncelleme öncesi bilgilendirme penceresi (bkz. TmdbFillAdviceModal). "Bir daha sorma"
  // arşiv başına hatırlanıyor.
  const [fillAdvice, setFillAdvice] = useState<{
    count: number
    missing: { key: string; label: string; candidates: { id: string; name: string }[] }[]
    closed: { key: string; label: string }[]
    resolve: (r: { skip: string[]; mute: boolean; columns: Record<string, string> } | null) => void
  } | null>(null)
  const adviceMuteKey = id ? `argus_tmdb_advice_muted_${id}` : null

  function saveTmdbExclude(next: Set<string>) {
    setTmdbExcludeFields(next)
    try {
      if (tmdbExcludeKey) localStorage.setItem(tmdbExcludeKey, JSON.stringify([...next]))
    } catch {
      // saklanamasa da bu oturumda çalışır
    }
  }

  // API'den doldurulmasını istemediği alanlar — aynı kalıcılık deseni (bkz. hiddenColumnsKey).
  const tmdbExcludeKey = id ? `argus_tmdb_fetch_exclude_${id}` : null
  const [tmdbExcludeFields, setTmdbExcludeFields] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!tmdbExcludeKey) return
    try {
      const raw = localStorage.getItem(tmdbExcludeKey)
      setTmdbExcludeFields(raw ? new Set(JSON.parse(raw)) : new Set())
    } catch {
      setTmdbExcludeFields(new Set())
    }
  }, [tmdbExcludeKey])

  // "Başlığı Türkçe adla değiştir" arşivin kendi ayarı (board.titleTr, yoksa kapalı); diğer alanlar tarayıcıda
  const tmdbExclude = useMemo(() => {
    const s = new Set(tmdbExcludeFields)
    s.delete('turkceAdi')
    if (!board?.titleTr) s.add('turkceAdi')
    return s
  }, [tmdbExcludeFields, board?.titleTr])

  function toggleTmdbField(key: string) {
    if (key === 'turkceAdi') {
      saveBoard({ titleTr: !board?.titleTr })
      return
    }
    if (!tmdbExcludeKey) return
    setTmdbExcludeFields((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      try {
        localStorage.setItem(tmdbExcludeKey, JSON.stringify([...next]))
      } catch {
        // localStorage dolu/kapalı olabilir — sorun değil, sadece bu oturumda hatırlanmaz
      }
      return next
    })
  }

  // "API eşitle" varsayılan olarak sadece BOŞ alanları doldurur — kullanıcı "sadece boş olan
  // satırları dolduruyo ya doluları da güncelleyim mi diye sorsun" dedi. Bu açık olunca zaten
  // dolu bir alanın üzerine de TMDB'nin güncel verisi yazılır (ör. eski bannerları silip API'den
  // yeniden çektirmek için). Alanlar-hariç-tutma ayarıyla aynı kalıcılık deseni.
  const tmdbOverwriteKey = id ? `argus_tmdb_overwrite_${id}` : null
  const [tmdbOverwriteExisting, setTmdbOverwriteExisting] = useState(false)
  useEffect(() => {
    if (!tmdbOverwriteKey) return
    try {
      setTmdbOverwriteExisting(localStorage.getItem(tmdbOverwriteKey) === '1')
    } catch {
      setTmdbOverwriteExisting(false)
    }
  }, [tmdbOverwriteKey])

  function toggleTmdbOverwrite() {
    if (!tmdbOverwriteKey) return
    setTmdbOverwriteExisting((prev) => {
      const next = !prev
      try {
        localStorage.setItem(tmdbOverwriteKey, next ? '1' : '0')
      } catch {
        // localStorage dolu/kapalı olabilir — sorun değil, sadece bu oturumda hatırlanmaz
      }
      return next
    })
  }

  // "Genel Güncelleme" — tek tek satırlardaki yenile butonunun toplu hali: eksik görünen (poster/
  // sinopsis/ülke/yönetmen/fragmanından biri boş) her kaydı sırayla TMDB'den doldurur.
  // Tek seferde tüm satırları paralel çağırmak yerine sırayla gidiyor (TMDB'yi yormamak için,
  // Python scriptlerindeki `time.sleep` mantığıyla aynı sebep) — bu yüzden uzun sürebilir,
  // istediği an durdurabilsin diye bulkCancelRef ile iptal edilebiliyor.
  // Tabloda seçili satırlar (BoardTable bildiriyor) — Genel Güncelleme menüsündeki "Seçili kayıtlar" için.
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([])
  // Arşiv geçmişi penceresi (row verilirse sadece o kaydın geçmişi).
  const [historyFor, setHistoryFor] = useState<{ row: Row | null } | null>(null)
  // Genel Güncelleme v1.25'ten beri sunucuda bir iş (bkz. components/table/useBulkJob.ts): sayfadan çıkılsa,
  // pencere kapanıp açılsa da sürer; burası sadece ilerlemesini gösterir, başlatır ve durdurur. Eskiden döngü bu
  // sayfadaydı: arşiv değişince ya da sayfadan çıkınca da durmuyor, "Devam et"e basınca iki kopya birden çalışabiliyordu.
  const onJobFinished = useCallback(
    (j: BulkJob) => {
      const stopped = j.state === 'cancelled'
      const left = j.total - j.done
      notify(
        tt('{0}{1} kayıt güncellendi{2}{3}', stopped ? tt('Durduruldu — ') : tt('Tamamlandı — '), j.updated, j.failed > 0 ? tt(', {0} kayıtta eşleşme bulunamadı/hata oluştu', j.failed) : '', stopped && left > 0 ? tt('. Kalan {0} kayda "Devam et" ile kaldığın yerden devam edebilirsin.', left) : '.'),
      )
    },
    [notify],
  )
  const { job, refresh: refreshJob, track: trackJob } = useBulkJob(onJobFinished)
  // Sütun tipi değişince / geri alınınca kayıtlar yazılırken araç çubuğundaki ilerleme
  const [columnWork, setColumnWork] = useState<{ label: string; done: number; total: number } | null>(null)
  const bulkUpdating = job?.state === 'running'
  // Durdurulan işe "Devam et" diyebilmek için başlatılan işin kayıt listesi bu tarayıcıda saklanır.
  const JOB_REQ_KEY = 'argus_bulk_job_req'
  const JOB_DISMISS_KEY = 'argus_bulk_job_dismissed'
  type JobReq = { jobId: string; boardId: string; rowIds: string[]; exclude: string[]; overwrite: boolean; label?: string }
  function readJobReq(): JobReq | null {
    try {
      const raw = localStorage.getItem(JOB_REQ_KEY)
      return raw ? (JSON.parse(raw) as JobReq) : null
    } catch {
      return null
    }
  }
  const [dismissedJobId, setDismissedJobId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(JOB_DISMISS_KEY)
    } catch {
      return null
    }
  })
  // Eski (v1.25 öncesi) tarayıcıda kalan "kaldığı yerden devam" kaydı artık kullanılmıyor
  useEffect(() => {
    try {
      if (id) localStorage.removeItem(`argus_bulk_resume_${id}`)
    } catch {
      // önemsiz
    }
  }, [id])
  // Kutu: süren iş her arşivde görünür (aynı anda tek iş olabildiği için), biten/durdurulan iş sadece kendi arşivinde
  const showJob = Boolean(job && job.id !== dismissedJobId && (job.state === 'running' || job.boardId === id))
  const jobReq = job ? readJobReq() : null
  const canResumeJob = Boolean(job && jobReq && jobReq.jobId === job.id && job.state === 'cancelled' && job.done < job.total)
  const bulk: BulkState | null =
    showJob && job
      ? {
          running: job.state === 'running',
          done: job.done,
          total: job.total,
          updated: job.updated,
          failed: job.failed,
          current: job.current,
          startedAt: job.startedAt,
          sessionDone: job.done,
          label: job.label || undefined,
          log: job.log.slice(0, 30).map((l): BulkLogEntry => {
            if (!l.ok) return { title: l.title, kind: 'fail', text: (l.error ?? tt('Hata oluştu')).split(' — ')[0] }
            const bits = [...(l.filled ?? [])]
            if (l.newEpisodes) bits.push(tt('{0} yeni bölüm', l.newEpisodes))
            if (l.newActors) bits.push(tt('{0} yeni oyuncu', l.newActors))
            return bits.length > 0
              ? { title: l.title, kind: 'ok', text: tt('eklendi: {0}', bits.join(', ')) }
              : { title: l.title, kind: 'same', text: tt('TMDB\'de bulundu, eklenecek yeni bilgi yoktu') }
          }),
        }
      : null

  // Filtre URL'de tutuluyor (?filterProp=&filterOption=) — böylece başka bir yerden (ör.
  // detay penceresindeki bir oyuncu rozetine tıklayınca) doğrudan bu arşive, o değere göre
  // filtrelenmiş halde bağlantı verebiliyoruz.
  const [searchParams, setSearchParams] = useSearchParams()
  const filterPropertyId = searchParams.get('filterProp')
  const filterOptionId = searchParams.get('filterOption')

  // Bir detay penceresinden oyuncu/seçenek filtresine gidip "Filtreyi Kaldır"a basınca buraya
  // ?detay=<satır> ile dönülüyor (bkz. RowDetailModal.goToFilter) — kullanıcı "kaldığım yere atsın
  // beni" dedi. Tablo yüklenince önce eski kaydırma konumuna gidip sonra o detay penceresi açılıyor
  // (pencere açılırken o anki konumu kilitleyip kapanınca oraya döndüğü için sıra önemli).
  const detayParam = searchParams.get('detay')
  useEffect(() => {
    // Tablo ancak arşiv listesi (boardsLoading) de yüklenince çiziliyor — onu beklemeden kaydırınca
    // sayfa henüz kısa olduğu için kaydırma boşa gidiyordu.
    if (!detayParam || !board || rowsLoading || boardsLoading) return
    const row = rows.find((r) => r.id === detayParam)
    const scrollY = (location.state as { scrollY?: number } | null)?.scrollY
    if (row) {
      // Sayfa o konuma kaydırılabilecek kadar uzayana kadar birkaç kare dene, sonra pencereyi aç.
      let tries = 0
      const restore = () => {
        if (typeof scrollY === 'number') window.scrollTo(0, scrollY)
        if (typeof scrollY === 'number' && Math.abs(window.scrollY - scrollY) > 2 && ++tries < 30) {
          requestAnimationFrame(restore)
          return
        }
        setDetailRow(row)
      }
      restore()
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('detay')
        return next
      },
      { replace: true },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detayParam, board, rowsLoading, boardsLoading, rows])

  function setFilter(propertyId: string | null, optionId: string | null) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('filtre')
      if (propertyId) next.set('filterProp', propertyId)
      else next.delete('filterProp')
      if (optionId) next.set('filterOption', optionId)
      else next.delete('filterOption')
      return next
    })
  }

  // Çoklu / ters filtre adres çubuğunda ?filtre=... olarak duruyor (bkz. lib/filters.ts). Eski
  // tek değerli bağlantılar (detay penceresinden bir oyuncuya tıklayınca gelen filterProp/
  // filterOption, üstteki durum düğmeleri) de aynı listeye tek bir "gelsin" koşulu olarak katılıyor.
  const filtreParam = searchParams.get('filtre')
  const tableConditions = useMemo(() => {
    const list = decodeConditions(filtreParam)
    if (filterPropertyId && filterOptionId && !list.some((c) => c.propertyId === filterPropertyId)) {
      list.unshift({ propertyId: filterPropertyId, include: [filterOptionId], exclude: [] })
    }
    return list
  }, [filtreParam, filterPropertyId, filterOptionId])

  function setTableConditions(conds: FilterCondition[]) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('filterProp')
      next.delete('filterOption')
      const enc = encodeConditions(conds)
      if (enc) next.set('filtre', enc)
      else next.delete('filtre')
      return next
    })
  }

  const sortableProps = useMemo(() => board?.properties.filter((p) => SORTABLE_TYPES.has(p.type)) ?? [], [board])
  const sortProperty = sortableProps.find((p) => p.id === sortPropertyId) ?? null
  const metaSort = sortPropertyId === META_SORT_CREATED || sortPropertyId === META_SORT_UPDATED
  const watchSortPropId = board ? (resolveRole(board, 'izlemeTarihi')?.id ?? null) : null

  // Arama kutusu seçim/çoklu-seçim sütunlarındaki (Tür/Ülke/Oyuncular gibi) ETİKETLERİ de
  // taramalı — değerler board'da bir option ID olarak tutuluyor, aramadan önce ID -> etiket
  // eşlemesi gerekiyor. Oyuncular gibi binlerce seçenekli bir sütunda her tuş vuruşunda
  // `.find()` ile taramak yerine (GlobalSearch.tsx'teki aynı performans deseni) tek seferlik
  // bir Map inşa edilip filtre geçişinde O(1) bakılıyor.
  const searchOptionMaps = useMemo(() => {
    const maps = new Map<string, Map<string, string>>()
    if (!board) return maps
    for (const p of board.properties) {
      if (p.type !== 'select' && p.type !== 'multiselect') continue
      const m = new Map<string, string>()
      for (const o of p.options ?? []) m.set(o.id, o.label)
      maps.set(p.id, m)
    }
    return maps
  }, [board])

  // Başlıktaki "727 kayıt · 308 izlendi…" ve üstteki tek tıkla durum filtresi: Durum görevindeki sütunun
  // seçenekleri, sütundaki kendi sırasıyla ve kayıt sayılarıyla (filtreden bağımsız, bütün kayıtlar).
  const statusProp = board ? resolveRole(board, 'durum') : undefined
  const statusSummary = useMemo(() => {
    if (!statusProp) return []
    const counts = new Map<string, number>()
    for (const r of rows) {
      const v = r.values[statusProp.id]
      if (typeof v === 'string' && v) counts.set(v, (counts.get(v) ?? 0) + 1)
    }
    return (statusProp.options ?? [])
      .map((o) => ({ id: o.id as string | null, label: o.label, count: counts.get(o.id) ?? 0, colorIndex: o.colorIndex }))
      .filter((o) => o.count > 0)
  }, [rows, statusProp])

  const filteredRows = useMemo(() => {
    if (!board) return []
    // Arama sırası: adı (başlık ya da orijinal adı) aramayla başlayanlar en üstte, sonra adında bir
    // kelimesi öyle başlayanlar, sonra adının içinde geçenler, en son başka sütunlarda geçenler
    // ("harry" yazınca Dolittle değil Harry Potter'lar önce gelsin).
    const nameProps = [board.properties.find((p) => p.id === board.titlePropertyId), resolveRole(board, 'orjinalAdi')].filter(Boolean)
    const searchRank = new Map<string, number>()
    const result = rows.filter((row) => {
      if (!rowMatchesConditions(row, tableConditions, board)) return false
      if (search.trim()) {
        const q = searchFold(search.trim())
        const hay = board.properties
          .map((p) => {
            const v = row.values[p.id]
            if (v === undefined || v === null || v === '') return ''
            if (p.type === 'select') return searchOptionMaps.get(p.id)?.get(v as string) ?? ''
            if (p.type === 'multiselect' && Array.isArray(v)) {
              const m = searchOptionMaps.get(p.id)
              return m ? v.map((optId) => m.get(optId) ?? '').join(' ') : ''
            }
            return typeof v === 'string' ? v : ''
          })
          .join(' ')
        const hayF = searchFold(hay)
        const title = searchFold((row.values[board.titlePropertyId] as string) ?? '')
        if (!hayF.includes(q) && !title.includes(q)) return false
        let rank = 4
        for (const p of nameProps) {
          const v = row.values[p!.id]
          const name = searchFold(typeof v === 'string' ? v : '')
          if (!name.includes(q)) continue
          const wordStart = name.split(/[\s:(\-–.,]+/).some((w) => w.startsWith(q))
          const r = name === q ? 0 : name.startsWith(q) ? 1 : wordStart ? 2 : 3
          rank = Math.min(rank, r)
        }
        searchRank.set(row.id, rank)
      }
      return true
    })
    if (sortPropertyId === META_SORT_CREATED || sortPropertyId === META_SORT_UPDATED) {
      const key = sortPropertyId === META_SORT_CREATED ? 'createdAt' : 'updatedAt'
      result.sort((a, b) => (sortDirection === 'asc' ? 1 : -1) * ((a[key] ?? 0) - (b[key] ?? 0)))
    } else if (sortProperty) {
      result.sort((a, b) => {
        const watchSort = sortProperty.id === watchSortPropId
        const av = sortValue(a, sortProperty, watchSort ? lastEpisodeDates.get(a.id) : undefined)
        const bv = sortValue(b, sortProperty, watchSort ? lastEpisodeDates.get(b.id) : undefined)
        // Boş değerler (puansız, tarihsiz…) yön ne olursa olsun en sonda — artan sıralamada en üste çıkıyorlardı
        const empty = (x: string | number | boolean) => x === '' || x === -Infinity
        if (empty(av) !== empty(bv)) return empty(av) ? 1 : -1
        let cmp: number
        if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv
        else if (typeof av === 'boolean' && typeof bv === 'boolean') cmp = Number(av) - Number(bv)
        else cmp = String(av).localeCompare(String(bv), 'tr', { numeric: true })
        return sortDirection === 'asc' ? cmp : -cmp
      })
    }
    if (searchRank.size) {
      // sort() kararlı: aynı derecedekiler seçili sıralamayı korur
      result.sort((a, b) => (searchRank.get(a.id) ?? 4) - (searchRank.get(b.id) ?? 4))
    }
    return result
  }, [rows, tableConditions, search, board, sortProperty, sortPropertyId, sortDirection, searchOptionMaps, lastEpisodeDates, watchSortPropId])

  // Yeni eklenen satır listede gerçekten görününce (bkz. pendingScrollRowId'nin tanımındaki not)
  // BoardTable'a kaydırma komutunu veriyor.
  useEffect(() => {
    if (!pendingScrollRowId) return
    if (filteredRows.some((r) => r.id === pendingScrollRowId)) {
      boardTableRef.current?.scrollToRow(pendingScrollRowId)
      setPendingScrollRowId(null)
    }
  }, [pendingScrollRowId, filteredRows])

  // "Genel Güncelleme"nin hangi kayıtları eksik sayacağı — TMDB'nin doldurduğu en temel
  // alanlar (bkz. server/index.js'teki aynı isimli sütunlar). Board'da bu sütunlardan hangisi
  // yoksa (kullanıcı silmişse) o alan kontrolden muaf tutulur.
  const posterProp = resolveRole(board, 'poster')
  const synopsisProp = resolveRole(board, 'sinopsis')
  const videoProp = resolveRole(board, 'video')
  const ulkeProp = resolveRole(board, 'ulke')
  const yonetmenProp = resolveRole(board, 'yonetmen')
  const incompletenessChecks = [posterProp, synopsisProp, videoProp, ulkeProp, yonetmenProp].filter(
    (p): p is PropertyDef => Boolean(p),
  )

  function hasTitleFilled(row: Row): boolean {
    if (!board) return false
    const titleProp = board.properties.find((p) => p.id === board.titlePropertyId)
    const titleValue = titleProp ? row.values[titleProp.id] : undefined
    return typeof titleValue === 'string' ? titleValue.trim().length > 0 : Boolean(titleValue)
  }

  // Temel alanlardan birinin sütunu hiç yoksa (ör. şablonsuz içe aktarılmış arşiv) doldurma o sütunu açacağı için
  // her kayıt eksik sayılır — yoksa Genel Güncelleme ilk seferde sadece birkaç kaydı dolduruyordu (yeni kullanıcı denemesi).
  const coreColumnMissing = (['poster', 'sinopsis', 'video', 'ulke', 'yonetmen'] as RoleKey[]).some(
    (r) => !resolveRole(board, r) && board?.roles?.[r] !== null && !tmdbExcludeFields.has(r === 'video' ? 'video' : r),
  )
  function isIncomplete(row: Row): boolean {
    if (!hasTitleFilled(row)) return false
    if (coreColumnMissing) return true
    // Sağlık Kontrolü'nde "bir daha sorma" denen alanlar eksik sayılmıyor — Genel Güncelleme de
    // sırf onlar için bu kayda tekrar TMDB isteği atmasın.
    const ignored = new Set(board?.healthIgnore?.[row.id] ?? [])
    return incompletenessChecks.some((p) => {
      if (ignored.has(p.id)) return false
      const v = row.values[p.id]
      return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
    })
  }

  // Sağlık Kontrolü panelinin ilk iki listesi — board+rows'tan saf istemci tarafında
  // hesaplanabiliyor, üçüncü liste (bozuk dosya bağlantıları) modalın kendisi açılınca
  // ayrıca sunucudan çekiliyor (bkz. HealthCheckModal.tsx).
  const [healthOpen, setHealthOpen] = useState(false)
  // ?saglik=1 ile gelinince (ör. İstatistikler'deki "tarihi eksik izlemeler" notundan) Sağlık Kontrolü açık gelir (v1.26, G10)
  useEffect(() => {
    if (!searchParams.get('saglik')) return
    setHealthOpen(true)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('saglik')
        return next
      },
      { replace: true },
    )
  }, [searchParams, setSearchParams])
  // Araç çubuğunun üst menüye taşınması (bkz. toolbarItems): çubuk menünün altında kalınca `docked`;
  // menüdeki bağlantılara / sağdaki düğmelere değmeden ortaya sığıyorsa `dockFits`.
  // Çubuğun kendi yeri (state: çubuk ancak arşiv yüklenince çizildiği için izleyici o zaman kurulsun)
  const [toolsEl, setToolsEl] = useState<HTMLDivElement | null>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const [docked, setDocked] = useState(false)
  // Bir kez menüye taşındıysa geri dönüşte animasyon oynasın (ilk açılışta değil)
  const wasDocked = useRef(false)
  if (docked) wasDocked.current = true
  // Üstteki (Ne İzlesem'in yanındaki) arama açıkken menüdeki araç çubuğu görünmesin (bkz. GlobalSearch)
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false)
  useEffect(() => {
    const on = (e: Event) => setGlobalSearchOpen(Boolean((e as CustomEvent<{ open: boolean }>).detail?.open))
    window.addEventListener('argus-global-search', on)
    return () => window.removeEventListener('argus-global-search', on)
  }, [])
  // null: sığmıyor (gizli); sayı: ortadan ne kadar kaydırılacağı (tam ortaya sığmazsa boşluğun ortasına)
  const [dockShift, setDockShift] = useState<number | null>(null)
  const navbarSlot = typeof document !== 'undefined' ? document.getElementById('navbar-center-slot') : null
  useEffect(() => {
    const el = toolsEl
    if (!el) return
    const NAVBAR_H = 64
    const io = new IntersectionObserver(([e]) => setDocked(!e.isIntersecting && e.boundingClientRect.top < NAVBAR_H), {
      rootMargin: `-${NAVBAR_H}px 0px 0px 0px`,
    })
    io.observe(el)
    return () => io.disconnect()
  }, [toolsEl])
  useLayoutEffect(() => {
    if (!docked) return
    function check() {
      const bar = dockRef.current
      const links = document.querySelector('[data-navbar-links]') as HTMLElement | null
      if (!bar || !links) return
      const linksRight = Math.max(links.getBoundingClientRect().left, ...[...links.children].map((c) => c.getBoundingClientRect().right))
      const rightEdge = (links.nextElementSibling as HTMLElement | null)?.getBoundingClientRect().left ?? window.innerWidth
      const w = bar.offsetWidth
      const mid = window.innerWidth / 2
      const left = linksRight + 12
      const right = rightEdge - 12
      if (mid - w / 2 >= left && mid + w / 2 <= right) setDockShift(0)
      else if (right - left >= w) setDockShift(Math.round((left + right) / 2 - mid))
      else setDockShift(null)
    }
    check()
    const ro = new ResizeObserver(check)
    if (dockRef.current) ro.observe(dockRef.current)
    window.addEventListener('resize', check)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', check)
    }
  }, [docked])
  // Güncelle'de birden fazla TMDB adayı çıkınca açılan "Hangisi?" penceresi (bkz. fetchTmdb).
  const [tmdbChoice, setTmdbChoice] = useState<{ query: string; choices: TmdbChoice[]; resolve: (c: TmdbChoice | null) => void } | null>(null)
  // Mükerrer olabilecek kayıtlar — tabloda altı noktanın yerinde kırmızı nokta. Kayıtlar değişince
  // (biraz bekleyip, her tuşta değil) sunucudan yeniden sorulur.
  const [duplicateRowIds, setDuplicateRowIds] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!board) return
    let cancelled = false
    const t = setTimeout(() => {
      api
        .getDuplicates(board.id)
        .then((r) => !cancelled && setDuplicateRowIds(new Set(r.duplicates.flatMap((g) => g.rowIds))))
        .catch(() => {})
    }, 800)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [board?.id, board?.duplicateIgnore, rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const [guideOpen, setGuideOpen] = useState(false)
  const [discoverOpen, setDiscoverOpen] = useState(false)
  const missingImageRows = useMemo(
    () => (board ? rows.filter((r) => hasTitleFilled(r) && !hasAnyImage(board, r)) : []),
    [board, rows, hasTitleFilled],
  )
  const incompleteRowsForHealth = useMemo(() => rows.filter(isIncomplete), [rows, isIncomplete])
  // v1.28: Sağlık Kontrolü ikonunun köşesindeki sorun sayısı — zaten hesaplanan görseli eksik + mükerrer kayıtlar
  const healthBadge = missingImageRows.length + duplicateRowIds.size

  // (v1.23.8) bu hook'lar erken return'ün üstünde olmalı, yoksa tablo açılırken React çöküyordu
  // ?yeni=1 (arama komutu / profil menüsündeki "Yeni ekle", v1.23.4): tablo yüklenince bir kez yeni satır açılır
  const yeniParam = searchParams.get('yeni')
  const yeniDone = useRef(false)
  const createRowRef = useRef<(() => Promise<void>) | null>(null)
  useEffect(() => {
    if (!yeniParam || yeniDone.current || !board || rowsLoading) return
    yeniDone.current = true
    void createRowRef.current?.()
    const next = new URLSearchParams(searchParams)
    next.delete('yeni')
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yeniParam, board, rowsLoading])

  // Ctrl+Z / Ctrl+Y (v1.26, G5) — bkz. components/table/useCellUndo.ts. Geri alma değerleri en güncel kayıtlara yazılır.
  async function applyCellValues(items: { rowId: string; propertyId: string; value: PropertyValue | null }[]) {
    const byRow = new Map<string, Record<string, PropertyValue>>()
    for (const it of items) byRow.set(it.rowId, { ...(byRow.get(it.rowId) ?? {}), [it.propertyId]: it.value })
    return runBatched([...byRow], async ([rowId, vals]) => {
      const row = rowsRef.current.find((r) => r.id === rowId)
      if (!row) throw new Error('kayıt yok')
      await saveRow({ values: { ...row.values, ...vals }, createdAt: row.createdAt, updatedAt: Date.now() }, rowId)
    })
  }
  function describeStep(step: UndoStep, kind: 'undo' | 'redo'): string {
    const b = boardRef.current
    if (step.label) return step.label
    if (!b || step.changes.length === 0) return ''
    const props = new Set(step.changes.map((c) => c.propertyId))
    if (step.changes.length === 1) {
      const c = step.changes[0]
      return `${propName(b, c.propertyId)} → ${formatValue(b, c.propertyId, (kind === 'undo' ? c.before : c.after) ?? null)}`
    }
    const rowCount = new Set(step.changes.map((c) => c.rowId)).size
    return props.size === 1 ? tt('{0} kayıtta {1}', rowCount, propName(b, [...props][0])) : tt('{0} hücre', step.changes.length)
  }
  const cellUndo = useCellUndo({
    resetKey: id,
    apply: applyCellValues,
    onDone: (step, kind, failed) => {
      const what = describeStep(step, kind)
      if (failed > 0) notify(tt('{0} değişiklik geri yazılamadı — ARGUS sunucusu açık mı?', failed), 'danger')
      else notify(kind === 'undo' ? tt('Geri alındı: {0}', what) : tt('Yeniden yapıldı: {0}', what), 'info')
    },
  })

  if (boardLoading || boardsLoading) return <PageSkeleton kind="table" />
  if (!board) {
    // boards.length 1 ya da >1 ise yukarıdaki effect zaten yönlendirmiş olacak (o gerçekleşene
    // kadar burası kısa bir an görünebilir) — burada sadece gerçekten arşivi olmayan (0 arşiv)
    // profil için kalıcı bir mesaj gösteriliyor.
    if (boards.length === 0) {
      return (
        <EmptyState art="arsiv" title={tt('Arşiv Bulunamadı')} text={tt('Bu hesabın henüz bir arşivi yok — önce bir arşiv oluşturman lazım.')}>
          <button onClick={() => navigate('/arsivlerim')} style={primaryButtonStyle} className={`text-sm px-4 py-2 rounded-lg ${PRIMARY_BUTTON}`}>
            {tt('Arşiv Oluştur')}
          </button>
        </EmptyState>
      )
    }
    return <PageSkeleton kind="table" />
  }

  // Dişli menüsündeki "Sende yok → + Ekle": o alanın sütununu (görevi otomatik tanınacak adla) ekler.
  function addFillColumn(key: string) {
    if (!board) return
    if (key === 'kapakAdi') {
      const prop = { id: makeId(), name: nameOf(COLUMN_NAMES.kapakAdi), type: 'image' as PropertyType }
      saveBoard({ properties: [...board.properties, prop], titleImagePropertyId: prop.id })
      notify(tt('"Kapak Adı" sütunu eklendi — Güncelle ile logolar gelir.'))
      return
    }
    const role = FIELD_ROLE[key]
    const def = ROLE_DEFS.find((d) => d.key === role)
    if (!def) return
    addProperty(def.defaultName, def.types[0])
    notify(tt('"{0}" sütunu eklendi — Güncelle ile doldurulur.', def.defaultName))
  }

  // Dişli menüsünde bir alanın yazacağı sütunu değiştirme — sütun menüsündeki "Görevi" ile aynı kayıt.
  async function setFieldColumn(key: string, propertyId: string) {
    if (!board) return
    if (propertyId === '__new__') return addFillColumn(key)
    const name = board.properties.find((p) => p.id === propertyId)?.name ?? ''
    const label = FETCHABLE_FIELDS.find((f) => f.key === key)?.label ?? key
    if (key === 'kapakAdi') await saveBoard({ titleImagePropertyId: propertyId })
    else {
      const role = FIELD_ROLE[key]
      if (!role) return
      await saveBoard({ roles: { ...(board.roles ?? {}), [role]: propertyId } })
    }
    notify(tt('{0} artık "{1}" sütununa yazılacak.', label, name))
  }

  function addProperty(name: string, type: PropertyType) {
    if (!board) return
    const needsOptions = type === 'select' || type === 'multiselect'
    const prop = {
      id: makeId(),
      name,
      type,
      ...(needsOptions ? { options: [] } : {}),
      ...(type === 'rating' ? { criteria: [] } : {}),
    }
    setProperties([...board.properties, prop])
  }

  async function deleteProperty(propertyId: string) {
    if (!board) return
    const ok = await confirm({
      message: tt('Bu sütunu silmek istediğine emin misin? Kayıtlardaki bu sütuna ait veriler görünmez olur.'),
      confirmLabel: tt('Sil'),
    })
    if (!ok) return
    setProperties(board.properties.filter((p) => p.id !== propertyId))
    if (tableConditions.some((c) => c.propertyId === propertyId)) setTableConditions(tableConditions.filter((c) => c.propertyId !== propertyId))
  }

  function renameProperty(propertyId: string, name: string) {
    if (!board) return
    const properties = board.properties.map((p) => (p.id === propertyId ? { ...p, name } : p))
    // Sütun bir görevi sadece varsayılan ADI sayesinde görüyorsa (ör. "Poster"), yeni ad o görevi
    // kaybettirmesin diye görev önce bu sütuna sabitleniyor (bkz. lib/roles.ts).
    const roles = lockRolesForProperty(board, propertyId)
    saveBoard(roles ? { properties, roles } : { properties })
  }

  function setPropertyRole(propertyId: string, role: RoleKey | null) {
    if (!board) return
    saveBoard({ roles: assignRole(board, propertyId, role) })
  }

  function setStatusOption(key: StatusKey, optionId: string) {
    if (!board) return
    const next = { ...(board.statusOptions ?? {}) }
    if (optionId) next[key] = optionId
    else delete next[key]
    saveBoard({ statusOptions: next })
  }

  // Sütun tipi değişince kayıtlardaki değerler de yeni tipe çevrilir — eskiden olduğu gibi kalıyordu; yeni kullanıcı
  // denemesinde Metin'deki "March 12, 2023" tarihleri Tarih tipine geçince hepsi boş görünmüştü. Çevrilemeyen değer
  // (ör. tarihe benzemeyen bir yazı) olduğu gibi bırakılır, tip geri alınınca yine görünür.
  async function changePropertyType(propertyId: string, type: PropertyType) {
    if (!board) return
    const old = board.properties.find((p) => p.id === propertyId)
    if (!old || old.type === type) return
    const label = (v: unknown) => (typeof v === 'string' ? (old.options?.find((o) => o.id === v)?.label ?? v) : String(v ?? ''))
    // Önce her değerin yazı hali (seçimlerde etiketi, tarih listelerinde virgülle)
    const asText = (v: unknown): string =>
      Array.isArray(v) ? v.map(label).join(', ') : typeof v === 'boolean' ? (v ? tt('Evet') : '') : v === null || v === undefined ? '' : label(v)
    const next: PropertyDef = { ...old, type }
    if (type === 'select' || type === 'multiselect') {
      // Seçenekler: var olanlar + değerlerden yenileri
      const opts = [...(old.options ?? [])]
      const add = (l: string) => {
        const t = l.trim()
        if (t && !opts.some((o) => o.label === t)) opts.push({ id: makeId(), label: t, colorIndex: opts.length % OPTION_COLORS.length })
      }
      for (const r of rows) {
        const t = asText(r.values[propertyId])
        if (type === 'multiselect') t.split(',').forEach(add)
        else add(t)
      }
      next.options = opts
    } else delete next.options
    if (type === 'rating') next.criteria = old.criteria ?? []
    else delete next.criteria
    const nextProps = board.properties.map((p) => (p.id === propertyId ? next : p))
    // Adı izleme tarihine benzeyen sütun tarihe çevrildiyse ve arşivde henüz izleme tarihi sütunu yoksa Takvim,
    // İstatistik ve Flashback bunu kullansın (görev ataması)
    if ((type === 'multidate' || type === 'date') && !resolveRole(board, 'izlemeTarihi') && /izle|watched/i.test(old.name)) {
      saveBoard({ properties: nextProps, roles: assignRole({ ...board, properties: nextProps }, propertyId, 'izlemeTarihi') })
    } else setProperties(nextProps)

    const convert = (v: PropertyValue): PropertyValue | undefined => {
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return undefined
      const t = asText(v)
      switch (type) {
        case 'date': {
          const d = parseDateLoose((Array.isArray(v) ? String(v[0]) : t).split(/→|->|\//)[0], true)
          return d || undefined
        }
        case 'multidate': {
          if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return [v]
          const e = parseDateEntries(t)
          return e.length ? e : undefined
        }
        case 'number': {
          const n = Number(t.replace(',', '.'))
          return Number.isFinite(n) ? n : undefined
        }
        case 'checkbox':
          return /^(evet|yes|true|1|✓|x|var)$/i.test(t.trim())
        case 'select':
          return next.options?.find((o) => o.label === t.trim())?.id
        case 'multiselect':
          return t
            .split(',')
            .map((x) => next.options?.find((o) => o.label === x.trim())?.id)
            .filter((x): x is string => Boolean(x))
        case 'text':
        case 'longtext':
        case 'url':
          return t
        default:
          return undefined
      }
    }
    const updates: { row: Row; prev: PropertyValue; next: PropertyValue }[] = []
    for (const r of rows) {
      const nv = convert(r.values[propertyId])
      if (nv === undefined || JSON.stringify(nv) === JSON.stringify(r.values[propertyId])) continue
      updates.push({ row: r, prev: r.values[propertyId], next: nv })
    }
    if (updates.length === 0) return
    // Eskiden her kayıt için ayrı ayrı (~900 istek aynı anda) gönderiliyordu, hatalar sessizce yutuluyordu. Artık
    // aynı anda en çok 8 istek, sonda tek bir yenileme; çevrilemeyenler varsa söylenir.
    const failed = await putValues(
      board.id,
      updates.map((u) => ({ row: u.row, value: u.next })),
      propertyId,
      tt('"{0}" yeni tipe çevriliyor', old.name),
    )
    const ok = updates.length - failed
    if (failed > 0) notify(tt('{0} kaydın "{1}" değeri yeni tipe çevrilemedi (sunucuya kaydedilemedi). Tekrar denemek için tipi değiştirip geri alabilirsin.', failed, old.name), 'danger')
    if (ok > 0)
      notify(tt('{0} kaydın "{1}" değeri yeni tipe ({2}) çevrildi.', ok, old.name, PROPERTY_TYPE_LABELS[type]), 'info', {
        action: { label: tt('Geri al'), onClick: () => undoTypeChange(old, updates.map((u) => ({ rowId: u.row.id, value: u.prev }))) },
      })
  }

  // Bir sütunun değerlerini birçok kayıtta yazar (sırayla, aynı anda en çok 8), sonda kayıtları bir kez yeniler.
  // Sürerken araç çubuğunda ilerleme görünür. Yazılamayanların sayısını döner.
  async function putValues(boardId: string, items: { row: Row; value: PropertyValue }[], propertyId: string, label: string) {
    const endBusy = beginBusy()
    setColumnWork({ label, done: 0, total: items.length })
    try {
      return await runBatched(
        items,
        ({ row, value }) =>
          api.updateRow(boardId, row.id, { values: { ...row.values, [propertyId]: value ?? null }, createdAt: row.createdAt, updatedAt: Date.now() }, [propertyId]),
        {
          onProgress: (done, total) => {
            if (done === total || done % 20 === 0) setColumnWork({ label, done, total })
          },
        },
      )
    } finally {
      setColumnWork(null)
      endBusy()
      await reloadRows().catch(() => {})
    }
  }

  // Sütun tipi değişikliğini geri al: sütunun eski tanımı (tip, seçenekler…) ve çevrilen kayıtların eski değerleri.
  async function undoTypeChange(oldProp: PropertyDef, values: { rowId: string; value: PropertyValue }[]) {
    const b = boardRef.current
    if (!b) return
    try {
      await saveBoard({ properties: b.properties.map((p) => (p.id === oldProp.id ? oldProp : p)) })
    } catch {
      notify(tt('Sütunun eski tipi geri getirilemedi.'), 'danger')
      return
    }
    const byId = new Map(rowsRef.current.map((r) => [r.id, r]))
    const items = values.flatMap(({ rowId, value }) => {
      const row = byId.get(rowId)
      return row ? [{ row, value }] : []
    })
    const failed = await putValues(b.id, items, oldProp.id, tt('"{0}" geri alınıyor', oldProp.name))
    notify(
      failed > 0 ? tt('"{0}" eski tipine döndü ama {1} kaydın değeri geri yazılamadı.', oldProp.name, failed) : tt('"{0}" eski tipine döndü.', oldProp.name),
      failed > 0 ? 'danger' : 'success',
    )
  }

  function addOptionToProperty(propertyId: string, label: string): string {
    if (!board) return ''
    const newId = makeId()
    const nextProps = board.properties.map((p) => {
      if (p.id !== propertyId) return p
      const options = p.options ?? []
      return { ...p, options: [...options, { id: newId, label, colorIndex: options.length }] }
    })
    setProperties(nextProps)
    return newId
  }

  function addCriterionToProperty(propertyId: string, name: string): string {
    if (!board) return ''
    const newId = makeId()
    setProperties(
      board.properties.map((p) => {
        if (p.id !== propertyId) return p
        return { ...p, criteria: [...(p.criteria ?? []), { id: newId, name }] }
      }),
    )
    return newId
  }

  function renameCriterion(propertyId: string, criterionId: string, name: string) {
    if (!board) return
    setProperties(
      board.properties.map((p) =>
        p.id !== propertyId ? p : { ...p, criteria: (p.criteria ?? []).map((c) => (c.id === criterionId ? { ...c, name } : c)) },
      ),
    )
  }

  function deleteCriterion(propertyId: string, criterionId: string) {
    if (!board) return
    setProperties(
      board.properties.map((p) =>
        p.id !== propertyId ? p : { ...p, criteria: (p.criteria ?? []).filter((c) => c.id !== criterionId) },
      ),
    )
  }

  function renameOption(propertyId: string, optionId: string, label: string) {
    if (!board) return
    setProperties(
      board.properties.map((p) =>
        p.id !== propertyId ? p : { ...p, options: (p.options ?? []).map((o) => (o.id === optionId ? { ...o, label } : o)) },
      ),
    )
  }

  function changeOptionColor(propertyId: string, optionId: string, colorIndex: number) {
    if (!board) return
    setProperties(
      board.properties.map((p) =>
        p.id !== propertyId ? p : { ...p, options: (p.options ?? []).map((o) => (o.id === optionId ? { ...o, colorIndex } : o)) },
      ),
    )
  }

  function deleteOption(propertyId: string, optionId: string) {
    if (!board) return
    setProperties(
      board.properties.map((p) => (p.id !== propertyId ? p : { ...p, options: (p.options ?? []).filter((o) => o.id !== optionId) })),
    )
  }

  // Tek tek deleteOption'ı bir döngüde çağırmak GÜVENLİ değil — her çağrı `board.properties`'i
  // aynı (henüz güncellenmemiş) kapanıştan okuyup sunucuya ayrı bir PATCH atar, sonuncusu
  // öbürlerinin üzerine yazar (Oyuncular gibi çok seçenekli bir sütunda toplu silme "sadece
  // sonuncusu silindi" gibi görünürdü). Bu yüzden filtrelemeyi TEK seferde, tek bir setProperties
  // çağrısıyla yapıyoruz.
  function deleteOptions(propertyId: string, optionIds: string[]) {
    if (!board) return
    const toRemove = new Set(optionIds)
    setProperties(
      board.properties.map((p) => (p.id !== propertyId ? p : { ...p, options: (p.options ?? []).filter((o) => !toRemove.has(o.id)) })),
    )
  }

  // A6 (v1.27): sütun menüsünde seçenekleri sürükleyerek sıralama ve birleştirme (bkz. components/table/optionTools.ts)
  const optionTools = makeOptionTools({ boardRef, rowsRef, saveBoard, putValues, notify })

  // Bir sütunun değerini TÜM satırlarda boşaltır — herhangi bir tip için, sadece Seçim/Çoklu
  // Seçim'e özel değil (kullanıcı: "amaç bi sütunun altındaki satırlardakileri komple
  // silebilmek mesela banner eklenmiş ama ben o bannerları silicem api den çektiricem").
  // Sunucuda TEK seferde yazılıyor (bkz. server/index.js) — satır sayısı çok olabileceği için.
  async function clearColumn(propertyId: string, propertyName: string) {
    if (!board) return
    const ok = await confirm({
      message: tt('"{0}" sütununun değeri TÜM kayıtlarda boşaltılacak. Bu geri alınamaz, emin misin?', propertyName),
      confirmLabel: tt('Temizle'),
      tone: 'danger',
    })
    if (!ok) return
    const result = await api.clearColumn(board.id, propertyId)
    await reloadRows()
    notify(tt('"{0}" {1} kayıtta temizlendi.', propertyName, result.count), 'success')
  }

  function resizeProperty(propertyId: string, width: number) {
    if (!board) return
    setProperties(board.properties.map((p) => (p.id === propertyId ? { ...p, width } : p)))
  }

  function setCoverProperty(propertyId: string | null) {
    saveBoard({ coverPropertyId: propertyId })
  }

  function setTitleImageProperty(propertyId: string | null) {
    saveBoard({ titleImagePropertyId: propertyId })
  }

  // `orderedIds` tabloda GÖRÜNEN sütunların yeni sırası — gizli sütunlar bu listede yok. Eskiden
  // sadece bu liste kaydediliyordu ve gizli sütunlar şemadan siliniyordu (değerleri satırlarda
  // kalsa da sütun kayboluyor, TMDB araması da yerine boş yenilerini açıyordu). Artık listede
  // olmayan sütunlar kendi yerlerinde kalıyor; sadece listedekilerin yerleri kendi aralarında
  // yeni sıraya göre dolduruluyor.
  function reorderProperties(orderedIds: string[]) {
    if (!board) return
    const byId = new Map(board.properties.map((p) => [p.id, p]))
    const moved = orderedIds.map((id) => byId.get(id)).filter((p): p is PropertyDef => Boolean(p))
    const movedIds = new Set(moved.map((p) => p.id))
    let i = 0
    const next = board.properties.map((p) => (movedIds.has(p.id) ? moved[i++] : p))
    setProperties(next)
  }

  function updateCell(rowId: string, propertyId: string, value: PropertyValue) {
    const row = rows.find((r) => r.id === rowId)
    if (!row) return
    cellUndo.record([{ rowId, propertyId, before: row.values[propertyId], after: value }])
    // Kayıt sunucuya gidemezse (bağlantı koptu, sunucu reddetti) hücre sessizce eski haline dönmesin, söylensin.
    saveRow({ values: { ...row.values, [propertyId]: value }, createdAt: row.createdAt, updatedAt: Date.now() }, rowId).catch(() =>
      notify(tt('Değişiklik kaydedilemedi — ARGUS sunucusu açık mı?'), 'danger'),
    )
    // Başlık sütununa yazınca, aynı isimde başka bir kayıt zaten varsa bilgilendir — yanlışlıkla
    // aynı içeriği iki kez eklemenin önüne geçmek için (kaydı engellemiyor, sadece uyarıyor).
    // Orjinal Adı'na yazınca da, ve başlık ↔ orijinal ad çapraz karşılaştırılıyor (birinin Türkçe adına
    // İngilizcesi yazılmış olabilir). Daha kesin kontrol TMDB güncellemesinde (aynı TMDB yapımı) ve
    // Sağlık Kontrolü'ndeki "Mükerrer kayıtlar"da.
    const origProp = board ? resolveRole(board, 'orjinalAdi') : undefined
    const nameProps = [board?.titlePropertyId, origProp?.id].filter((x): x is string => Boolean(x))
    if (board && nameProps.includes(propertyId) && typeof value === 'string' && value.trim()) {
      const norm = value.trim().toLocaleLowerCase('tr').replace(/ı/g, 'i')
      const dup = rows.find(
        (r) => r.id !== rowId && nameProps.some((pid) => typeof r.values[pid] === 'string' && (r.values[pid] as string).trim().toLocaleLowerCase('tr').replace(/ı/g, 'i') === norm),
      )
      if (dup) {
        const t = board.titlePropertyId ? String(dup.values[board.titlePropertyId] ?? '').trim() : ''
        notify(tt('"{0}" arşivde zaten var{1} — mükerrer olabilir, Sağlık Kontrolü\'nden birleştirebilirsin.', value.trim(), t && t.toLocaleLowerCase('tr').replace(/ı/g, 'i') !== norm ? ` ("${t}")` : ''))
      }
    }
  }

  // Birkaç kaydın birkaç alanını birlikte yazar (Geri al / Ctrl+Z tek adım). Çok kayıtta puan soruları susturulur
  // (yoksa sağ altta onlarca puan penceresi sıraya girerdi).
  async function writeMany(writes: { rowId: string; values: Record<string, PropertyValue> }[], label: string, quietRating = writes.length > 5) {
    const changes: CellChange[] = []
    for (const w of writes) {
      const row = rowsRef.current.find((r) => r.id === w.rowId)
      if (!row) continue
      for (const [pid, v] of Object.entries(w.values)) changes.push({ rowId: w.rowId, propertyId: pid, before: row.values[pid], after: v })
    }
    if (changes.length === 0) return { failed: 0, changes }
    cellUndo.record(changes, label)
    const work = () =>
      runBatched(writes, async (w) => {
        const row = rowsRef.current.find((r) => r.id === w.rowId)
        if (!row) throw new Error('kayıt yok')
        await saveRow({ values: { ...row.values, ...w.values }, createdAt: row.createdAt, updatedAt: Date.now() }, w.rowId)
      })
    const failed = await (quietRating ? withQuietRating(work) : work())
    return { failed, changes }
  }
  function undoToast(changes: CellChange[]) {
    return {
      label: tt('Geri al'),
      onClick: async () => {
        const failed = await applyCellValues(changes.map((c) => ({ rowId: c.rowId, propertyId: c.propertyId, value: (c.before ?? null) as PropertyValue | null })))
        notify(failed > 0 ? tt('{0} değişiklik geri alınamadı.', failed) : tt('Geri alındı.'), failed > 0 ? 'danger' : 'success')
      },
    }
  }

  // İzleme tarihi alanına bir izleme ekler (çoklu tarihte listeye, tek tarihte yerine). Aynı gün zaten yazılıysa
  // `already`. Tam tarih eklenirken "?" ya da aynı yılın "sadece yıl" izlemesi varsa onun yerine geçer (bilet gibi, H5).
  function addWatchEntry(type: PropertyType, cur: PropertyValue | undefined, entry: string): { value?: PropertyValue; already: boolean } {
    if (type === 'multidate') {
      const list = Array.isArray(cur) ? (cur as string[]).filter(Boolean) : typeof cur === 'string' && cur ? [cur] : []
      if (isFullDate(entry)) {
        if (list.some((d) => isFullDate(d) && entryTouches(d, entry))) return { already: true }
        const at = list.findIndex((d) => isUnknownDate(d) || (isYearOnly(d) && d === entry.slice(0, 4)))
        const base = at >= 0 ? list.filter((_, j) => j !== at) : list
        return { value: [...base, entry].sort(), already: false }
      }
      if (list.includes(entry)) return { already: true }
      const at = list.indexOf('?')
      const base = at >= 0 ? list.filter((_, j) => j !== at) : list
      return { value: [...base, entry].sort(), already: false }
    }
    if (type === 'date') {
      if (!isFullDate(entry)) return { already: false }
      return cur === entry ? { already: true } : { value: entry, already: false }
    }
    return { already: false }
  }

  // Seçim çubuğundaki "İzledim…" (Y20): seçili kayıtlara aynı izleme tarihi, durum İzlendi
  async function markWatched(rowIds: string[], entry: string) {
    if (!board) return
    const tarihProp = resolveRole(board, 'izlemeTarihi')
    const durumProp = resolveRole(board, 'durum')
    const izlendi = resolveStatusOption(board, 'izlendi')
    if (!tarihProp && !(durumProp && izlendi)) {
      notify(tt('Bu arşivde İzleme Tarihi ya da Durum sütunu yok.'), 'danger')
      return
    }
    const writes: { rowId: string; values: Record<string, PropertyValue> }[] = []
    let already = 0
    for (const rid of rowIds) {
      const row = rowsRef.current.find((r) => r.id === rid)
      if (!row) continue
      const values: Record<string, PropertyValue> = {}
      if (tarihProp) {
        const r = addWatchEntry(tarihProp.type, row.values[tarihProp.id], entry)
        if (r.already) already++
        else if (r.value !== undefined) values[tarihProp.id] = r.value
      }
      if (durumProp && izlendi && !isWatchedStatus(board, row.values[durumProp.id])) values[durumProp.id] = izlendi
      if (Object.keys(values).length) writes.push({ rowId: rid, values })
    }
    if (writes.length === 0) {
      notify(tt('Seçili kayıtlarda bu tarih zaten yazılı.'))
      return
    }
    const when = isFullDate(entry) ? entry.split('-').reverse().join('.') : tt('{0} yılı', entry)
    const { failed, changes } = await writeMany(writes, tt('İzledim ({0}) — {1} kayıt', when, writes.length))
    if (failed > 0) notify(tt('{0} kayıt kaydedilemedi — ARGUS sunucusu açık mı?', failed), 'danger')
    const ok = writes.length - failed
    if (ok > 0)
      notify(
        tt('{0} kayıt İzlendi: {1}{2}', ok, when, already > 0 ? tt(' ({0} kayıtta bu tarih zaten vardı)', already) : ''),
        'success',
        { action: undoToast(changes) },
      )
  }

  // Durum panosunda kart başka sütuna bırakıldı (A9). İzlendi'ye bırakılınca bugünün tarihi eklenir; puanı boşsa
  // sunucu puan sorar (sağ altta).
  async function moveOnBoard(groupProp: PropertyDef, rowId: string, optionId: string | null) {
    if (!board) return
    const row = rowsRef.current.find((r) => r.id === rowId)
    if (!row) return
    const values: Record<string, PropertyValue> = { [groupProp.id]: optionId ?? '' }
    const durumProp = resolveRole(board, 'durum')
    const tarihProp = resolveRole(board, 'izlemeTarihi')
    const toWatched = Boolean(optionId && durumProp?.id === groupProp.id && isWatchedStatus(board, optionId) && !isWatchedStatus(board, row.values[groupProp.id]))
    if (toWatched && tarihProp && optionId === resolveStatusOption(board, 'izlendi')) {
      const r = addWatchEntry(tarihProp.type, row.values[tarihProp.id], todayIso())
      if (r.value !== undefined) values[tarihProp.id] = r.value
    }
    const label = groupProp.options?.find((o) => o.id === optionId)?.label ?? tt('(boş)')
    const { failed, changes } = await writeMany([{ rowId, values }], tt('{0} → {1}', rowTitleOf(row), label), false)
    if (failed > 0) notify(tt('Değişiklik kaydedilemedi — ARGUS sunucusu açık mı?'), 'danger')
    else if (tarihProp && values[tarihProp.id] !== undefined) notify(tt('"{0}" İzlendi — bugünün tarihi eklendi.', rowTitleOf(row)), 'success', { action: undoToast(changes) })
  }

  // Yapıştırma (Y19): yazılar sütunların tiplerine çevrilir; seçimlerde olmayan etiketler tek seferde seçenek olarak açılır.
  async function pasteCells(cells: { rowId: string; propertyId: string; text: string }[], overflow: number) {
    if (!board) return
    const props = new Map(board.properties.map((p) => [p.id, p]))
    const newLabels = new Map<string, Set<string>>()
    const parsed: { rowId: string; propertyId: string; value: PropertyValue }[] = []
    let skipped = 0
    for (const c of cells) {
      const p = props.get(c.propertyId)
      if (!p || !rowsRef.current.some((r) => r.id === c.rowId)) continue
      const set = newLabels.get(p.id) ?? new Set<string>()
      const raw = rawFromCopy(c.text, p)
      const v = raw !== undefined ? raw : textToValue(p, c.text, set)
      if (set.size) newLabels.set(p.id, set)
      if (v === undefined) {
        skipped++
        continue
      }
      parsed.push({ rowId: c.rowId, propertyId: p.id, value: v })
    }
    if (parsed.length === 0) {
      notify(tt('Yapıştırılan değer bu sütuna uymuyor.'), 'danger')
      return
    }
    // Yeni seçenekler — hepsi tek kayıtta (tek tek açmak birbirinin üstüne yazıyordu)
    const labelIds = new Map<string, string>()
    if (newLabels.size > 0) {
      const nextProps = board.properties.map((p) => {
        const set = newLabels.get(p.id)
        if (!set) return p
        const options = [...(p.options ?? [])]
        for (const label of set) {
          const nid = makeId()
          options.push({ id: nid, label, colorIndex: options.length % OPTION_COLORS.length })
          labelIds.set(`${p.id}|${label}`, nid)
        }
        return { ...p, options }
      })
      try {
        await setProperties(nextProps)
      } catch {
        notify(tt('Yeni seçenekler eklenemedi — ARGUS sunucusu açık mı?'), 'danger')
        return
      }
    }
    const fix = (pid: string, v: PropertyValue): PropertyValue => {
      const one = (x: unknown) => (typeof x === 'string' && x.startsWith('label:') ? (labelIds.get(`${pid}|${x.slice(6)}`) ?? '') : x)
      return (Array.isArray(v) ? (v as unknown[]).map(one).filter(Boolean) : one(v)) as PropertyValue
    }
    const byRow = new Map<string, Record<string, PropertyValue>>()
    for (const x of parsed) byRow.set(x.rowId, { ...(byRow.get(x.rowId) ?? {}), [x.propertyId]: fix(x.propertyId, x.value) })
    const writes = [...byRow].map(([rowId, values]) => ({ rowId, values }))
    const { failed, changes } = await writeMany(writes, tt('Yapıştırma — {0} hücre', parsed.length))
    if (failed > 0) notify(tt('{0} kayıt kaydedilemedi — ARGUS sunucusu açık mı?', failed), 'danger')
    if (changes.length > 0 && failed < writes.length) {
      const extra = [overflow > 0 ? tt('{0} hücre tabloya sığmadı', overflow) : '', skipped > 0 ? tt('{0} değer sütununa uymadı', skipped) : ''].filter(Boolean).join(', ')
      notify(changes.length === 1 ? tt('Yapıştırıldı.') + (extra ? ` (${extra})` : '') : tt('{0} hücreye yapıştırıldı.', changes.length) + (extra ? ` (${extra})` : ''), 'success', {
        action: undoToast(changes),
      })
    } else if (changes.length === 0) notify(tt('Değişen bir şey olmadı — yapıştırılan değerler zaten aynı.'))
  }

  // "+ Yeni Ekle" tıklanınca sadece boş bir satır eklemekle kalmıyor, kullanıcıyı da o satıra
  // götürüyor — butonun asıl amacı bu, aksi halde (yeni satır genelde listenin sonuna düştüğü
  // için) kullanıcı elle en alta inmek zorunda kalıyordu.
  async function createRow() {
    // Galeride adsız boş kayıt açılmasın: önce galerinin ad kutusu açılır (bkz. BoardGallery › NewTile)
    if ((layout === 'galeri' || layout === 'pano') && !MOBILE) {
      setGalleryAdd(true)
      return
    }
    const row = await saveRow(emptyRow())
    if (row) setPendingScrollRowId(row.id)
  }
  createRowRef.current = createRow

  // Detay penceresindeki ‹ › (ve ← →): o an arşivde görünen sıra — filtre, arama ve sıralama uygulanmış liste;
  // gruplanmışsa (tablo/galeri gruplaması, pano sütunları) ekrandaki gibi önce grup sırası, boşlar en sonda.
  function detailNeighbors(rowId: string) {
    const gp =
      layout === 'pano'
        ? kanbanProp
        : board?.properties.find((p) => p.id === groupById && p.type === 'select')
    let list = filteredRows
    if (gp && gp.type === 'select') {
      const order = new Map((gp.options ?? []).map((o, i) => [o.id, i]))
      const rank = (r: Row) => {
        const v = r.values[gp.id]
        return typeof v === 'string' && order.has(v) ? order.get(v)! : Number.MAX_SAFE_INTEGER
      }
      list = filteredRows.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map((x) => x.r)
    }
    const i = list.findIndex((r) => r.id === rowId)
    if (i < 0) return {}
    const name = (r: Row) => (board?.titlePropertyId ? String(r.values[board.titlePropertyId] ?? '') : '')
    const prev = list[i - 1]
    const next = list[i + 1]
    return {
      onPrev: prev ? () => setDetailRow(prev) : undefined,
      onNext: next ? () => setDetailRow(next) : undefined,
      prevTitle: prev ? name(prev) : undefined,
      nextTitle: next ? name(next) : undefined,
    }
  }

  // Satır menüsündeki "Altına Satır Ekle" (ve "Çoğalt") — listenin sonuna değil, tıklanan
  // satırın HEMEN ALTINA düşsün diye yeni satırın `createdAt`'ı o satırla bir sonraki satır
  // arasına enterpole ediliyor (sıralama tamamen createdAt'a göre, bkz. useRows.ts'teki
  // byCreatedAtAsc) — son satırdan sonra ekleniyorsa sadece +1ms yeterli. `valuesOverride`
  // verilmezse boş bir satır (Ekle), verilirse o değerlerin bir kopyası (Çoğalt) eklenir.
  async function insertRowAfter(afterRowId: string, valuesOverride?: Row['values']) {
    const idx = rows.findIndex((r) => r.id === afterRowId)
    const base = valuesOverride ? { ...emptyRow(), values: valuesOverride } : emptyRow()
    if (idx === -1) {
      const row = await saveRow(base)
      if (row) setPendingScrollRowId(row.id)
      return
    }
    // Sıra anahtarı (sortKey) araya yazılıyor; createdAt gerçek eklenme zamanı kalıyor.
    const current = rowOrder(rows[idx])
    const next = rows[idx + 1] ? rowOrder(rows[idx + 1]) : undefined
    const sortKey = next !== undefined && next > current ? (current + next) / 2 : current + 1
    const row = await saveRow({ ...base, sortKey })
    if (row) setPendingScrollRowId(row.id)
  }

  // Altı noktadan tutup sürükleyerek satırın yerini değiştirme (kullanıcı isteği). Aşağı taşınınca
  // bırakılan satırın altına, yukarı taşınınca üstüne yerleşir; sadece sortKey değişir.
  function moveRow(dragId: string, targetId: string) {
    if (dragId === targetId) return
    if (sortProperty || metaSort || search.trim()) {
      notify(tt('Sıralama ya da arama açıkken satırlar taşınamaz — önce onları kapat.'), 'danger')
      return
    }
    const row = rows.find((r) => r.id === dragId)
    const from = rows.findIndex((r) => r.id === dragId)
    const to = rows.findIndex((r) => r.id === targetId)
    if (!row || from === -1 || to === -1) return
    const rest = rows.filter((r) => r.id !== dragId)
    const t = rest.findIndex((r) => r.id === targetId)
    const [prev, next] = from < to ? [rest[t], rest[t + 1]] : [rest[t - 1], rest[t]]
    const a = prev ? rowOrder(prev) : undefined
    const b = next ? rowOrder(next) : undefined
    const sortKey = a === undefined ? b! - 1000 : b === undefined ? a + 1000 : (a + b) / 2
    saveRow({ values: row.values, createdAt: row.createdAt, updatedAt: row.updatedAt, sortKey }, row.id)
  }

  function createRowAfter(afterRowId: string) {
    return insertRowAfter(afterRowId)
  }

  // Satır menüsündeki "Çoğalt" — aynı satırın değerlerinin (JSON ile ayrık) bir kopyasını,
  // orijinalin hemen altına yeni bir kayıt olarak ekler.
  function duplicateRow(rowId: string) {
    const row = rows.find((r) => r.id === rowId)
    if (!row) return
    return insertRowAfter(rowId, JSON.parse(JSON.stringify(row.values)))
  }

  // Silinen kayıtlar Geçmiş'te tutuluyor — onay mesajı bunu söylüyor, silince de "Geri al"lı bildirim çıkıyor.
  async function deleteRowDirect(rowId: string) {
    const ok = await confirm({ message: tt('Bu kayıt silinsin mi? Yanlışlıkla silersen Geçmiş\'ten geri getirebilirsin.'), confirmLabel: tt('Sil'), tone: 'danger' })
    if (!ok) return
    try {
      await removeRow(rowId)
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Silinemedi.'), 'danger')
      return
    }
    notifyDeleted([rowId])
  }

  function notifyDeleted(ids: string[]) {
    if (!board || ids.length === 0) return
    const boardId = board.id
    notify(ids.length === 1 ? tt('Kayıt silindi.') : tt('{0} kayıt silindi.', ids.length), 'info', {
      action: {
        label: tt('Geri al'),
        onClick: async () => {
          const failed = await restoreDeletedRows(boardId, ids)
          await reloadRows().catch(() => {})
          if (failed > 0) notify(tt('{0} kayıt geri getirilemedi — Geçmiş\'ten deneyebilirsin.', failed), 'danger')
          else notify(ids.length === 1 ? tt('Kayıt geri getirildi.') : tt('{0} kayıt geri getirildi.', ids.length), 'success')
        },
      },
    })
  }

  // Toplu silme (tablo başlığındaki "tümünü seç" ya da tek tek işaretlenen satırlar) —
  // onayı BoardTable'ın kendi toplu-işlem çubuğu zaten soruyor, burada tekrar sormuyoruz
  // (aksi halde N kayıt için N kere "emin misin" sorardı).
  async function bulkDeleteRows(rowIds: string[]) {
    const deleted: string[] = []
    try {
      for (const id of rowIds) {
        await removeRow(id)
        deleted.push(id)
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Bazı kayıtlar silinemedi.'), 'danger')
    }
    notifyDeleted(deleted)
  }

  // Tablo satırındaki yenile butonu — sadece başlığa bakıp TMDB'den film/dizi bilgilerini
  // (poster, banner, ülke, yönetmen, sinopsis, oyuncular, diziyse sezon/bölüm) doldurur/
  // yeniler. Sadece bu tıklama anında TMDB'ye çıkar, sonucu board/rows'a yazar ve
  // buradaki state'i tazeler.
  // `always`: Sağlık Kontrolü › "Yeniden eşleştir" — kesin eşleşme olsa da "Hangisi?" listesi açılır (v1.24)
  async function fetchTmdb(rowId: string, always = false) {
    if (!board) return
    let result = await api.fetchTmdb(board.id, rowId, [...tmdbExclude], tmdbOverwriteExisting, { ask: always ? 'always' : true })
    // TMDB'de kesin tek eşleşme yoksa aday listesi geldi: kullanıcı seçene kadar bekle (satırdaki ışık
    // hüzmesi bu sırada sürüyor), vazgeçerse hiçbir şey değişmez.
    if (result.choose) {
      const choices = result.choose
      const row = rows.find((r) => r.id === rowId)
      const origProp = resolveRole(board, 'orjinalAdi')
      const query = String((row && (row.values[board.titlePropertyId] || (origProp && row.values[origProp.id]))) || '')
      const picked = await new Promise<TmdbChoice | null>((resolve) => setTmdbChoice({ query, choices, resolve }))
      setTmdbChoice(null)
      if (!picked) return undefined
      result = await api.fetchTmdb(board.id, rowId, [...tmdbExclude], tmdbOverwriteExisting, {
        forced: { tmdbId: picked.tmdbId, mediaType: picked.mediaType },
      })
    }
    await Promise.all([reloadBoard(), reloadRows()])
    if (result.duplicateOf) {
      notify(tt('Bu içerik arşivde zaten var: "{0}" — mükerrer olabilir, Sağlık Kontrolü\'nden birleştirebilirsin.', result.duplicateOf.title), 'danger')
    }
    return result
  }

  // Üstteki "Genel Güncelleme" butonu — tüm arşivi tarayıp eksik görünen (poster/sinopsis/
  // ülke/yönetmen/fragmanından biri boş) her kaydı sırayla TMDB'den doldurur. "Dolu alanları da
  // güncelle" açıksa (tmdbOverwriteExisting) bunun yerine başlığı olan HER kayıt hedef olur —
  // eksik olsun olmasın, zaten dolu alanların üzerine de TMDB'nin güncel verisi yazılır.
  // Kullanıcı "seçtiklerime / filtredekilere güncelleme, sadece bölüm yenileme var mı" dedi: `mode` 'bolum' ise
  // sadece dizilerin sezon/bölüm listesi yenilenir (başka hiçbir alana dokunulmaz); `scope` hangi kayıtlar —
  // bütün arşiv, şu an görünenler (filtre/arama) ya da tabloda seçilenler (`ids`).
  async function handleBulkUpdate({ mode = 'fill', scope = 'all', ids }: { mode?: BulkMode; scope?: BulkScope; ids?: string[] } = {}) {
    if (!board) return
    if (bulkUpdating) {
      notify(tt('Bir Genel Güncelleme zaten sürüyor — bitmesini bekle ya da durdur.'), 'danger')
      return
    }
    const pool = scope === 'selected' && ids ? rows.filter((r) => ids.includes(r.id)) : scope === 'visible' ? filteredRows : rows
    if (mode === 'bolum') {
      await startEpisodeRefresh(pool, scope)
      return
    }
    // Anahtar yoksa baştan bir kez söyle (eskiden onay penceresinden sonra her kayıt tek tek hata veriyordu)
    try {
      const { tmdbApiKey } = await api.getApiKey()
      if (!tmdbApiKey?.trim()) {
        notify(tt('TMDB\'den bilgi getirmek için önce bir TMDB API anahtarı girmelisin: Ayarlar → Veritabanı → API sekmesi (orada nasıl alınacağı adım adım yazıyor).'), 'danger')
        return
      }
    } catch {
      // kontrol edilemediyse eskisi gibi devam
    }
    // Seçilenlerde eksik olup olmadığına bakılmıyor — kullanıcı onları bilerek seçti (boş alanlar dolar,
    // dizilerin bölümleri ve oyuncular yenilenir).
    const picked = scope === 'selected'
    const where = scope === 'visible' ? tt('görünen ') : scope === 'selected' ? tt('seçili ') : ''
    const targets = tmdbOverwriteExisting || picked ? pool.filter(hasTitleFilled) : pool.filter(isIncomplete)
    if (targets.length === 0) {
      notify(
        tmdbOverwriteExisting || picked
          ? tt('{0} başlığı dolu bir kayıt yok.', scope === 'selected' ? tt('Seçili kayıtlarda') : scope === 'visible' ? tt('Görünen kayıtlarda') : tt('Arşivde'))
          : tt('{0} eksik görünen bir kayıt yok, hepsi dolu görünüyor.', scope === 'visible' ? tt('Görünen kayıtlarda') : tt('Arşivde')),
      )
      return
    }
    // Eksik sütun ya da kapatılmış alan varsa önce bilgilendirme penceresi (onay yerine geçer).
    let exclude = tmdbExclude
    let muted = false
    try {
      muted = Boolean(adviceMuteKey && localStorage.getItem(adviceMuteKey))
    } catch {
      // yoksa sorulur
    }
    const missing = missingFillColumns(board)
      .filter((f) => !tmdbExclude.has(f.key))
      .map((f) => ({ ...f, candidates: fieldCandidates(board, f.key).map((p) => ({ id: p.id, name: p.name })) }))
    const closed = FETCHABLE_FIELDS.filter((f) => !NO_COLUMN_FIELDS.has(f.key) && tmdbExclude.has(f.key))
    if (!muted && (missing.length > 0 || closed.length > 0)) {
      const answer = await new Promise<{ skip: string[]; mute: boolean; columns: Record<string, string> } | null>((resolve) =>
        setFillAdvice({ count: targets.length, missing, closed, resolve }),
      )
      setFillAdvice(null)
      if (!answer) return
      if (answer.mute && adviceMuteKey) {
        try {
          localStorage.setItem(adviceMuteKey, '1')
        } catch {
          // olmazsa yine sorulur
        }
      }
      // "Şu var olan sütuna yaz" dediklerini kaydet (sunucu okumadan önce).
      const colEntries = Object.entries(answer.columns)
      if (colEntries.length > 0) {
        const roles = { ...(board.roles ?? {}) }
        let titleImagePropertyId = board.titleImagePropertyId
        for (const [k, pid] of colEntries) {
          if (k === 'kapakAdi') titleImagePropertyId = pid
          else if (FIELD_ROLE[k]) roles[FIELD_ROLE[k]] = pid
        }
        await saveBoard({ roles, titleImagePropertyId })
      }
      // Pencerede verilen karar kalıcı: açılanlar açık, "gelmesin" denenler dişli menüsünde kapalı kalır.
      const asked = new Set([...missing, ...closed].map((f) => f.key))
      exclude = new Set([...[...tmdbExclude].filter((k) => !asked.has(k)), ...answer.skip])
      saveTmdbExclude(exclude)
    } else if (
      !(await confirm({
      message: tmdbOverwriteExisting
        ? tt('"Dolu alanları da güncelle" açık — {0}{1} kaydın TÜMÜ (eksik olsun olmasın) TMDB\'nin güncel verisiyle güncellenecek. Kayıt sayısına göre biraz sürebilir, istediğin an "Durdur"a basabilirsin.', where, targets.length)
        : picked
          ? tt('Seçili {0} kayıt TMDB\'den güncellensin mi? Boş alanlar doldurulur, yazdıkların ezilmez; dizilerin bölümleri de yenilenir.', targets.length)
          : tt('{0}{1} kayıt eksik görünüyor (poster, sinopsis, ülke, yönetmen ya da fragmandan biri boş). TMDB\'den doldurulsun mu? Kayıt sayısına göre biraz sürebilir, istediğin an "Durdur"a basabilirsin.', scope === 'visible' ? tt('Görünen kayıtlardan ') : '', targets.length),
      confirmLabel: picked ? tt('Güncelle') : tt('Doldur'),
      tone: tmdbOverwriteExisting ? 'danger' : 'info',
    }))
    )
      return

    await startBulkJob(board.id, {
      rowIds: targets.map((r) => r.id),
      exclude: [...exclude],
      overwrite: tmdbOverwriteExisting,
    })
  }

  // "Sadece bölümleri yenile": dizilerin sezon/bölüm listesi TMDB'den yeniden çekilir — yeni çıkan bölümler gelir.
  // Dişli menüsündeki ayarlar hiç değişmeden, diğer bütün alanlar bu sefer için kapalı gönderiliyor.
  async function startEpisodeRefresh(pool: Row[], scope: BulkScope) {
    if (!board) return
    let media: Record<string, 'movie' | 'tv'> = {}
    try {
      media = await api.getTmdbMediaTypes()
    } catch {
      // okunamazsa sadece Kategori'ye bakılır
    }
    // Dizi mi: TMDB eşleşmesi varsa ona, yoksa Kategori'ye ("Dizi", "Anime" dizisi…) bakılır.
    const kategoriProp = resolveRole(board, 'kategori')
    const isSeries = (r: Row) => {
      if (media[r.id]) return media[r.id] === 'tv'
      const v = kategoriProp ? r.values[kategoriProp.id] : undefined
      const label = kategoriProp?.options?.find((o) => o.id === v)?.label ?? ''
      return /dizi|anime/i.test(label)
    }
    const targets = pool.filter((r) => hasTitleFilled(r) && isSeries(r))
    const where = scope === 'visible' ? tt('Görünen kayıtlarda') : scope === 'selected' ? tt('Seçili kayıtlarda') : tt('Arşivde')
    if (targets.length === 0) {
      notify(tt('{0} dizi bulunamadı. (Dizi olduğu, TMDB eşleşmesinden ya da Kategori sütunundan anlaşılıyor.)', where))
      return
    }
    if (
      !(await confirm({
        message: tt('{0}{1} dizinin sezon/bölüm listesi TMDB\'den yenilensin mi? Yeni çıkan bölümler gelir, başka hiçbir bilgi değişmez. İstediğin an "Durdur"a basabilirsin.', scope === 'visible' ? tt('Görünen ') : scope === 'selected' ? tt('Seçili ') : '', targets.length),
        confirmLabel: tt('Yenile'),
        tone: 'info',
      }))
    )
      return
    await startBulkJob(board.id, {
      rowIds: targets.map((r) => r.id),
      exclude: FETCHABLE_FIELDS.map((f) => f.key).filter((k) => k !== 'sezonlar'),
      overwrite: false,
      label: tt('Bölüm yenileme'),
    })
  }

  function rowTitleOf(row: Row): string {
    const tp = board?.properties.find((p) => p.id === board.titlePropertyId)
    return (tp ? titleText(tp, row.values[tp.id]) : '') || tt('İsimsiz')
  }

  // Sunucuda yeni bir Genel Güncelleme işi başlatır (bkz. useBulkJob). Başka bir iş sürüyorsa sunucu reddeder (409).
  async function startBulkJob(boardId: string, req: { rowIds: string[]; exclude: string[]; overwrite: boolean; label?: string }) {
    try {
      const { job: started } = await bulkJobApi.start(boardId, req)
      try {
        localStorage.setItem(JOB_REQ_KEY, JSON.stringify({ ...req, jobId: started.id, boardId } satisfies JobReq))
      } catch {
        // saklanamazsa sadece "Devam et" olmaz
      }
      trackJob(started)
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Genel Güncelleme başlatılamadı.'), 'danger')
    }
  }

  function stopBulk() {
    bulkJobApi
      .cancel()
      .then(refreshJob)
      .catch((e) => notify(e instanceof Error ? e.message : tt('Durdurulamadı.'), 'danger'))
  }

  // Durdurulan işin kalan kayıtlarıyla yeni bir iş — sunucu kayıtları verilen sırayla işlediği için ilk `done` tanesi bitmiş.
  function resumeBulk() {
    const req = readJobReq()
    if (!job || !req || req.jobId !== job.id || bulkUpdating) return
    const rest = req.rowIds.slice(job.done)
    if (rest.length === 0) return
    void startBulkJob(req.boardId, { rowIds: rest, exclude: req.exclude, overwrite: req.overwrite, label: req.label })
  }

  function discardBulk() {
    if (!job) return
    setDismissedJobId(job.id)
    try {
      localStorage.setItem(JOB_DISMISS_KEY, job.id)
    } catch {
      // önemsiz
    }
  }

  // ---- Kayıtlı görünümler (v1.25, bkz. components/table/SavedViews.tsx) ----
  const views = board.views ?? []
  const viewSig = (filtre: string, sortP: string | null, sortD: 'asc' | 'desc', hidden: string[], group: string | null, lay: TableLayout) =>
    JSON.stringify([filtre, sortP, sortP ? sortD : 'asc', [...hidden].sort(), group, lay])
  const currentSig = viewSig(encodeConditions(tableConditions), sortPropertyId, sortDirection, [...hiddenColumnIds], groupById, layout)
  const activeViewId =
    views.find(
      (v) => viewSig(v.filtre ?? '', v.sortPropertyId ?? null, v.sortDirection ?? 'asc', v.hiddenColumnIds ?? [], v.groupByPropertyId ?? null, v.layout ?? 'tablo') === currentSig,
    )?.id ?? null
  function currentViewFields(): Omit<SavedView, 'id' | 'name'> {
    return {
      filtre: encodeConditions(tableConditions),
      sortPropertyId,
      sortDirection,
      hiddenColumnIds: [...hiddenColumnIds],
      groupByPropertyId: groupById,
      layout,
    }
  }
  function applyView(v: SavedView) {
    setTableConditions(decodeConditions(v.filtre || null))
    changeSort(v.sortPropertyId ?? null, v.sortDirection ?? 'asc')
    setHiddenColumns(new Set(v.hiddenColumnIds ?? []))
    changeGroupBy(v.groupByPropertyId ?? null)
    changeLayout(v.layout ?? 'tablo')
  }
  function saveViews(next: SavedView[]) {
    saveBoard({ views: next }).catch(() => notify(tt('Görünüm kaydedilemedi — ARGUS sunucusu açık mı?'), 'danger'))
  }

  // CSV: seçili kayıtlar varsa onlar, yoksa görünen (filtrelenmiş) kayıtlar; görünen sütunlar tablodaki sırayla.
  function exportCsv() {
    if (!board) return
    const selected = new Set(selectedRowIds)
    const list = selected.size > 0 ? filteredRows.filter((r) => selected.has(r.id)) : filteredRows
    const cols = [
      ...board.properties.filter((p) => p.id === board.titlePropertyId),
      ...board.properties.filter((p) => p.id !== board.titlePropertyId && !hiddenColumnIds.has(p.id)),
    ]
    downloadRowsCsv(board, list, cols)
    notify(tt('{0} kayıt CSV olarak indirildi.', list.length), 'success')
  }

  // Araç çubuğu — sayfa aşağı kaydırılıp çubuk üst menünün altında kalınca menünün ortasına taşınır (kullanıcı
  // "aşağı kaydırınca göremiyorum, üst tarafa ortalayıp koy; orada çok sekme varsa görünmesin" dedi). Tek bir
  // yerde çizilir (iki kopya değil), bu yüzden açık arama vb. taşınırken kaybolmaz. Menüdeki sayfa bağlantılarına
  // ya da sağdaki düğmelere değecekse gösterilmez.
  // "Eklendi" sütunu: açıldıysa hep, 'auto'da sadece zaman sıralamasında
  const addedColumn: 'created' | 'updated' | null =
    addedCol === 'off' || (addedCol === 'auto' && !metaSort) ? null : sortPropertyId === META_SORT_UPDATED ? 'updated' : 'created'
  // Panonun sütunları: gruplanan Seçim sütunu, yoksa Durum
  const kanbanProp =
    board.properties.find((p) => p.id === groupById && p.type === 'select') ?? (statusProp && statusProp.type === 'select' ? statusProp : undefined) ?? board.properties.find((p) => p.type === 'select')

  // v1.28: filtreyi VE aramayı tek seferde temizler (boş sonuçtaki düğme ve "Filtreyi temizle")
  function clearFiltersAndSearch() {
    setTableConditions([])
    setSearch('')
    setSearchResetKey((k) => k + 1)
  }
  // Filtre/arama hiçbir kayıt bırakmadıysa (arşiv boş değilken) — tablo ve panoda "Eşleşen kayıt yok" kutusu
  const noMatches = !rowsLoading && rows.length > 0 && filteredRows.length === 0 && (tableConditions.length > 0 || Boolean(search.trim()))
  const noMatchBox = (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900/40 py-12 text-center">
      <Icon name="search" className="h-8 w-8 text-neutral-600" />
      <p className="text-sm text-neutral-400">{tt('Eşleşen kayıt yok')}</p>
      <button onClick={clearFiltersAndSearch} className={`rounded-lg px-3 py-1.5 text-sm ${SECONDARY_BUTTON}`}>
        {tt('Filtreyi ve aramayı temizle')}
      </button>
    </div>
  )

  const toolbarItems = (
    <>
      <LayoutSwitch value={layout} onChange={changeLayout} />
      <ToolbarDivider />
      <TableSearchInput key={searchResetKey} onSearch={setSearch} initial={search} focusSignal={searchFocus} />
      <FilterPopover board={board} conditions={tableConditions} onChange={setTableConditions} />
      <SortPopover
        sortableProps={sortableProps}
        sortPropertyId={sortPropertyId}
        sortDirection={sortDirection}
        onChange={changeSort}
      />
      <ColumnVisibilityPopover
        columns={board.properties.filter((p) => p.id !== board.titlePropertyId)}
        hiddenIds={hiddenColumnIds}
        onToggle={toggleColumnHidden}
        addedOn={Boolean(addedColumn)}
        onToggleAdded={() => saveAddedCol(addedColumn ? 'off' : 'on')}
      />
      <ToolbarIconButton
        onClick={toggleDensity}
        title={density === 'rahat' ? tt('Satırlar: Rahat — sıkıya geçmek için tıkla') : tt('Satırlar: Sıkı — rahata geçmek için tıkla')}
        active={density === 'rahat'}
      >
        <DensityIcon roomy={density === 'rahat'} />
      </ToolbarIconButton>
      <TableMorePopover
        exportCount={selectedRowIds.length > 0 ? selectedRowIds.length : filteredRows.length}
        exportSelected={selectedRowIds.length > 0}
        onExport={exportCsv}
        groupOptions={board.properties.filter((p) => p.type === 'select')}
        groupById={groupById}
        onGroupBy={changeGroupBy}
        showFooter={showFooter}
        onToggleFooter={toggleFooter}
      />
      <ToolbarDivider />
      {columnWork && (
        <div className="flex items-center gap-2 text-xs text-neutral-400 bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5" title={columnWork.label}>
          <BulkRefreshIcon spinning />
          {columnWork.done}/{columnWork.total}
        </div>
      )}
      <TmdbFieldsPopover
        excludedKeys={tmdbExclude}
        onToggle={toggleTmdbField}
        onOpenAll={() => saveTmdbExclude(new Set())}
        board={board}
        onSetColumn={setFieldColumn}
        overwriteExisting={tmdbOverwriteExisting}
        onToggleOverwrite={toggleTmdbOverwrite}
      />
      {bulkUpdating ? (
        <div className="flex items-center gap-2 text-xs text-neutral-400 bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5">
          <BulkRefreshIcon spinning />
          {bulk ? `${bulk.done}/${bulk.total}` : tt('Güncelleniyor...')}
          <button onClick={stopBulk} className="text-rose-400 hover:underline">
            {tt('Durdur')}
          </button>
        </div>
      ) : bulk && canResumeJob ? (
        <ToolbarIconButton onClick={resumeBulk} title={tt('Devam et — {0}: kalan {1} kayıt', bulk.label ?? tt('Genel Güncelleme'), bulk.total - bulk.done)} active>
          <BulkRefreshIcon />
        </ToolbarIconButton>
      ) : (
        <BulkUpdatePopover
          total={rows.length}
          visible={tableConditions.length > 0 || search.trim() ? filteredRows.length : null}
          selected={selectedRowIds.length}
          overwrite={tmdbOverwriteExisting}
          onStart={(mode, scope) => handleBulkUpdate({ mode, scope, ids: selectedRowIds })}
        />
      )}

      <ToolbarDivider />
      <ToolbarIconButton onClick={() => setHistoryFor({ row: null })} title={tt('Geçmiş — arşivdeki bütün değişiklikler, geri alma')}>
        <HistoryIcon />
      </ToolbarIconButton>
      <ToolbarIconButton onClick={() => setHealthOpen(true)} title={tt('Sağlık Kontrolü — sorunlu kayıtları listele')} badge={healthBadge}>
        <HealthIcon />
      </ToolbarIconButton>
      <ToolbarIconButton onClick={() => setDiscoverOpen(true)} title={tt('Keşfet — arşivinde olmayan içerikleri bul')}>
        <CompassIcon />
      </ToolbarIconButton>

      <ToolbarIconButton onClick={() => setGuideOpen(true)} title={tt('Bu tablo nasıl kullanılır?')}>
        <InfoIcon />
      </ToolbarIconButton>

      <button
        onClick={createRow}
        style={primaryButtonStyle}
        className={`ml-1 inline-flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg whitespace-nowrap ${PRIMARY_BUTTON}`}
      >
        <Icon name="plus" className="h-4 w-4" />
        {tt('Yeni Ekle')}
      </button>
    </>
  )

  return (
    <div className={MOBILE ? 'px-4 pt-1 pb-6' : 'px-4 py-6'}>
      {MOBILE ? (
        // Telefonda masaüstü araç çubuğu yerine: arama kutusu, filtre, sıralama ve "+" (Netflix'teki gibi sade)
        <div className="flex items-center gap-2 mb-3">
          <label className="flex-1 min-w-0 flex items-center gap-2 rounded-full bg-neutral-900 border border-neutral-800 px-3.5 h-11 text-neutral-400">
            <SearchIcon />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tt('Arşivde ara')}
              className="flex-1 min-w-0 bg-transparent outline-none text-[15px] text-neutral-100 placeholder:text-neutral-500"
            />
            {search && (
              <button onClick={() => setSearch('')} aria-label={tt('Aramayı temizle')} className="text-neutral-500 px-1">
                <Icon name="close" className="h-4 w-4" />
              </button>
            )}
          </label>
          <FilterPopover board={board} conditions={tableConditions} onChange={setTableConditions} />
          <SortPopover
            sortableProps={sortableProps}
            sortPropertyId={sortPropertyId}
            sortDirection={sortDirection}
            onChange={changeSort}
          />
          <button onClick={() => setEditRow('new')} title={tt('Yeni Kayıt')} className="h-11 w-11 shrink-0 flex items-center justify-center rounded-full bg-neutral-50 text-neutral-950">
            <Icon name="plus" className="h-5 w-5" />
          </button>
        </div>
      ) : (
      <section className="rounded-2xl border border-neutral-800 bg-neutral-900/50 px-4 sm:px-5 py-4 mb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <button
            onClick={() => navigate('/arsivlerim')}
            title={tt('Arşivlerime dön')}
            className="h-9 w-9 shrink-0 flex items-center justify-center rounded-lg border border-neutral-800 text-neutral-400 hover:text-neutral-50 hover:border-neutral-600 transition"
          >
            <ArrowLeftIcon />
          </button>
          <div className="flex-1 min-w-[12rem]">
            <BoardNameInput name={board.name} onSave={(name) => saveBoard({ name })} />
            <p className="text-xs text-neutral-500 mt-0.5">
              {ttx('{0} kayıt{1}', rows.length, statusSummary.map((s) => ` · ${s.count} ${s.label.toLocaleLowerCase('tr')}`).join(''))}
            </p>
          </div>

        {/* Menüden geri dönünce yumuşakça belirir (kullanıcı "çat diye geçiyor, animasyonla geçsin" dedi) */}
        <div
          ref={setToolsEl}
          className="flex flex-wrap items-center gap-1 min-h-9"
          style={!docked && wasDocked.current ? { animation: 'argus-dock-back .45s cubic-bezier(.2,.8,.3,1)' } : undefined}
        >
          {docked ? null : toolbarItems}
        </div>
        </div>
      </section>
      )}
      {docked &&
        navbarSlot &&
        createPortal(
          <div
            ref={dockRef}
            // Menüdeyken düğmeler biraz daha küçük (36 → 32 px); yukarıdan kayarak belirir. Sığmıyorsa ya da üstteki
            // arama açıksa soluklaşıp kaybolur.
            style={{ translate: `${dockShift ?? 0}px 0`, animation: 'argus-dock-in .5s cubic-bezier(.2,.8,.3,1)' }}
            className={`flex items-center gap-0.5 rounded-xl border border-neutral-800 bg-neutral-900/95 backdrop-blur-sm px-1.5 py-1 shadow-lg shadow-black/40 transition-opacity duration-200 [&_button.h-9]:h-8 [&_button.h-9]:w-8 ${
              dockShift === null || globalSearchOpen ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
            }`}
          >
            {toolbarItems}
          </div>,
          navbarSlot,
        )}

      {bulk && (
        <BulkUpdatePanel
          state={bulk}
          onStop={stopBulk}
          onResume={resumeBulk}
          onDiscard={discardBulk}
          canResume={canResumeJob}
          retryable={job && job.state !== 'running' ? (job.retryable ?? 0) : 0}
          onRetryFailed={() =>
            careApi
              .retryFailedBulk()
              .then(({ job: started }) => trackJob(started))
              .catch((e) => notify(e instanceof Error ? e.message : tt('Genel Güncelleme başlatılamadı.'), 'danger'))
          }
        />
      )}

      {statusProp && statusSummary.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar mb-4">
          {[{ id: null as string | null, label: tt('Hepsi'), count: rows.length, colorIndex: -1 }, ...statusSummary].map((s) => {
            const active =
              s.id === null
                ? tableConditions.length === 0
                : tableConditions.length === 1 &&
                  tableConditions[0].propertyId === statusProp.id &&
                  tableConditions[0].exclude.length === 0 &&
                  tableConditions[0].include.length === 1 &&
                  tableConditions[0].include[0] === s.id
            const c = s.colorIndex >= 0 ? OPTION_COLORS[s.colorIndex % OPTION_COLORS.length] : null
            return (
              <button
                key={s.id ?? 'hepsi'}
                onClick={() => (s.id === null ? setFilter(null, null) : setFilter(statusProp.id, s.id))}
                className={`shrink-0 inline-flex items-center gap-2 text-sm rounded-full px-3.5 py-1.5 transition ${active ? CHIP_ON : CHIP_OFF}`}
              >
                {c && <span className={`h-2 w-2 rounded-full border ${c.bg} ${c.border}`} />}
                {s.label}
                <span className={`text-xs tabular-nums ${active ? 'text-[#00c0fa]' : 'text-neutral-500'}`}>{s.count}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Telefonda kayıtlı görünümler: yana kayan çipler (v1.26, bkz. mobile/MobileViewChips) */}
      {MOBILE && !rowsLoading && (
        <MobileViewChips
          views={views}
          activeId={activeViewId}
          canSave={tableConditions.length > 0 || sortPropertyId !== null}
          onApply={applyView}
          onClear={() => {
            setTableConditions([])
            changeSort(null, 'asc')
          }}
          onSave={(name) => {
            saveViews([...views, { id: makeId(), name, ...currentViewFields() }])
            notify(tt('"{0}" görünümü kaydedildi.', name), 'success')
          }}
          onRename={(vid, name) => saveViews(views.map((v) => (v.id === vid ? { ...v, name } : v)))}
          onOverwrite={(vid) => {
            saveViews(views.map((v) => (v.id === vid ? { ...v, ...currentViewFields() } : v)))
            notify(tt('Görünüm şu anki halle güncellendi.'), 'success')
          }}
          onDelete={(vid) => saveViews(views.filter((v) => v.id !== vid))}
        />
      )}
      {/* Kayıtlı görünümler ve (filtre/arama açıkken) "X kayıttan Y" + "Filtreyi temizle" — tablonun ALTINDA değil
          üstünde, 900 satırlık bir tabloda en alta inmeden görülsün (v1.25). */}
      {!rowsLoading && (!MOBILE || filteredRows.length !== rows.length) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3">
          {!MOBILE && (
            <div className="min-w-0 flex-1">
              <SavedViews
                views={views}
                activeId={activeViewId}
                onApply={applyView}
                onSave={(name) => {
                  saveViews([...views, { id: makeId(), name, ...currentViewFields() }])
                  notify(tt('"{0}" görünümü kaydedildi.', name), 'success')
                }}
                onRename={(vid, name) => saveViews(views.map((v) => (v.id === vid ? { ...v, name } : v)))}
                onOverwrite={(vid) => {
                  saveViews(views.map((v) => (v.id === vid ? { ...v, ...currentViewFields() } : v)))
                  notify(tt('Görünüm şu anki halle güncellendi.'), 'success')
                }}
                onDelete={(vid) => saveViews(views.filter((v) => v.id !== vid))}
              />
            </div>
          )}
          {filteredRows.length !== rows.length && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-500 ml-auto">
              <span>
                {ttx('{0} kayıttan {1} tanesi gösteriliyor', rows.length, <span className="text-neutral-200 font-medium">{filteredRows.length}</span>)}
              </span>
              {/* v1.28: "Filtreyi temizle" aramayı da temizliyor (eskiden arama açık kalıyordu) */}
              {(tableConditions.length > 0 || search) && (
                <button onClick={clearFiltersAndSearch} className="text-[#00c0fa] hover:underline">
                  {search && tableConditions.length > 0 ? tt('Filtreyi ve aramayı temizle') : search ? tt('Aramayı temizle') : tt('Filtreyi temizle')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {rowsLoading ? (
        <PageSkeleton kind="rows" />
      ) : MOBILE ? (
        noMatches ? noMatchBox : <MobileBoardList board={board} rows={filteredRows} onOpen={setDetailRow} />
      ) : layout === 'galeri' ? (
        <BoardGallery
          board={board}
          rows={filteredRows}
          groupProp={board.properties.find((p) => p.id === groupById && p.type === 'select') ?? null}
          onOpenRow={setDetailRow}
          // Önce ad sorulur (adsız boş kayıt açılmasın); ad girilince kayıt oluşur ve detayı açılır — TMDB "Güncelle" orada
          onAddRow={async (name) => {
            try {
              const base = emptyRow()
              const row = await saveRow(board.titlePropertyId ? { ...base, values: { [board.titlePropertyId]: name } } : base)
              if (row) setDetailRow(row)
            } catch (e) {
              notify(e instanceof Error ? e.message : tt('Kaydedilemedi.'), 'danger')
            }
          }}
          addOpen={galleryAdd}
          onAddOpenChange={setGalleryAdd}
          onClearFilters={noMatches ? clearFiltersAndSearch : undefined}
        />
      ) : layout === 'pano' ? (
        kanbanProp ? (
          <>
            {/* Panoda da "+ Yeni Ekle" önce ad sorar (galerideki gibi) — adsız boş kart açılmasın */}
            {galleryAdd && !MOBILE && (
              <PanoNewName
                onCancel={() => setGalleryAdd(false)}
                onCreate={async (name) => {
                  setGalleryAdd(false)
                  try {
                    const base = emptyRow()
                    const row = await saveRow(board.titlePropertyId ? { ...base, values: { ...base.values, [board.titlePropertyId]: name } } : base)
                    if (row) setDetailRow(row)
                  } catch (e) {
                    notify(e instanceof Error ? e.message : tt('Kaydedilemedi.'), 'danger')
                  }
                }}
              />
            )}
            {noMatches ? (
              noMatchBox
            ) : (
              <BoardKanban board={board} rows={filteredRows} groupProp={kanbanProp} onOpen={setDetailRow} onMove={(rowId, optionId) => void moveOnBoard(kanbanProp, rowId, optionId)} />
            )}
          </>
        ) : (
          <p className="py-16 text-center text-sm text-neutral-500">{tt('Pano için bir Seçim sütunu gerekiyor (ör. Durum).')}</p>
        )
      ) : (
        <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
        <BoardTable
          ref={boardTableRef}
          board={board}
          rows={filteredRows}
          hiddenColumnIds={hiddenColumnIds}
          onAddProperty={addProperty}
          onDeleteProperty={deleteProperty}
          onRenameProperty={renameProperty}
          onChangePropertyType={changePropertyType}
          onResizeProperty={resizeProperty}
          onRenameOption={renameOption}
          onChangeOptionColor={changeOptionColor}
          onDeleteOption={deleteOption}
          onDeleteOptions={deleteOptions}
          onClearColumn={clearColumn}
          onAddOption={addOptionToProperty}
          onAddCriterion={addCriterionToProperty}
          onRenameCriterion={renameCriterion}
          onDeleteCriterion={deleteCriterion}
          onUpdateCell={updateCell}
          onCreateRow={createRow}
          onAddRowAfter={createRowAfter}
          onDuplicateRow={duplicateRow}
          onDeleteRow={deleteRowDirect}
          onShowRowHistory={(row) => setHistoryFor({ row })}
          onOpenDetail={setDetailRow}
          onBulkDeleteRows={bulkDeleteRows}
          onSelectionChange={setSelectedRowIds}
          onBulkUpdateRows={(ids, mode) => handleBulkUpdate({ mode, scope: 'selected', ids })}
          bulkUpdating={bulkUpdating}
          onReorderProperties={reorderProperties}
          onSetCoverProperty={setCoverProperty}
          onSetTitleImageProperty={setTitleImageProperty}
          onSetPropertyRole={setPropertyRole}
          onSetStatusOption={setStatusOption}
          onFetchTmdb={fetchTmdb}
          density={density}
          duplicateRowIds={duplicateRowIds}
          onMoveRow={moveRow}
          lastEpisodeDates={lastEpisodeDates}
          groupByProp={board.properties.find((p) => p.id === groupById && p.type === 'select') ?? null}
          showFooter={showFooter}
          onHideFooter={toggleFooter}
          onMarkWatched={(ids, entry) => void markWatched(ids, entry)}
          onPasteCells={(cells, overflow) => void pasteCells(cells, overflow)}
          addedColumn={addedColumn}
          onHideAddedColumn={() => saveAddedCol('off')}
          optionTools={{
            allRows: rowsLoading ? undefined : rows,
            onReorderOptions: optionTools.reorderOptions,
            onMergeOption: (pid, from, to) => void optionTools.mergeOption(pid, from, to),
          }}
          onPeekRow={onPeekRow}
          peekRowId={peekOpen ? peekRowId : null}
        />
        {noMatches && <div className="mt-3">{noMatchBox}</div>}
        {/* v1.28: sol alttaki yenile / en üste / en alta düğmeleri en alttaki satırların üstüne binmesin diye boşluk */}
        <div aria-hidden className="h-36" />
        </div>
        {peekOpen && (
          <RowPeek
            board={board}
            row={filteredRows.find((r) => r.id === peekRowId) ?? filteredRows[0] ?? null}
            onClose={() => {
              setPeekOpen(false)
              writePeekOpen(false)
            }}
            onOpen={setDetailRow}
            onWatchedToday={(row) => void markWatched([row.id], todayIso())}
          />
        )}
        </div>
      )}
      {!rowsLoading && !MOBILE && (
        <ScrollEndsButtons
          onRefresh={async () => {
            try {
              await Promise.all([reloadBoard(), reloadRows()])
              notify(tt('Arşiv yenilendi.'), 'success')
            } catch {
              notify(tt('Yenilenemedi — sunucuya ulaşılamadı.'), 'danger')
            }
          }}
        />
      )}
      {tmdbChoice && (
        <TmdbChoiceModal
          query={tmdbChoice.query}
          choices={tmdbChoice.choices}
          onPick={(c) => tmdbChoice.resolve(c)}
          onCancel={() => tmdbChoice.resolve(null)}
        />
      )}


      {detailRow && (
        <RowDetailModal
          board={board}
          row={rows.find((r) => r.id === detailRow.id) ?? detailRow}
          onClose={() => setDetailRow(null)}
          editable
          onFetchTmdb={fetchTmdb}
          onEdit={MOBILE ? () => setEditRow(rows.find((r) => r.id === detailRow.id) ?? detailRow) : undefined}
          {...(MOBILE ? {} : detailNeighbors(detailRow.id))}
          // Komşu kayda geçince pencere baştan kurulur (sezon seçimi, kaydırma, açık bölümler eski kayıttan kalmasın)
          key={detailRow.id}
        />
      )}
      {editRow && (
        <RowEditorModal
          board={board}
          row={editRow === 'new' ? null : editRow}
          titleOnly={editRow === 'new'}
          onClose={() => setEditRow(null)}
          onAddOption={addOptionToProperty}
          onSave={async (values) => {
            try {
              if (editRow === 'new') {
                const saved = await saveRow({ ...emptyRow(), values })
                setEditRow(null)
                if (saved) {
                  setDetailRow(saved)
                  // Adı yazıldıysa TMDB'den doldur (PC'ye bağlı değilken sessizce geçer, sonra "Güncelle" ile yapılabilir)
                  if (board.titlePropertyId && values[board.titlePropertyId]) fetchTmdb(saved.id)?.catch(() => {})
                }
              } else {
                // Pencerenin açıldığı andaki haline göre: sadece kullanıcının değiştirdiği alanlar yazılır
                await saveRow({ ...editRow, values, updatedAt: Date.now() }, editRow.id, editRow.values)
                setEditRow(null)
                notify(tt('Kaydedildi.'), 'success')
              }
            } catch (e) {
              notify(e instanceof Error ? e.message : tt('Kaydedilemedi.'), 'danger')
            }
          }}
          onDelete={
            editRow === 'new'
              ? undefined
              : async () => {
                  if (!(await confirm({ message: tt('Bu kayıt silinsin mi? Yanlışlıkla silersen Geçmiş\'ten geri getirebilirsin.'), confirmLabel: tt('Sil'), tone: 'danger' }))) return
                  await removeRow(editRow.id)
                  setEditRow(null)
                  setDetailRow(null)
                  notifyDeleted([editRow.id])
                }
          }
        />
      )}

      {guideOpen && <TableGuideModal onClose={() => setGuideOpen(false)} />}

      {historyFor && (
        <HistoryModal
          board={board}
          row={historyFor.row}
          onClose={() => setHistoryFor(null)}
          onChanged={() => {
            reloadBoard()
            reloadRows()
          }}
        />
      )}

      {fillAdvice && (
        <TmdbFillAdviceModal
          count={fillAdvice.count}
          overwrite={tmdbOverwriteExisting}
          missing={fillAdvice.missing}
          closed={fillAdvice.closed}
          onDone={fillAdvice.resolve}
        />
      )}

      {discoverOpen && <DiscoverModal boardId={board.id} exclude={[...tmdbExclude]} onClose={() => setDiscoverOpen(false)} />}

      {healthOpen && (
        <HealthCheckModal
          board={board}
          rows={rows}
          missingImageRows={missingImageRows}
          incompleteRows={incompleteRowsForHealth}
          incompleteChecks={incompletenessChecks}
          onIgnore={(rowIds, propertyId) => {
            const next = { ...(board.healthIgnore ?? {}) }
            for (const id of rowIds) next[id] = [...new Set([...(next[id] ?? []), propertyId])]
            saveBoard({ healthIgnore: next })
            const name = board.properties.find((p) => p.id === propertyId)?.name ?? tt('Bu alan')
            notify(rowIds.length === 1 ? tt('Bu kayıtta {0} artık sorulmayacak.', name) : tt('{0} kayıtta {1} artık sorulmayacak.', rowIds.length, name))
          }}
          onIgnoreMany={(pairs) => {
            const next = { ...(board.healthIgnore ?? {}) }
            for (const { rowId, propertyId } of pairs) next[rowId] = [...new Set([...(next[rowId] ?? []), propertyId])]
            saveBoard({ healthIgnore: next })
            notify(tt('{0} kayıtta eksik alanlar artık sorulmayacak.', new Set(pairs.map((p) => p.rowId)).size))
          }}
          onUnignore={(pairs) => {
            const next = { ...(board.healthIgnore ?? {}) }
            for (const { rowId, propertyId } of pairs) {
              const left = (next[rowId] ?? []).filter((id) => id !== propertyId)
              if (left.length) next[rowId] = left
              else delete next[rowId]
            }
            saveBoard({ healthIgnore: next })
            notify(pairs.length === 1 ? tt('Bu alan yine sorulacak.') : tt('{0} alan yine sorulacak.', pairs.length))
          }}
          onResetIgnored={() => {
            saveBoard({ healthIgnore: {} })
            notify(tt('Sorulmayan alanların hepsi yine sorulacak.'))
          }}
          onOpenRow={(row) => {
            setHealthOpen(false)
            setDetailRow(row)
          }}
          onSetValues={async (changes) => {
            try {
              for (const c of changes) {
                const r = rows.find((x) => x.id === c.rowId)
                if (r) await saveRow({ values: { ...r.values, ...c.values }, createdAt: r.createdAt, updatedAt: Date.now() }, r.id, r.values)
              }
              notify(changes.length === 1 ? tt('Kayıt düzeltildi.') : tt('{0} kayıt düzeltildi.', changes.length), 'success')
            } catch (e) {
              notify(e instanceof Error ? e.message : tt('Kaydedilemedi.'), 'danger')
            }
          }}
          onMerge={async (keepId, removeIds) => {
            try {
              const res = await api.mergeRows(board.id, keepId, removeIds)
              await reloadRows()
              notify(
                res.movedFields.length > 0
                  ? tt('{0} mükerrer kayıt birleştirildi, aktarılan: {1}', removeIds.length, res.movedFields.join(', '))
                  : tt('{0} mükerrer kayıt silindi (aktarılacak ek bilgi yoktu).', removeIds.length),
                'success',
              )
            } catch {
              notify(tt('Birleştirilemedi.'), 'danger')
            }
          }}
          onIgnoreDuplicate={(rowIds) => {
            const pairs = new Set(board.duplicateIgnore ?? [])
            for (const a of rowIds) for (const b of rowIds) if (a < b) pairs.add(`${a}|${b}`)
            saveBoard({ duplicateIgnore: [...pairs] })
            notify(tt('Bu kayıtlar bir daha mükerrer diye gösterilmeyecek.'))
          }}
          onRematch={async (row) => {
            try {
              const r = await fetchTmdb(row.id, true)
              if (r) notify(tt('"{0}" yeniden eşleştirildi.', rowTitleOf(row)), 'success')
            } catch (e) {
              notify(e instanceof Error ? e.message : tt('Eşleştirilemedi.'), 'danger')
            }
          }}
          onIgnoreVerify={(rowId) => {
            saveBoard({ verifyIgnore: [...new Set([...(board.verifyIgnore ?? []), rowId])] })
            notify(tt('Bu kayıt bir daha şüpheli diye gösterilmeyecek.'))
          }}
          onClose={() => setHealthOpen(false)}
        />
      )}
    </div>
  )
}

// Pano görünümünde "+ Yeni Ekle" için küçük ad kutusu (Enter: oluştur, Esc: vazgeç)
function PanoNewName({ onCreate, onCancel }: { onCreate: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const ok = name.trim().length > 0
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#00c0fa]/60 bg-neutral-900 px-3 py-2">
      <span className="text-xs text-neutral-400">{tt('Yeni kaydın adı')}</span>
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && ok) {
            e.preventDefault()
            onCreate(name.trim())
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onCancel()
          }
        }}
        placeholder={tt('ör. Inception')}
        className="min-w-0 flex-1 rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-sm text-neutral-100 outline-none focus:border-[#00c0fa]"
      />
      <button type="button" disabled={!ok} onClick={() => onCreate(name.trim())} style={primaryButtonStyle} className={`text-xs rounded-lg px-3 py-1.5 ${PRIMARY_BUTTON}`}>
        {tt('Oluştur')}
      </button>
      <button type="button" onClick={onCancel} className={`text-xs rounded-lg px-3 py-1.5 ${SECONDARY_BUTTON}`}>
        {tt('Vazgeç')}
      </button>
    </div>
  )
}
