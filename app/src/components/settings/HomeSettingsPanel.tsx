import { useEffect, useState } from 'react'
import { useBoards } from '../../hooks/useBoards'
import { useHomeSettings } from '../../hooks/useHomeSettings'
import {
  HOME_LAYOUT_LABELS,
  SHOWCASE_STYLE_LABELS,
  type HomeLayout,
  type ShowcaseStyle,
  type HomeSection,
  type MoodRowSettings,
  type HomeSettings,
} from '../../types'
import { homeRowOrder, withOrder } from '../../lib/homeRows'
import HomeSectionEditor from '../HomeSectionEditor'
import MoodRowEditor from '../MoodRowEditor'
import MultiFilterEditor from '../MultiFilterEditor'
import PickerPoolEditor from '../PickerPool'
import { filterConditions, withConditions } from '../../lib/filters'
import AutoFillFilterEditor from './AutoFillFilterEditor'
import ToggleSwitch from '../ToggleSwitch'
import Select from '../Select'
import { BRAND_TEXT } from '../../lib/theme'
import { PanelHeader, SettingsSection, SettingsTabs, choiceClass } from './SettingsUi'
import { tt } from '../../lib/i18n'
import { useToast } from '../../hooks/useToast'
import { PickerExtras } from './ExtraSettings'
import { SERIES_SPOT_DEFAULTS, SERIES_SPOT_EVERY } from '../home/SeriesSpotlight'

const TABS = [
  { id: 'gorunum', label: tt('Görünüm') },
  { id: 'sayfalar', label: tt('Sayfalar') },
  { id: 'mod', label: tt('Modlar') },
  { id: 'nizlesem', label: tt('Ne İzlesem?') },
] as const
type TabId = (typeof TABS)[number]['id']

// Sabit hex yerine CSS değişkenine işaret ediyorlar (bkz. YardimMerkezi.tsx'teki aynı not) —
// açık temada da doğru renklere dönsünler diye.
const WF_FILL = 'var(--color-neutral-800)'
const WF_STROKE = 'var(--color-neutral-600)'
const WF_LINE = 'var(--color-neutral-700)'
const WF_EMPHASIS = 'var(--color-neutral-400)'

// İki taslak da AYNI yapıyı (sayfa boyunca alt alta dizilen, HER BİRİ kendi içinde sağa-sola
// kaydırmalı satırlar) gösteriyor — kullanıcı "bu dikey görünümün farkı dikey posterlerin
// gelmesi sadece" dedi: "Izgara" hiçbir yerde çok-satırlı bir ızgaraya dönüşmüyor, SADECE
// kartların kendisi (yatay banner / dikey poster) farklı. Bu yüzden iki taslak da iki satır
// gösteriyor, tek fark satırlardaki kartların en/boy oranı.
function TwoRowsSvg({ wide }: { wide: boolean }) {
  const cardW = wide ? 58 : 30
  const cardH = wide ? 34 : 40
  const xs = wide ? [8, 74, 140] : [8, 46, 84, 122]
  const lastW = wide ? 32 : 20
  const arrowX = wide ? 160 : 152
  const rowY = [6, 50]
  return (
    <svg viewBox="0 0 180 100" className="w-full h-auto block">
      {rowY.map((y) => (
        <g key={y}>
          {xs.slice(0, -1).map((x) => (
            <rect key={x} x={x} y={y} width={cardW} height={cardH} rx={4} fill={WF_FILL} stroke={WF_STROKE} strokeWidth={1.2} />
          ))}
          <rect
            x={xs[xs.length - 1]}
            y={y}
            width={lastW}
            height={cardH}
            rx={4}
            fill={WF_FILL}
            stroke={WF_STROKE}
            strokeWidth={1.2}
            opacity={0.45}
          />
          <path
            d={`M${arrowX} ${y + cardH / 2}h9M${arrowX + 5} ${y + cardH / 2 - 5}l5 5-5 5`}
            stroke={BRAND_TEXT}
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </g>
      ))}
    </svg>
  )
}

// "Yatay" — YATAY/geniş (aspect-video) kartlar, HomeCard'ın `landscape=true` hâliyle aynı.
function YataySvg() {
  return <TwoRowsSvg wide />
}

// "Dikey" (eski adı "Izgara (grid)" — kullanıcı "ızgara grid in adı dikey olsun" dedi, sadece
// etiket değişti, veri anahtarı hâlâ 'izgara', bkz. types.ts) — DİKEY (aspect-[2/3]) poster
// kartlar, HomeCard'ın `landscape=false` hâliyle aynı; yapı (iki kaydırmalı satır) YATAY ile
// birebir aynı, sadece kart oranı farklı.
function DikeySvg() {
  return <TwoRowsSvg wide={false} />
}

// Vitrin görünümü seçeneklerinin taslakları (bkz. types.ts ShowcaseStyle). Üçünde de üstte vitrin,
// altında bir kart satırı var; fark vitrinin kendisinde.
function VitrinStyleSvg({ style }: { style: ShowcaseStyle }) {
  const full = style === 'sinema'
  return (
    <svg viewBox="0 0 180 100" className="w-full h-auto block">
      {/* üst menü çizgisi */}
      <rect x={full ? 8 : 12} y={4} width={22} height={4} rx={2} fill={WF_LINE} />
      {full ? (
        <>
          <rect x={0} y={0} width={180} height={66} rx={4} fill={WF_FILL} stroke={WF_STROKE} strokeWidth={1.2} />
          <rect x={0} y={46} width={180} height={20} fill={WF_FILL} opacity={0.7} />
          <rect x={10} y={4} width={22} height={4} rx={2} fill={WF_LINE} />
        </>
      ) : (
        <rect x={10} y={12} width={160} height={52} rx={7} fill={WF_FILL} stroke={WF_STROKE} strokeWidth={1.2} />
      )}
      <rect x={full ? 12 : 20} y={full ? 30 : 30} width={48} height={7} rx={3} fill={WF_EMPHASIS} />
      <rect x={full ? 12 : 20} y={full ? 42 : 42} width={26} height={6} rx={3} fill={BRAND_TEXT} />
      {style !== 'slayt' && (
        <g>
          <circle cx={full ? 150 : 148} cy={30} r={8} fill="none" stroke={BRAND_TEXT} strokeWidth={1.4} />
          <path d={`M${full ? 147.5 : 145.5} 26v8l7-4-7-4Z`} fill={BRAND_TEXT} />
        </g>
      )}
      {style === 'slayt' &&
        [0, 1, 2, 3].map((i) => (
          <rect
            key={i}
            x={134 + i * 8}
            y={56}
            width={i === 0 ? 10 : 4}
            height={3}
            rx={1.5}
            fill={i === 0 ? BRAND_TEXT : WF_LINE}
            transform={i > 0 ? 'translate(6 0)' : undefined}
          />
        ))}
      {[10, 66, 122].map((x) => (
        <rect
          key={x}
          x={x}
          y={74}
          width={50}
          height={22}
          rx={3}
          fill={WF_FILL}
          stroke={WF_STROKE}
          strokeWidth={1}
          opacity={x === 122 ? 0.5 : 1}
        />
      ))}
    </svg>
  )
}

const SHOWCASE_STYLE_HINTS: Record<ShowcaseStyle, string> = {
  klasik: tt('Kenarlardan içeride, köşeleri yuvarlak; fragmanı oynar.'),
  sinema: tt('Ekranı kenardan kenara kaplar, menünün arkasına kadar uzanır.'),
  slayt: tt('Fragman yok; birkaç içerik sırayla değişir, noktalardan seçilir.'),
}

// Vitrin ayarının taslağı — geniş bir afiş (oynat üçgeni + iki metin çubuğu) üstte, altında
// üç küçük kart: "ana sayfanın en üstünde, gerisinin üzerinde durur" fikrini tek bakışta anlatıyor.
function VitrinSvg() {
  return (
    <svg viewBox="0 0 180 90" className="w-full h-auto block">
      <rect x={4} y={4} width={172} height={48} rx={6} fill={WF_FILL} stroke={WF_STROKE} strokeWidth={1.2} />
      <circle cx={28} cy={28} r={10} fill="none" stroke={BRAND_TEXT} strokeWidth={1.6} />
      <path d="M25 23v10l9-5-9-5Z" fill={BRAND_TEXT} />
      <rect x={48} y={18} width={62} height={7} rx={3} fill={WF_EMPHASIS} />
      <rect x={48} y={30} width={42} height={5} rx={2.5} fill={WF_LINE} />
      {[4, 62, 120].map((x) => (
        <rect key={x} x={x} y={60} width={54} height={26} rx={4} fill={WF_FILL} stroke={WF_STROKE} strokeWidth={1} />
      ))}
    </svg>
  )
}

// Düz bir sayısal <input>, her tuş vuruşunda `onChange`de min/max'a kırpıp kaydediyorsa
// (önceki sürüm) çok basamaklı bir sayı yazmak imkansız oluyor — ör. min=6 iken "45" yazmak
// isteyince ilk "4" hemen "6"ya kırpılıyor, ikinci tuşla "65" oluyor. Kullanıcı "sayı
// giremiyorum düzgünce" dedi. Bunun yerine serbestçe yazılabilen bir taslak tutuluyor,
// kırpma/kaydetme sadece odak kaybedince (blur) ya da Enter'a basınca oluyor.
function ClampedNumberInput({
  value,
  min,
  max,
  onCommit,
  className,
}: {
  value: number
  min: number
  max: number
  onCommit: (v: number) => void
  className?: string
}) {
  const [draft, setDraft] = useState(String(value))

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  function commit() {
    const n = Math.max(min, Math.min(max, Number(draft) || min))
    setDraft(String(n))
    if (n !== value) onCommit(n)
  }

  return (
    <input
      type="number"
      min={min}
      max={max}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className={className}
    />
  )
}

// Listede olup ana sayfada her zaman görünmeyen satırlar
const ROW_HINTS: Record<string, string> = {
  'on-this-day': tt('o gün için bir şey yoksa görünmez'),
  'new-episodes': tt('yeni bölüm yoksa görünmez'),
  'top-rated': tt('puanlı içerik 3\'ten azsa görünmez'),
  forgotten: tt('hatırlatılacak bir şey yoksa görünmez'),
  aklimda: tt('aklına bir şey eklemediysen görünmez'),
}

// "Satırların sırası": açık olan bütün satırlar tek listede (bkz. lib/homeRows.ts). ↑ ↓ ya da sürükle-bırak.
function RowOrderList({ settings, onSave }: { settings: HomeSettings; onSave: (s: HomeSettings) => void }) {
  const list = homeRowOrder(settings)
  const [drag, setDrag] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  function commit(keys: string[]) {
    onSave({ ...settings, homeRowOrder: withOrder(settings, keys) })
  }
  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= list.length) return
    const keys = list.map((e) => e.key)
    const [k] = keys.splice(from, 1)
    keys.splice(to, 0, k)
    commit(keys)
  }
  if (!list.length) return <p className="text-xs text-neutral-500">{tt('Açık bir satır yok.')}</p>
  return (
    <ol className="space-y-1.5">
      {list.map((e, i) => (
        <li
          key={e.key}
          draggable
          onDragStart={(ev) => {
            ev.dataTransfer.effectAllowed = 'move'
            ev.dataTransfer.setData('text/plain', e.key)
            setTimeout(() => setDrag(i), 0)
          }}
          onDragEnd={() => {
            setDrag(null)
            setOver(null)
          }}
          onDragOver={(ev) => {
            if (drag === null) return
            ev.preventDefault()
            if (over !== i) setOver(i)
          }}
          onDrop={(ev) => {
            ev.preventDefault()
            if (drag !== null) move(drag, i)
            setDrag(null)
            setOver(null)
          }}
          className={`flex items-center gap-3 rounded-lg border px-3 py-2 cursor-grab active:cursor-grabbing transition ${
            drag === i ? 'opacity-40' : ''
          } ${over === i && drag !== null && drag !== i ? 'border-[#00c0fa]' : 'border-neutral-800 bg-neutral-900/60'}`}
        >
          <span className="w-5 text-right text-xs font-semibold tabular-nums text-neutral-500">{i + 1}</span>
          <span className="flex-1 min-w-0 truncate text-sm text-neutral-200">
            {e.label}
            {ROW_HINTS[e.key] && <span className="ml-2 text-[11px] text-neutral-600">{ROW_HINTS[e.key]}</span>}
          </span>
          <span className="flex gap-1">
            <button
              type="button"
              onClick={() => move(i, i - 1)}
              disabled={i === 0}
              aria-label={tt('Yukarı')}
              className="h-7 w-7 rounded-md border border-neutral-700 text-neutral-400 hover:text-neutral-50 hover:border-neutral-500 disabled:opacity-30 disabled:hover:text-neutral-400 transition"
            >
              ↑
            </button>
            <button
              type="button"
              onClick={() => move(i, i + 1)}
              disabled={i === list.length - 1}
              aria-label={tt('Aşağı')}
              className="h-7 w-7 rounded-md border border-neutral-700 text-neutral-400 hover:text-neutral-50 hover:border-neutral-500 disabled:opacity-30 disabled:hover:text-neutral-400 transition"
            >
              ↓
            </button>
          </span>
        </li>
      ))}
    </ol>
  )
}

function moveInArray<T>(arr: T[], index: number, dir: -1 | 1): T[] {
  const next = index + dir
  if (index < 0 || next < 0 || next >= arr.length) return arr
  const copy = [...arr]
  ;[copy[index], copy[next]] = [copy[next], copy[index]]
  return copy
}

// order dizisini, list'teki mevcut id'lerin tamamını içerecek şekilde normalize eder
// (eksik olanlar önceki sırasıyla sona eklenir, artık listede olmayanlar düşer).
function normalizeOrder(order: string[], currentIds: string[]): string[] {
  const kept = order.filter((id) => currentIds.includes(id))
  const missing = currentIds.filter((id) => !kept.includes(id))
  return [...kept, ...missing]
}

// "Ana Sayfa Ayarları" sekmesinin içeriği — üstte üç alt-sekme: Görünüm (hangi arşiv, görünüm
// tarzı, vitrin, kapak-yok gizleme), Sayfalar (HomeSectionEditor, değişmeden), Mod (MoodRowEditor,
// değişmeden). Eskiden Boards.tsx'in aç/kapa panelindeydi, artık Ayarlar'ın kendi sekmesi.
//
// Görünüm sekmesi bu turda iki şekilde değişti: (1) native <select> (arşiv seçimi, ve
// PropertyFilterPicker'ın içindeki) yerine tema'ya uygun `Select` bileşeni, (2) sıra: vitrin
// (artık wireframe'li) → vitrin filtresi hemen altında → kapaksız gizle → (ayraç) → otomatik
// doldur en altta — kullanıcının istediği tam bu sıra.
export default function HomeSettingsPanel() {
  const { boards } = useBoards()
  const { settings, saveSettings } = useHomeSettings()
  const board = boards.find((b) => b.id === settings.boardId)
  const { notify } = useToast()
  const [tab, setTab] = useState<TabId>(() => {
    const a = new URLSearchParams(window.location.search).get('alt')
    return TABS.some((t) => t.id === a) ? (a as TabId) : 'gorunum'
  })

  async function handleBoardIdChange(id: string) {
    // Farklı bir arşive geçiliyor — eski arşivin sütunlarına bağlı sayfalar/vitrin filtresi geçersiz
    // olur. Modlar da (moodRow.moods) eski arşivin "Tür" sütununun propertyId/optionIds'lerini
    // taşıyordu — sıfırlanmayınca yeni arşivde hiçbir satıra eşleşmediği için "modlar ekrana
    // gelemiyor" gibi görünüyordu (satır sayısı 0 olunca satırın kendisi hiç render edilmiyor).
    // `seeded: false` + boş `moods` ile AnaSayfa.tsx'teki seed effect'i yeni arşive göre otomatik
    // yeniden dolduruyor; enabled/title/position (görünüm tercihleri, arşive bağlı değil) korunuyor.
    if ((id || null) === (settings.boardId ?? null)) return
    // v1.28 (A7): bu sıfırlama sessizdi — kullanıcı ana arşivi yanlışlıkla değiştirince bütün düzeni gidiyordu.
    // Artık ne sıfırlandığı söyleniyor ve "Geri al" eski ayarların hepsini (eski arşiv dahil) geri getiriyor.
    const previous = settings
    await saveSettings({
      ...settings,
      boardId: id || null,
      sections: [],
      navOrder: [],
      bodyOrder: [],
      showcaseFilter: { propertyId: null, optionIds: [] },
      randomPickerFilter: { propertyId: null, optionIds: [] },
      moodRow: {
        enabled: settings.moodRow?.enabled ?? false,
        title: settings.moodRow?.title ?? tt('Bunları da İzle'),
        position: settings.moodRow?.position ?? 1,
        moods: [],
        seeded: false,
      },
    })
    notify(tt('Ana arşiv değişti: bölümler, satır sırası, vitrin, Ne İzlesem süzgeci ve ruh halleri yeni arşive göre sıfırlandı.'), 'info', {
      action: { label: tt('Geri al'), onClick: () => saveSettings(previous) },
    })
  }

  // Dikey + Küçük kart kombinasyonunda "Bilgileri her zaman göster" iyi durmuyor (kullanıcı
  // "dikey görünüm tarzının küçük kart boyutu ayarında olmasın güzel durmuyo" dedi) — bu
  // kombinasyonda ayar hem devre dışı bırakılıyor hem de (zaten açıksa) otomatik kapatılıyor,
  // sadece görsel olarak gizlenmiyor; AnaSayfa.tsx'te de aynı kombinasyon için ayrıca korunuyor
  // (bkz. oradaki `effectiveShowInfoAlways`) — eski kayıtlardan gelen bir uyumsuzluk da kapsansın diye.
  const infoAlwaysUnavailable = settings.layout === 'izgara' && (settings.cardSize ?? 'orta') === 'kucuk'

  function changeLayout(l: HomeLayout) {
    const nextUnavailable = l === 'izgara' && (settings.cardSize ?? 'orta') === 'kucuk'
    saveSettings({ ...settings, layout: l, ...(nextUnavailable ? { showInfoAlways: false } : {}) })
  }

  function changeCardSize(s: 'kucuk' | 'orta' | 'buyuk') {
    const nextUnavailable = settings.layout === 'izgara' && s === 'kucuk'
    saveSettings({ ...settings, cardSize: s, ...(nextUnavailable ? { showInfoAlways: false } : {}) })
  }

  return (
    <div>
      <PanelHeader title={tt('Ana Sayfa Ayarları')} description={tt('Ana sayfanın nasıl görüneceği, hangi satırların çıkacağı ve Ne İzlesem.')} />
      <SettingsTabs value={tab} onChange={setTab} tabs={TABS.map((t) => [t.id, t.label] as const)} />

      {tab === 'gorunum' && (
        <div className="space-y-5 max-w-2xl">
          <SettingsSection title={tt('Genel')} description={tt('Hangi arşiv, hangi düzende ve hangi boyutta.')}>
            <div>
              <label className="block text-xs text-neutral-400 mb-1">{tt('Ana sayfada hangi arşiv gösterilsin')}</label>
              <Select
                value={settings.boardId ?? ''}
                onChange={handleBoardIdChange}
                options={[{ value: '', label: tt('Seçilmedi') }, ...boards.map((b) => ({ value: b.id, label: b.name }))]}
              />
            </div>

            <div>
              <label className="block text-xs text-neutral-400 mb-2">{tt('Görünüm tarzı')}</label>
              <div className="grid grid-cols-2 gap-3">
                {(Object.keys(HOME_LAYOUT_LABELS) as HomeLayout[]).map((l) => (
                  <button
                    key={l}
                    onClick={() => changeLayout(l)}
                    className={`rounded-xl border-2 p-3 text-left transition ${
                      settings.layout === l
                        ? 'border-[#00c0fa] bg-neutral-800/50'
                        : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700'
                    }`}
                  >
                    {l === 'yatay' ? <YataySvg /> : <DikeySvg />}
                    <p className={`text-xs font-medium mt-2 ${settings.layout === l ? 'text-neutral-50' : 'text-neutral-400'}`}>
                      {HOME_LAYOUT_LABELS[l]}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-neutral-400 mb-2">{tt('Kart boyutu (Yatay ve Dikey ikisinde de geçerli)')}</label>
              <div className="flex gap-2">
                {(['kucuk', 'orta', 'buyuk'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => changeCardSize(s)}
                    className={`flex-1 text-xs rounded-lg border px-2 py-2 transition ${choiceClass((settings.cardSize ?? 'orta') === s)}`}
                  >
                    {s === 'kucuk' ? tt('Küçük') : s === 'orta' ? tt('Orta') : tt('Büyük')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-neutral-400 mb-2">{tt('Satır başlığı boyutu ("Tümü", bölümler, mod satırı…)')}</label>
              <div className="flex gap-2">
                {(['kucuk', 'orta', 'buyuk'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => saveSettings({ ...settings, rowTitleSize: s })}
                    className={`flex-1 rounded-lg border px-2 py-2 transition ${choiceClass((settings.rowTitleSize ?? 'orta') === s)} ${
                      s === 'kucuk' ? 'text-xs' : s === 'orta' ? 'text-sm font-semibold' : 'text-base font-bold'
                    }`}
                  >
                    {s === 'kucuk' ? tt('Küçük') : s === 'orta' ? tt('Orta') : tt('Büyük')}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-neutral-300">
                {tt('Kart bilgilerini her zaman göster')}
                <span className="block text-xs text-neutral-600 mt-0.5">
                  {infoAlwaysUnavailable
                    ? tt('Dikey + Küçük kart boyutunda güzel durmadığı için bu kombinasyonda kullanılamıyor.')
                    : tt('Durum/kategori/yıl şeridi fareyle üzerine gelmeden de görünür kalır. Açıkken kartlar üzerine gelince artık büyümez.')}
                </span>
              </span>
              <ToggleSwitch
                checked={!infoAlwaysUnavailable && (settings.showInfoAlways ?? false)}
                onChange={(v) => saveSettings({ ...settings, showInfoAlways: v })}
                disabled={infoAlwaysUnavailable}
                label={tt('Bilgileri her zaman göster')}
              />
            </div>
          </SettingsSection>

          <SettingsSection title={tt('Vitrin')} description={tt('Ana sayfanın en üstündeki büyük, öne çıkan içerik.')}>
            <div className="space-y-3">
              <div className="max-w-[220px]">
                <VitrinSvg />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-neutral-300">{tt('Üstte öne çıkan bir vitrin göster')}</span>
                <ToggleSwitch
                  checked={settings.showcase}
                  onChange={(v) => saveSettings({ ...settings, showcase: v })}
                  label={tt('Vitrini göster')}
                />
              </div>

              {settings.showcase && (
                <div>
                  <label className="block text-xs text-neutral-400 mb-2">{tt('Vitrin görünümü')}</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(SHOWCASE_STYLE_LABELS) as ShowcaseStyle[]).map((st) => {
                      const active = (settings.showcaseStyle ?? 'klasik') === st
                      return (
                        <button
                          key={st}
                          onClick={() => saveSettings({ ...settings, showcaseStyle: st })}
                          className={`rounded-xl border-2 p-2 text-left transition ${
                            active ? 'border-[#00c0fa] bg-neutral-800/50' : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700'
                          }`}
                        >
                          <VitrinStyleSvg style={st} />
                          <p className={`text-xs font-medium mt-1.5 ${active ? 'text-neutral-50' : 'text-neutral-400'}`}>
                            {SHOWCASE_STYLE_LABELS[st]}
                          </p>
                          <p className="text-[10px] text-neutral-500 leading-snug mt-0.5">{SHOWCASE_STYLE_HINTS[st]}</p>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {settings.showcase && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-neutral-300">
                    {tt('Vitrin süsleri')}
                    <span className="block text-xs text-neutral-600 mt-0.5">
                      {tt('Kısa özet ve "Aklımda tut" düğmesi, yavaşça yakınlaşan görsel, dolan slayt çizgileri, fragman durunca görsele dönüş.')}
                    </span>
                  </span>
                  <ToggleSwitch
                    checked={settings.showcaseExtras ?? false}
                    onChange={(v) => saveSettings({ ...settings, showcaseExtras: v })}
                    label={tt('Vitrin süsleri')}
                  />
                </div>
              )}

              {settings.showcase && (
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">
                    {tt('Vitrinde ne gösterilsin (her girişte bu havuzdan rastgele bir tanesi seçilir)')}
                  </label>
                  <MultiFilterEditor
                    board={board}
                    conditions={filterConditions(settings.showcaseFilter)}
                    emptyText={tt('Filtre yok — arşivin tamamından rastgele.')}
                    onChange={(c) =>
                      saveSettings({ ...settings, showcaseFilter: withConditions(settings.showcaseFilter ?? { propertyId: null, optionIds: [] }, c) })
                    }
                  />
                </div>
              )}

              {/* Seri vitrini (öneri A4): ara sıra vitrinin yerine Koleksiyon'dan bir seri bandı */}
              {(() => {
                const spot = { ...SERIES_SPOT_DEFAULTS, ...settings.seriesSpot }
                const save = (patch: Partial<typeof spot>) => saveSettings({ ...settings, seriesSpot: { ...spot, ...patch } })
                return (
                  <div className="space-y-2 border-t border-neutral-800 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-neutral-300">
                        {tt('Seri vitrini')}
                        <span className="block text-xs text-neutral-600 mt-0.5">
                          {tt('Ara sıra vitrinin yerine Koleksiyon\'daki serilerinden biri büyük bir bantta gelir: kaçını izlediğin, ortalama puanın ve bütün filmlerin afişleri.')}
                        </span>
                      </span>
                      <ToggleSwitch checked={spot.enabled} onChange={(v) => save({ enabled: v })} label={tt('Seri vitrini')} />
                    </div>
                    {spot.enabled && (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs text-neutral-400">{tt('Ne sıklıkla')}</span>
                          {SERIES_SPOT_EVERY.map((n) => (
                            <button
                              key={n}
                              onClick={() => save({ every: n })}
                              className={`text-xs rounded-lg border px-3 py-1.5 transition ${choiceClass(spot.every === n)}`}
                            >
                              {n === 1 ? tt('Her açılışta') : tt('{0} açılışta bir', n)}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm text-neutral-300">
                            {tt('Sadece bitmemiş seriler')}
                            <span className="block text-xs text-neutral-600 mt-0.5">{tt('Hepsini izlediğin seriler gelmez, sadece izlemediğin filmi kalanlar.')}</span>
                          </span>
                          <ToggleSwitch checked={spot.onlyUnfinished} onChange={(v) => save({ onlyUnfinished: v })} label={tt('Sadece bitmemiş seriler')} />
                        </div>
                      </>
                    )}
                  </div>
                )
              })()}
            </div>
          </SettingsSection>

          <SettingsSection title={tt('Satırlar')} description={tt('Vitrinin altında hangi satırların çıkacağı.')}>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-neutral-300">
                  {tt('"Yeni Bölümler" satırını göster')}
                  <span className="block text-xs text-neutral-600 mt-0.5">
                    {tt('Durumu "İzleniyor" olan dizilerin yeni çıkan ya da bu hafta çıkacak bölümleri.')}
                  </span>
                </span>
                <ToggleSwitch
                  checked={settings.newEpisodesRow ?? true}
                  onChange={(v) => saveSettings({ ...settings, newEpisodesRow: v })}
                  label={tt('Yeni Bölümler satırını göster')}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-neutral-300">
                  {tt('"Geçmiş yıllarda bugün" satırını göster')}
                  <span className="block text-xs text-neutral-600 mt-0.5">
                    {tt('Önceki yıllarda bugün ne izlediğin (ör. "1 yıl önce"). O gün için bir şey yoksa görünmez.')}
                  </span>
                </span>
                <ToggleSwitch
                  checked={settings.onThisDay?.enabled ?? true}
                  onChange={(v) => saveSettings({ ...settings, onThisDay: { position: settings.onThisDay?.position ?? 1, enabled: v } })}
                  label={tt('Geçmiş yıllarda bugün satırını göster')}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-neutral-300">
                  {tt('Ana sayfada "Tümü" satırını göster')}
                  <span className="block text-xs text-neutral-600 mt-0.5">
                    {tt('Vitrinin altındaki, arşivin tamamını listeleyen varsayılan satır — bölümlerin (alt sayfaların) kendi satırlarını etkilemez.')}
                  </span>
                </span>
                <ToggleSwitch
                  checked={settings.showAllSection ?? true}
                  onChange={(v) => saveSettings({ ...settings, showAllSection: v })}
                  label={tt('Tümü satırını göster')}
                />
              </div>

              {(settings.showAllSection ?? true) && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-neutral-400">{tt('Tümü satırındaki kartların sırası')}</span>
                  <div className="flex gap-1.5">
                    {(['karisik', 'sirali'] as const).map((o) => (
                      <button
                        key={o}
                        onClick={() => saveSettings({ ...settings, allSectionOrder: o })}
                        className={`text-xs rounded-lg border px-3 py-1.5 transition ${choiceClass((settings.allSectionOrder ?? 'karisik') === o)}`}
                      >
                        {o === 'karisik' ? tt('Karışık Getir') : tt('Sıralı Getir')}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-neutral-300">{tt('Kapak görseli olmayan kayıtları ana sayfada gösterme')}</span>
              <ToggleSwitch
                checked={settings.hideWithoutCover ?? false}
                onChange={(v) => saveSettings({ ...settings, hideWithoutCover: v })}
                label={tt('Kapaksız kayıtları gizle')}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-neutral-300">{tt('En altta, her girişte rastgele satırlarla otomatik doldur')}</span>
                <ToggleSwitch
                  checked={settings.autoFill?.enabled ?? false}
                  onChange={(v) =>
                    saveSettings({
                      ...settings,
                      autoFill: { ...settings.autoFill, count: settings.autoFill?.count ?? 4, enabled: v },
                    })
                  }
                  label={tt('Otomatik doldur')}
                />
              </div>
              <p className="text-xs text-neutral-600">
                {tt('Arşivdeki seçim sütunlarından (Tür, Ülke, Kategori...) her seferinde rastgele seçilen bir değer, o değeri taşıyan kayıtlarla birlikte kendi satırını oluşturur — başlık olarak o değerin adı kullanılır.')}
              </p>
              {settings.autoFill?.enabled && (
                <div className="flex items-center gap-2 pt-1">
                  <label className="text-xs text-neutral-400 shrink-0">{tt('Kaç satır gelsin')}</label>
                  <ClampedNumberInput
                    value={settings.autoFill?.count ?? 4}
                    min={1}
                    max={20}
                    onCommit={(n) => saveSettings({ ...settings, autoFill: { ...settings.autoFill, enabled: true, count: n } })}
                    className="w-20 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-neutral-100 text-sm outline-none focus:border-neutral-500"
                  />
                  <span className="text-xs text-neutral-600">{tt('(1-20 arası)')}</span>
                </div>
              )}
              {settings.autoFill?.enabled && (
                <AutoFillFilterEditor
                  board={board}
                  value={settings.autoFill}
                  onChange={(v) => saveSettings({ ...settings, autoFill: v })}
                />
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-neutral-300">
                  {tt('"Arşivindeki En İyi 10" satırını göster')}
                  <span className="block text-xs text-neutral-600 mt-0.5">
                    {tt('En yüksek puan verdiğin 10 içerik, yanlarında büyük sıra numaralarıyla. Puanlı içerik 3\'ten azsa görünmez.')}
                  </span>
                </span>
                <ToggleSwitch
                  checked={settings.topRated?.enabled ?? false}
                  onChange={(v) => saveSettings({ ...settings, topRated: { position: settings.topRated?.position ?? 2, enabled: v } })}
                  label={tt('En İyi 10 satırını göster')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-neutral-300">
                  {tt('"Unuttukların" satırını göster')}
                  <span className="block text-xs text-neutral-600 mt-0.5">
                    {tt("İzleniyor'da olup 2 aydır izlemediklerin ve İzlenecek listende 6 aydan uzun bekleyenler.")}
                  </span>
                </span>
                <ToggleSwitch
                  checked={settings.forgotten?.enabled ?? true}
                  onChange={(v) => saveSettings({ ...settings, forgotten: { position: settings.forgotten?.position ?? 2, enabled: v } })}
                  label={tt('Unuttukların satırını göster')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-neutral-300">
                  {tt('"Aklında kalanlar" satırını göster')}
                  <span className="block text-xs text-neutral-600 mt-0.5">
                    {tt('Detay penceresinde "Aklımda tut" dediğin yapımlar.')}
                  </span>
                </span>
                <ToggleSwitch
                  checked={settings.aklimdaRow?.enabled ?? true}
                  onChange={(v) => saveSettings({ ...settings, aklimdaRow: { position: settings.aklimdaRow?.position ?? 1, enabled: v } })}
                  label={tt('Aklında kalanlar satırını göster')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-neutral-300">
                  {tt('"Kaldığın yerden" satırını göster')}
                  <span className="block text-xs text-neutral-600 mt-0.5">
                    {tt('İzlediğin ve yarım bıraktıkların; geniş kartlar ve ne kadar ilerlediğini gösteren çizgiyle.')}
                  </span>
                </span>
                <ToggleSwitch
                  checked={settings.continueRow?.enabled ?? false}
                  onChange={(v) => saveSettings({ ...settings, continueRow: { position: settings.continueRow?.position ?? 1, enabled: v } })}
                  label={tt('Kaldığın yerden satırını göster')}
                />
              </div>
            </div>
          </SettingsSection>

          <SettingsSection
            title={tt('Satırların sırası')}
            description={tt('Vitrinin altındaki satırlar yukarıdan aşağı bu sırayla çıkar. Oklarla ya da tutup sürükleyerek yerini değiştir. Rastgele doldurulan satırlar her zaman en altta.')}
          >
            <RowOrderList settings={settings} onSave={saveSettings} />
          </SettingsSection>
        </div>
      )}

      {tab === 'sayfalar' && (
        <div className="space-y-3">
          <HomeSectionEditor
            board={board}
            sections={settings.sections ?? []}
            navOrder={settings.navOrder ?? []}
            bodyOrder={settings.bodyOrder ?? []}
            onAdd={(section: HomeSection) => {
              const nextSections = [...(settings.sections ?? []), section]
              const nextNavOrder = section.pinnedToNav ? [...(settings.navOrder ?? []), section.id] : (settings.navOrder ?? [])
              const nextBodyOrder = section.showInBody ? [...(settings.bodyOrder ?? []), section.id] : (settings.bodyOrder ?? [])
              saveSettings({ ...settings, sections: nextSections, navOrder: nextNavOrder, bodyOrder: nextBodyOrder })
            }}
            onUpdate={(section: HomeSection) => {
              const nextSections = (settings.sections ?? []).map((s) => (s.id === section.id ? section : s))
              // Düzenlerken "üstte menüde" / "altta gövdede" kutuları açılıp kapanabiliyor —
              // yeni açılan yere sıranın sonuna eklenir, kapatılan yerden çıkarılır.
              const navOrderBase = settings.navOrder ?? []
              const nextNavOrder = section.pinnedToNav
                ? navOrderBase.includes(section.id)
                  ? navOrderBase
                  : [...navOrderBase, section.id]
                : navOrderBase.filter((id) => id !== section.id)
              const bodyOrderBase = settings.bodyOrder ?? []
              const nextBodyOrder = section.showInBody
                ? bodyOrderBase.includes(section.id)
                  ? bodyOrderBase
                  : [...bodyOrderBase, section.id]
                : bodyOrderBase.filter((id) => id !== section.id)
              saveSettings({ ...settings, sections: nextSections, navOrder: nextNavOrder, bodyOrder: nextBodyOrder })
            }}
            onDelete={(id) =>
              saveSettings({
                ...settings,
                sections: (settings.sections ?? []).filter((s) => s.id !== id),
                navOrder: (settings.navOrder ?? []).filter((nid) => nid !== id),
                bodyOrder: (settings.bodyOrder ?? []).filter((nid) => nid !== id),
              })
            }
            onMoveNav={(id, dir) => {
              const pinnedIds = (settings.sections ?? []).filter((s) => s.pinnedToNav).map((s) => s.id)
              const order = normalizeOrder(settings.navOrder ?? [], pinnedIds)
              const idx = order.indexOf(id)
              saveSettings({ ...settings, navOrder: moveInArray(order, idx, dir) })
            }}
            onMoveBody={(id, dir) => {
              const bodyIds = (settings.sections ?? []).filter((s) => s.showInBody !== false).map((s) => s.id)
              const order = normalizeOrder(settings.bodyOrder ?? [], bodyIds)
              const idx = order.indexOf(id)
              const nextBody = moveInArray(order, idx, dir)
              // Satırların tek sırasında da bu sayfa, bir önceki / sonraki sayfayla yer değiştirir
              const keys = homeRowOrder(settings).map((e) => e.key)
              const me = keys.indexOf(`section:${id}`)
              const other = nextBody[idx] === id ? -1 : keys.indexOf(`section:${nextBody[idx]}`)
              if (me !== -1 && other !== -1) [keys[me], keys[other]] = [keys[other], keys[me]]
              saveSettings({ ...settings, bodyOrder: nextBody, homeRowOrder: withOrder(settings, keys) })
            }}
          />
        </div>
      )}

      {tab === 'mod' && (
        <div className="space-y-3">
          <MoodRowEditor
            board={board}
            // `settings.moodRow` eski (title/position eklenmeden önce kaydedilmiş) verilerde
            // var olabilir ama bu iki alanı içermeyebilir — eksik alanları burada tamamlamazsak
            // input'lar `undefined` değerle "controlled'dan uncontrolled'a" React uyarısı verir.
            settings={{ enabled: false, title: tt('Bunları da İzle'), position: 1, moods: [], ...settings.moodRow }}
            onChange={(moodRow: MoodRowSettings) => saveSettings({ ...settings, moodRow })}
          />
        </div>
      )}

      {tab === 'nizlesem' && (
        <div className="space-y-5 max-w-2xl">
          <p className="text-sm text-neutral-400">
            {tt('Üstteki arama kutusunun yanındaki kart düğmesi — kararsız kaldığında tıklarsın, aşağıdaki havuzdan rastgele bir şey seçip detayını açar.')}
          </p>
          <SettingsSection title={tt('Nereden seçilsin')} description={tt('Kendi arşivinden mi, yoksa TMDB\'de olup arşivinde olmayanlardan mı.')}>
          <PickerPoolEditor board={board} settings={settings} onSave={saveSettings} />
          </SettingsSection>

          <PickerExtras />

          <SettingsSection title={tt('Posterler')} description={tt('Seçim yapılırken ekranda dağılan posterler.')}>
          <div>
            <label className="block text-xs text-neutral-400 mb-1">
              {tt('Hangi görsel kullanılsın (seçilmezse önce dikey görsel, o yoksa yatay olan gelir)')}
            </label>
            <Select
              value={settings.randomPickerImageShape ?? ''}
              onChange={(v) => saveSettings({ ...settings, randomPickerImageShape: v === 'dikey' || v === 'yatay' ? v : null })}
              options={[
                { value: '', label: tt('Otomatik') },
                { value: 'dikey', label: tt('Dikey') },
                { value: 'yatay', label: tt('Yatay') },
              ]}
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs text-neutral-400 shrink-0">{tt('Ekranda kaç poster dağılsın')}</label>
            <ClampedNumberInput
              value={settings.randomPickerCount ?? 30}
              min={6}
              max={60}
              onCommit={(n) => saveSettings({ ...settings, randomPickerCount: n })}
              className="w-20 rounded-lg bg-neutral-800 border border-neutral-700 px-2 py-1.5 text-neutral-100 text-sm outline-none focus:border-neutral-500"
            />
            <span className="text-xs text-neutral-600">{tt('(6-60 arası)')}</span>
          </div>
          </SettingsSection>
        </div>
      )}
    </div>
  )
}
