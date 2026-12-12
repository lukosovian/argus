import { useEffect, useMemo, useRef, useState } from 'react'
import MobileHero from '../components/mobile/MobileHero'
import MobileHomeTop from '../components/mobile/MobileHomeTop'
import { useMobileKindRows } from '../lib/mobile/kindFilter'
import { MOBILE } from '../lib/mobile/ui'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useBoard } from '../hooks/useBoard'
import { useBoards } from '../hooks/useBoards'
import { useRows } from '../hooks/useRows'
import { useHomeSettings } from '../hooks/useHomeSettings'
import { useProfiles } from '../hooks/useProfiles'
import { titleText, ratingAverage, resolveBuiltinMoods, AUTO_FILL_MAX_OPTIONS, type AutoFillSettings, type Board, type Row } from '../types'
import { splitFlagEmoji } from '../lib/flagEmoji'
import { conditionsKey, filterConditions, hasActiveFilter } from '../lib/filters'
import { parseYouTubeUrl } from '../lib/youtube'
import { showcaseMeta, hoverCardMeta, rowsForFilter, rowTitleClass, shuffle } from '../lib/rowMeta'
import { resolveRole, resolveStatusOption } from '../lib/roles'
import { useEpisodes } from '../hooks/useEpisodes'
import { isScrolling } from '../lib/scrollGuard'
import ShowcaseBanner from '../components/ShowcaseBanner'
import RowDetailModal from '../components/RowDetailModal'
import HoverPreviewVideo from '../components/HoverPreviewVideo'
import MoodRow from '../components/MoodRow'
import NewEpisodesRow from '../components/NewEpisodesRow'
import OnThisDayRow from '../components/OnThisDayRow'
import ForgottenRow from '../components/ForgottenRow'
import AklimdaRow from '../components/AklimdaRow'
import ContinueRow from '../components/ContinueRow'
import SeriesSpotlight, { useSeriesSpot } from '../components/home/SeriesSpotlight'
import { useAmbientTint } from '../hooks/useAmbientTint'
import { useThemeMode } from '../hooks/useThemeMode'
import MixedGroupRow, { type MixedGroup } from '../components/home/MixedGroupRow'
import { countryFlagCode } from '../lib/countryFlag'
import YariYilCard from '../components/flashback/YariYil'
import { useAklimda } from '../hooks/useAklimda'
import { useToast } from '../hooks/useToast'
import { stripFlags } from '../components/OptionDetailModal'
import AgeRatingChip from '../components/AgeRatingChip'
import { sortByOrder } from '../components/HomeSectionEditor'
import { homeRowOrder } from '../lib/homeRows'
import { PRIMARY_BUTTON, primaryButtonStyle, gradientBorderStyle, BRAND_GRADIENT } from '../lib/theme'
import { tt, ttx } from '../lib/i18n'
import EmptyState from '../components/EmptyState'
import PageSkeleton from '../components/Skeleton'
import Icon, { IconText } from '../components/Icon'
import ScrollRow from '../components/ScrollRow'

// Dikey (landscape=false) kartlarda hover'da büyüme oranı — MoodCard'daki AYNI değerler
// (144 -> 320, bkz. MoodRow.tsx), `fill` modunda (Izgara'daki "Tümü") gerçek hücre genişliği
// sabit olmadığından bu ORAN, ölçülen dinlenme genişliğine uygulanıyor.
// Ana Sayfa Ayarları › Görünüm (v1.28, A1: "Ayarlara Git" eskiden Veritabanı sekmesini açıyordu)
const HOME_SETTINGS_URL = '/arsivlerim?sekme=ana-sayfa&alt=gorunum'

const REST_CARD_WIDTH = 144
const HOVER_CARD_WIDTH = 320

// Ayarlar'daki "Kart boyutu" seçiminin (Küçük/Orta/Büyük) her iki görünüm tarzı (Yatay/Dikey)
// için piksel karşılığı — "Orta" eski sabit değerlerle (144/256) birebir aynı, geri kalanı
// aynı orandan (yatay ~1.33x, dikey ~1.35x) türetildi. Sadece HomeRow'un (Tümü/bölümler/
// otomatik doldur) kullandığı kartları etkiler — arama sonuçları grid'i (activeFilter) ayrı,
// bu ayardan bilerek etkilenmiyor.
const CARD_WIDTHS: Record<'kucuk' | 'orta' | 'buyuk', { yatay: number; dikey: number }> = {
  kucuk: { yatay: 192, dikey: 112 },
  orta: { yatay: 256, dikey: 144 },
  buyuk: { yatay: 340, dikey: 192 },
}

export function HomeCard({
  board,
  row,
  landscape,
  onOpenDetail,
  fill,
  width,
  showInfoAlways,
  highlighted,
}: {
  board: Board
  row: Row
  landscape: boolean
  onOpenDetail: (row: Row) => void
  // Yatay kaydırmalı satırlarda (HomeRow) kart sabit bir piksel genişliğinde olmalı — flex
  // satırın kendisi kaydırılıyor. Bir CSS grid'e (ör. arama sonuçları) yerleştirildiğindeyse
  // sabit genişlik, grid hücresinin gerçek payını doldurmuyor ve satırın sonunda/kartlar
  // arasında boş alan bırakıyordu — `fill` true olduğunda kart, sabit genişlik yerine kendi
  // grid hücresinin tamamını (`w-full`) kaplar, en-boy oranı hücrenin genişliğine göre
  // otomatik ayarlanır.
  fill?: boolean
  // Dinlenme hâlindeki piksel genişliği (fill=true iken kullanılmaz) — Ayarlar'daki "Kart
  // boyutu" seçimine göre HomeRow bunu hesaplayıp geçiriyor, bkz. CARD_WIDTHS. Verilmezse eski
  // sabit değerlere (144/256) düşer.
  width?: number
  // "Bilgileri her zaman göster" açıksa meta şeridi (Durum/Kategori/yıl) fareyle üzerine
  // gelmeden de görünür — varsayılan kapalı (kullanıcı "default olarak kapalı getir" dedi).
  showInfoAlways?: boolean
  // v1.28 (N2): genel aramada ok tuşlarıyla seçili sonuç — çerçeveyle vurgulanır ve görünür alana kayar
  highlighted?: boolean
}) {
  const [hovering, setHovering] = useState(false)
  // v1.28 (H8): kart klavyeyle (Tab) odaklanınca bilgi şeridi de görünsün — eskiden sadece fareyle geliyordu.
  // Fareyle tıklamada (:focus-visible değil) açılmaz; kart büyümez, sadece şerit belirir.
  const [keyFocus, setKeyFocus] = useState(false)
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  // Hangi kenardan büyüyeceği artık dizideki KONUMUNA değil, o anki EKRAN konumuna göre
  // ölçülüyor — dizinin gerçek başı/sonu olmasa bile (ör. bir satırı sağa kaydırıp satırın o an
  // görünen ilk/son kartına gelince) kart, kaydırma kutusunun/gridin görünür kenarına yakınsa
  // yine sayfa dışına taşıyordu; eski kod sadece index===0/count-1 olan gerçek uç kartları
  // koruyordu.
  const [origin, setOrigin] = useState<'left' | 'right' | 'center'>('center')
  // Dikey kartlarda (bkz. aşağıdaki not) hover'da ne kadar genişleyeceği ÖLÇÜLEN dinlenme
  // genişliğine göre hesaplanıyor — `fill` modunda sabit bir piksel değeri yok.
  const [restWidth, setRestWidth] = useState(REST_CARD_WIDTH)

  useEffect(() => {
    return () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current)
    }
  }, [])

  useEffect(() => {
    if (highlighted) buttonRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [highlighted])

  // İmleç bir kartın üzerinden geçerken (kaydırırken ya da sıradaki kartlara giderken) her
  // seferinde anında büyümesin diye, sadece 1 saniye kıpırdamadan durulursa büyüsün.
  //
  // "Bilgileri her zaman göster" açıkken büyüme/video önizlemesine hiç gerek yok — bilgiler
  // zaten görünür durumda, kullanıcı "kartlar üzerine gelince büyümesin gerek yok büyümemiş
  // haliyle de üzerine tıklayıp detay penceresini görebilelim" dedi. `hovering` hiç true
  // olmadığı için aşağıdaki TÜM hover'a bağlı render dalları (scale, genişlik değişimi, video
  // önizleme) otomatik olarak kapalı kalıyor — tıklama (`onClick`) hover'dan bağımsız olduğu
  // için detay penceresi yine normal açılıyor.
  function handleMouseEnter() {
    if (showInfoAlways) return
    if (isScrolling()) return
    hoverTimer.current = setTimeout(() => {
      const btn = buttonRef.current
      // İki üst ata: kartın kendi sabit boyutlu sarmalayıcısı, ondan sonra gerçek satır/grid
      // konteyneri — hem HomeRow'un yatay kaydırma kutusunda hem de sabit gridlerde aynı yapı.
      const container = btn?.parentElement?.parentElement
      if (btn && container) {
        const cardRect = btn.getBoundingClientRect()
        const containerRect = container.getBoundingClientRect()
        if (!landscape) {
          // Dikey kart: MoodCard'daki gibi GENİŞLİK değişerek yatay bir önizlemeye dönüşüyor
          // (bkz. render'daki aspectRatio geçişi) — taşma payı ölçülen genişliğin büyüme
          // oranına göre.
          setRestWidth(cardRect.width)
          const hoverWidth = cardRect.width * (HOVER_CARD_WIDTH / REST_CARD_WIDTH)
          const overflowMargin = hoverWidth - cardRect.width
          if (cardRect.left - containerRect.left < overflowMargin) setOrigin('left')
          else if (containerRect.right - cardRect.right < overflowMargin) setOrigin('right')
          else setOrigin('center')
        } else {
          // Yatay kart: eskisi gibi ortadan (transform-origin) scale-[1.55] ile büyüyor.
          const overflowMargin = cardRect.width * 0.3
          if (cardRect.left - containerRect.left < overflowMargin) setOrigin('left')
          else if (containerRect.right - cardRect.right < overflowMargin) setOrigin('right')
          else setOrigin('center')
        }
      }
      setHovering(true)
    }, 500)
  }

  function handleMouseLeave() {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current)
      hoverTimer.current = null
    }
    setHovering(false)
  }

  const coverProp = board.properties.find((p) => p.id === board.coverPropertyId && p.type === 'image')
  const titleImageProp = board.properties.find((p) => p.id === board.titleImagePropertyId && p.type === 'image')
  const titleProp = board.properties.find((p) => p.id === board.titlePropertyId)
  const urlProp = resolveRole(board, 'video')

  const title = titleProp ? titleText(titleProp, row.values[titleProp.id]) : ''
  const titleImage = titleImageProp ? ((row.values[titleImageProp.id] as string) ?? '') : ''
  const cover = coverProp ? (row.values[coverProp.id] as string) : ''
  // Telefonda kartlar dikey afiş: afiş sütunu doluysa o (afişte adı zaten yazıyor, logo eklenmez)
  const posterRole = MOBILE ? resolveRole(board, 'poster') : undefined
  const mobilePoster = posterRole ? ((row.values[posterRole.id] as string) ?? '') : ''
  const link = urlProp ? ((row.values[urlProp.id] as string) ?? '') : ''
  const yt = link ? parseYouTubeUrl(link) : null
  // Kart küçük olduğu için üstte sadece kısa, sabit bir özet gösteriliyor: Durum, Kategori, yıl.
  const meta = hoverCardMeta(board, row)
  // Tailwind derleyicisi sınıf adını kaynak kodda TAM bir metin olarak görmeli — bir template
  // literal içinde `origin-${origin}` gibi parçalı birleştirme ile üretilirse hangi sınıfların
  // gerekebileceğini anlayamaz ve hiçbirini derlemez.
  const originClass = origin === 'left' ? 'origin-left' : origin === 'right' ? 'origin-right' : 'origin-center'
  // Dikey kartlar (landscape=false) hover'da MoodCard'daki gibi genişlik değiştirip yatay
  // (16:9) bir önizlemeye dönüşür — "modlardaki gibi düzgünce açılsın" isteğinin karşılığı;
  // yatay kartlar (landscape=true) eskisi gibi aynı oranda kalıp scale ile büyür.
  const widthMorph = !landscape
  const hoverWidth = restWidth * (HOVER_CARD_WIDTH / REST_CARD_WIDTH)
  const morphAnchorStyle: React.CSSProperties = origin === 'right' ? { right: 0, left: 'auto' } : { left: 0 }

  const restPxWidth = width ?? (landscape ? 256 : 144)

  // Kartın satırdaki normal boyutunu (ve komşu kartların yerini) hiç değiştirmeden, üzerine
  // gelince görselin ALTINA gerçek bir meta bölümü ekleyip kartı bir bütün olarak büyütüyoruz —
  // detay penceresindeki gibi görsel üstte, bilgiler onun altında, üst üste binmeden.
  return (
    <div
      className={`relative ${fill ? 'w-full' : 'shrink-0'} ${landscape ? 'aspect-video' : 'aspect-[2/3]'} ${
        highlighted ? 'rounded-lg ring-2 ring-[#00c0fa] ring-offset-2 ring-offset-neutral-950' : ''
      }`}
      style={fill ? undefined : { width: restPxWidth }}
    >
      <button
        ref={buttonRef}
        onClick={() => onOpenDetail(row)}
        // Telefonda basılı tutunca hızlı menü (bkz. mobile/MobileGestures)
        data-argus-row={MOBILE ? row.id : undefined}
        data-argus-board={MOBILE ? board.id : undefined}
        onMouseEnter={MOBILE ? undefined : handleMouseEnter}
        onMouseLeave={MOBILE ? undefined : handleMouseLeave}
        onFocus={MOBILE ? undefined : (e) => setKeyFocus(e.currentTarget.matches(':focus-visible'))}
        onBlur={MOBILE ? undefined : () => setKeyFocus(false)}
        style={{
          ...(hovering ? gradientBorderStyle('#262626') : {}),
          ...(widthMorph && hovering ? { width: hoverWidth, ...morphAnchorStyle } : {}),
        }}
        className={`absolute top-0 text-left rounded-lg bg-neutral-800 border-[1.5px] border-transparent transition-all duration-200 ${
          widthMorph && hovering ? '' : 'left-0 w-full'
        } ${!widthMorph ? originClass : ''} ${hovering ? 'z-20 shadow-2xl' : keyFocus ? 'z-20' : ''} ${!widthMorph && hovering ? 'scale-[1.55]' : ''}`}
      >
        <div
          className="relative w-full rounded-lg overflow-hidden bg-neutral-800 transition-all duration-200"
          style={{ aspectRatio: landscape ? '16 / 9' : hovering ? '16 / 9' : '2 / 3' }}
        >
          {hovering && yt ? <HoverPreviewVideo videoId={yt.id} startSeconds={yt.start} trailerSource={{ rowId: row.id }} /> : null}
          {mobilePoster ? (
            <img src={mobilePoster} alt={title} loading="lazy" decoding="async" className="w-full h-full object-cover" />
          ) : (
            (!hovering || !yt) && cover && <img src={cover} alt={title} loading="lazy" decoding="async" className="w-full h-full object-cover" />
          )}

          {/* Başlık artık dinlenme halinde de görünür (KAPAK ADI logosu varsa küçük halde, yoksa
              düz yazı) — bannerlar yazısız hale getirildikten sonra kart üzerine gelmeden
              hangi içerik olduğu hiç belli olmuyordu. */}
          {!mobilePoster && (titleImage || title) && (
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 pointer-events-none">
              {titleImage ? (
                <img src={titleImage} alt={title} loading="lazy" decoding="async" className="h-7 w-auto max-w-[85%] object-contain" />
              ) : (
                <p className="text-white text-sm font-semibold truncate" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.8)' }}>
                  {title}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Meta bölümü normalde sadece üzerine gelince, görselin ALTINDA (üstüne binmeden)
            beliriyor — "Bilgileri her zaman göster" açıksa hover beklemeden hep görünür. Metin
            `min-h-[2.4em]` ile hep 2 satırlık yer kaplıyor (tek satıra sığan bir metin dolgusuz
            kısa kalıp kartı komşusundan daha kısa göstermesin diye) — kullanıcı "biri 2 satır
            biri tek satır geliyo... biri biraz uzun biri biraz kısa duruyo" dedi, özellikle
            "her zaman göster" açıkken (kartlar sabit durduğu için fark sürekli görünür oluyor)
            önemli, ama hover'daki (geçici) haliyle de aynı tutarlılık için genel geçerli. */}
        {(hovering || showInfoAlways || keyFocus) && (
          <div className="bg-neutral-900 rounded-b-lg px-2.5 py-2 flex items-center justify-between gap-1">
            {meta.length > 0 ? (
              <p className="text-[14px] font-bold text-neutral-400 line-clamp-2 leading-tight min-h-[2.4em]"><IconText text={meta.join(' • ')} /></p>
            ) : (
              <span />
            )}
            <span className="shrink-0 flex items-center gap-1.5">
              {hovering && <CardAklimdaToggle boardId={board.id} rowId={row.id} title={title} />}
              <span
                style={{ background: BRAND_GRADIENT }}
                className="h-7 w-7 flex items-center justify-center rounded-full text-white"
                title={tt('Daha fazla bilgi')}
              >
                <Icon name="chevronDown" className="h-4 w-4" />
              </span>
            </span>
          </div>
        )}
      </button>
    </div>
  )
}

// Vitrin yazıları her zaman koyu görselin/videonun üstünde duruyor — açık temada ters çevrilen
// neutral-* renkleri (bkz. index.css) burada siyaha dönüp okunmaz oluyordu, bu yüzden temadan
// bağımsız sabit beyaz + hafif gölge kullanılıyor.
const OVERLAY_TEXT_SHADOW = { textShadow: '0 1px 6px rgba(0,0,0,0.7)' }

function FeaturedOverlay({
  title,
  titleImage,
  meta,
  ageRating,
  synopsis,
  onMoreInfo,
  cinematic = false,
  extras = false,
  rowId,
  boardId,
  tint,
}: {
  title: string
  titleImage: string
  meta: string[]
  ageRating: string
  synopsis: string
  onMoreInfo: () => void
  cinematic?: boolean
  // Vitrin süsleri (Ana Sayfa Ayarları): kısa özet (3 satır, kaybolmaz) + "Aklımda tut" düğmesi
  extras?: boolean
  rowId?: string
  boardId?: string
  // Klasik vitrinde soldaki koyu perde yapımın renginde (bkz. heroTint)
  tint?: string | null
}) {
  // Sinopsis 10 saniye ekranda kaldıktan sonra aşağı kayarak kayboluyor — vitrin uzun
  // süre açık kalırsa afiş sadeleşsin diye. Öne çıkan kayıt değiştiğinde (yeni sinopsis
  // metni geldiğinde) sayaç sıfırlanıp tekrar baştan başlıyor.
  const [synopsisHidden, setSynopsisHidden] = useState(false)
  useEffect(() => {
    setSynopsisHidden(false)
    if (extras) return
    const timer = setTimeout(() => setSynopsisHidden(true), 10000)
    return () => clearTimeout(timer)
  }, [synopsis, extras])

  return (
    <div
      className={`absolute inset-0 flex items-end bg-gradient-to-r pointer-events-none ${
        cinematic ? 'z-[5]' : `${tint ? '' : 'from-black/60 via-black/5 to-transparent'} rounded-xl`
      }`}
      style={!cinematic && tint ? { background: `linear-gradient(to right, ${tint}c7 0%, ${tint}40 40%, transparent 70%)` } : undefined}
    >
      <div
        className={`${cinematic ? (extras ? 'pl-6 sm:pl-10 md:pl-16 pb-36 md:pb-44' : 'pl-6 sm:pl-10 md:pl-16 pb-24 md:pb-32') : 'pl-6 md:pl-10 pb-10 md:pb-12'} max-w-2xl pointer-events-auto`}
      >
        {titleImage ? (
          <img
            src={titleImage}
            alt={title}
            className={`${cinematic ? 'h-20 sm:h-32 md:h-44' : 'h-36 md:h-44'} w-auto max-w-full object-contain`}
          />
        ) : (
          <p
            className={`text-white ${cinematic ? 'text-4xl sm:text-6xl md:text-7xl' : 'text-6xl md:text-7xl'} font-bold uppercase tracking-wide`}
          >
            {title}
          </p>
        )}
        {(meta.length > 0 || ageRating) && (
          <div className="flex items-center gap-2.5 mt-3">
            {meta.length > 0 && (
              <p
                className={`text-white/90 ${cinematic ? 'text-sm sm:text-lg' : 'text-lg'} font-bold whitespace-nowrap`}
                style={OVERLAY_TEXT_SHADOW}
              >
                <IconText text={meta.join('  •  ')} />
              </p>
            )}
            {ageRating && <AgeRatingChip raw={ageRating} className="h-6 min-w-6" />}
          </div>
        )}
        {synopsis && (
          <div
            className={`${cinematic ? 'hidden sm:block ' : ''}overflow-hidden transition-all duration-700 ease-in ${
              synopsisHidden ? 'max-h-0 opacity-0 -translate-y-4 mt-0 pointer-events-none' : 'max-h-64 opacity-100 translate-y-0 mt-2'
            }`}
          >
            <p className={`text-white/90 max-w-xl ${extras ? 'text-base leading-relaxed line-clamp-3' : 'text-lg'}`} style={OVERLAY_TEXT_SHADOW}>
              {synopsis}
            </p>
          </div>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button onClick={onMoreInfo} style={primaryButtonStyle} className={`text-base px-5 py-2.5 rounded-lg ${PRIMARY_BUTTON}`}>
            {tt('Daha Fazla Bilgi')}
          </button>
          {extras && rowId && boardId && <HeroAklimdaButton boardId={boardId} rowId={rowId} title={title} />}
        </div>
      </div>
    </div>
  )
}

// Büyüyen kartın altındaki küçük "Aklımda tut" düğmesi (v1.23.3, öneri G2) — kartın kendisi bir düğme olduğu
// için içine ikinci bir <button> konamıyor; tıklama kartı (detayı) açmasın diye yayılması durduruluyor.
function CardAklimdaToggle({ boardId, rowId, title }: { boardId: string; rowId: string; title: string }) {
  const akl = useAklimda()
  const { notify } = useToast()
  const inList = Boolean(akl.items[rowId])
  async function toggle(e: React.SyntheticEvent) {
    e.stopPropagation()
    e.preventDefault()
    try {
      if (inList) {
        await akl.remove(rowId)
        notify(tt('"{0}" aklından çıkarıldı.', title))
      } else {
        await akl.addRow(boardId, rowId)
        notify(tt('"{0}" aklına not edildi.', title), 'success')
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : tt('Kaydedilemedi.'), 'danger')
    }
  }
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={toggle}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && toggle(e)}
      title={inList ? tt('Aklımdan çıkar') : tt('Aklımda tut')}
      className={`h-7 w-7 flex items-center justify-center rounded-full border-[1.5px] transition ${
        inList ? 'border-violet-400 bg-violet-500/25 text-violet-200' : 'border-neutral-500 text-neutral-200 hover:border-neutral-50 hover:text-neutral-50'
      }`}
    >
      <Icon name="bookmark" className="h-3.5 w-3.5" />
    </span>
  )
}

// Vitrindeki "Aklımda tut" düğmesi — buzlu cam görünümünde, vitrinin üstünde okunaklı (bkz. AklimdaButton)
function HeroAklimdaButton({ boardId, rowId, title }: { boardId: string; rowId: string; title: string }) {
  const akl = useAklimda()
  const { notify } = useToast()
  const [busy, setBusy] = useState(false)
  const inList = Boolean(akl.items[rowId])
  async function toggle() {
    setBusy(true)
    try {
      if (inList) {
        await akl.remove(rowId)
        notify(tt('"{0}" aklından çıkarıldı.', title))
      } else {
        await akl.addRow(boardId, rowId)
        notify(tt('"{0}" aklına not edildi.', title), 'success')
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Kaydedilemedi.'), 'danger')
    } finally {
      setBusy(false)
    }
  }
  return (
    <button
      onClick={toggle}
      disabled={busy}
      className="inline-flex items-center gap-2 text-base font-medium px-4 py-2.5 rounded-lg text-white bg-white/15 hover:bg-white/25 border border-white/15 backdrop-blur-md transition disabled:opacity-60"
    >
      <Icon name="bookmark" className={`h-4 w-4 ${inList ? 'text-violet-300' : ''}`} />
      {inList ? tt('Aklımda') : tt('Aklımda tut')}
    </button>
  )
}

// "En altta rastgele satırlarla doldur" özelliği için aday havuzu: arşivin seçim/çoklu-seçim
// sütunlarından (Tür, Ülke, Kategori... hangileri olduğu hardcode değil, board'un o anki şemasına
// göre bulunuyor), en az bir kaydı olan HER değer bir aday satır. Oyuncular gibi binlerce
// seçenekli bir sütun taramaya girip yavaşlatmasın diye (bkz. performans notları) makul sayıda
// seçeneği olan sütunlarla sınırlı — Map ile tek geçişte kayıt-seçenek eşleşmesi çıkarılıyor,
// her seçenek için ayrı ayrı .filter() TARANMIYOR (aynı O(n) yerine O(n²) tuzağından kaçınma).

interface AutoFillCandidate {
  propertyId: string
  optionId: string
  label: string
  rows: Row[]
}

function buildAutoFillPool(board: Board, rows: Row[], filter?: AutoFillSettings): AutoFillCandidate[] {
  const excludeProps = new Set(filter?.excludeProps ?? [])
  const include = new Set(filter?.include ?? [])
  const exclude = new Set(filter?.exclude ?? [])
  const eligibleProps = board.properties.filter(
    (p) =>
      (p.type === 'select' || p.type === 'multiselect') &&
      !excludeProps.has(p.id) &&
      (p.options?.length ?? 0) > 0 &&
      (p.options?.length ?? 0) <= AUTO_FILL_MAX_OPTIONS,
  )
  if (eligibleProps.length === 0) return []

  const rowsByOption = new Map<string, Row[]>()
  for (const row of rows) {
    for (const prop of eligibleProps) {
      const v = row.values[prop.id]
      const ids = Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : []
      for (const id of ids) {
        const list = rowsByOption.get(id)
        if (list) list.push(row)
        else rowsByOption.set(id, [row])
      }
    }
  }

  const candidates: AutoFillCandidate[] = []
  for (const prop of eligibleProps) {
    for (const opt of prop.options ?? []) {
      if (exclude.has(opt.id) || (include.size > 0 && !include.has(opt.id))) continue
      const matched = rowsByOption.get(opt.id)
      if (matched && matched.length > 0) {
        // Başlıkta bayrak emojisi kalmasın (Windows'ta "HR" gibi harf olarak görünüyordu).
        candidates.push({ propertyId: prop.id, optionId: opt.id, label: splitFlagEmoji(opt.label).rest, rows: matched })
      }
    }
  }
  return candidates
}

// Rastgele satırların son hali: 3'ten az yapımı olan değerler (Hollanda, Kenya, Pembe Dizi…) tek tek satır olup
// ekranı boş bırakmasın diye aynı sütundakilerle tek bir satırda toplanır (öneri A1) — bu birleşik satır da bir
// satır sayılır ve sütunun ilk küçük değerinin çıktığı yerde durur. Telefonda eskisi gibi ayrı satırlar.
const MIXED_MIN_ROWS = 3
const MIXED_MAX_GROUPS = 24
type AutoFillEntry =
  | { kind: 'row'; c: AutoFillCandidate }
  | { kind: 'mixed'; propertyId: string; title: string; subtitle: string; groups: MixedGroup[] }

function pickAutoFill(board: Board, shuffled: AutoFillCandidate[], count: number): AutoFillEntry[] {
  if (MOBILE) return shuffled.slice(0, count).map((c) => ({ kind: 'row', c }))
  const smallByProp = new Map<string, AutoFillCandidate[]>()
  for (const c of shuffled) if (c.rows.length < MIXED_MIN_ROWS) smallByProp.set(c.propertyId, [...(smallByProp.get(c.propertyId) ?? []), c])
  const ulke = resolveRole(board, 'ulke')
  const out: AutoFillEntry[] = []
  const mixedDone = new Set<string>()
  for (const c of shuffled) {
    if (out.length >= count) break
    if (c.rows.length >= MIXED_MIN_ROWS) {
      out.push({ kind: 'row', c })
      continue
    }
    if (mixedDone.has(c.propertyId)) continue
    mixedDone.add(c.propertyId)
    const small = (smallByProp.get(c.propertyId) ?? []).slice(0, MIXED_MAX_GROUPS)
    // Tek bir küçük değer varsa birleştirecek bir şey yok — eskisi gibi kendi satırı
    if (small.length < 2) {
      out.push({ kind: 'row', c })
      continue
    }
    const prop = board.properties.find((p) => p.id === c.propertyId)
    const isCountry = Boolean(ulke && ulke.id === c.propertyId)
    out.push({
      kind: 'mixed',
      propertyId: c.propertyId,
      title: isCountry ? tt('Dünyanın dört bir yanından') : tt('Karışık {0}', prop?.name ?? ''),
      subtitle: isCountry ? tt('az yapımlı ülkeler tek satırda') : tt('az yapımlı değerler tek satırda'),
      groups: small.map((g) => {
        const raw = prop?.options?.find((o) => o.id === g.optionId)?.label ?? g.label
        return { optionId: g.optionId, label: g.label, flag: isCountry ? countryFlagCode(raw) : null, rows: g.rows }
      }),
    })
  }
  return out
}

function HomeRow({
  title,
  board,
  rows,
  landscape,
  onOpenDetail,
  cardWidth,
  showInfoAlways,
  titleClass = rowTitleClass(),
}: {
  title: string
  board: Board
  rows: Row[]
  landscape: boolean
  onOpenDetail: (row: Row) => void
  // Satır başlığı boyutu (Ana Sayfa Ayarları › Görünüm › "Satır başlığı boyutu", bkz. rowTitleClass).
  titleClass?: string
  // Ayarlar'daki "Kart boyutu" seçiminin bu yön (yatay/dikey) için piksel karşılığı — bkz.
  // CARD_WIDTHS. Verilmezse HomeCard kendi eski sabit değerlerine (144/256) düşer.
  cardWidth?: number
  showInfoAlways?: boolean
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  // Kaydıracak bir şey yokken (satır zaten tamamen görünüyorsa, ya da baştaysak/sondaysak)
  // okları göstermeye gerek yok — sadece gerçekten kaydırılabilecek yönde görünsünler.
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    function update() {
      setCanScrollLeft(el!.scrollLeft > 4)
      setCanScrollRight(el!.scrollLeft + el!.clientWidth < el!.scrollWidth - 4)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [rows])

  if (rows.length === 0) return null

  function scroll(dir: 1 | -1) {
    const width = cardWidth ?? (landscape ? 256 : 144)
    scrollRef.current?.scrollBy({ left: dir * 7 * (width + 12), behavior: 'smooth' })
  }

  return (
    <div className="group/row">
      <h2 className={`${titleClass} mb-2`}>{title}</h2>
      {/* `flow-root`: bu sarmalayıcının hiç kendi padding/border'ı yoksa, içindeki satırın
          -mt/-mb (taşma payı telafisi) marjları düz bir `relative` div'in içinden dışarı
          "sızıp" bu kutunun kendi yüksekliğini kart yerine dolgulu (pt+pb dahil) kutunun
          tam boyuna eşitliyordu — ok bu yüzden kartlara değil, o şişmiş kutuya göre
          ortalanıyordu. `flow-root` yeni bir "block formatting context" açıp bu marj
          sızmasını (margin collapsing) engelliyor, taşma payını (overflow: visible kalarak)
          kırpmadan; artık bu kutunun yüksekliği gerçek kart yüksekliğiyle birebir eşit. */}
      <div className="relative" style={{ display: 'flow-root' }}>
        {canScrollLeft && (
          <button
            onClick={() => scroll(-1)}
            title={tt('Sola kaydır')}
            className="absolute left-1 top-1/2 -translate-y-1/2 z-10 text-white opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 hover:scale-110 transition"
            style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.9))' }}
          >
            <Icon name="chevronLeft" className="h-8 w-8" />
          </button>
        )}
        {/* Kart üzerine gelince 1.55 kat büyüyor (bkz. HomeCard); en baştaki/sondaki kartlar
            origin-left/origin-right ile kendi kenarından büyüyüp satırın dışına taşmasa da,
            büyüyen kartın gölgesi (shadow-2xl) kutunun kendi kenarının biraz dışına taşıyor —
            bu yüzden satırın kendi kırpma kutusuna küçük bir tampon pay veriliyor (px-4,
            -mx-4 ile kartların gerçek başlangıç konumu değişmeden telafi ediliyor). */}
        <div
          ref={scrollRef}
          className="no-scrollbar flex items-start gap-3 overflow-x-auto px-4 -mx-4 pt-16 pb-32 -mt-16 -mb-32 scroll-smooth"
        >
          {rows.map((row) => (
            <HomeCard
              key={row.id}
              board={board}
              row={row}
              landscape={landscape}
              onOpenDetail={onOpenDetail}
              width={cardWidth}
              showInfoAlways={showInfoAlways}
            />
          ))}
        </div>
        {canScrollRight && (
          <button
            onClick={() => scroll(1)}
            title={tt('Sağa kaydır')}
            className="absolute right-1 top-1/2 -translate-y-1/2 z-10 text-white opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 hover:scale-110 transition"
            style={{ filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.9))' }}
          >
            <Icon name="chevronRight" className="h-8 w-8" />
          </button>
        )}
      </div>
    </div>
  )
}

// "Arşivindeki En İyi 10" satırı (Ana Sayfa Ayarları › Görünüm › Satırlar'dan açılıp kapanıyor, kaçıncı
// satırda olacağı seçilebiliyor): arşivde en yüksek puanı verdiğin 10 içerik, yanlarında büyük sıra
// numaralarıyla. Puan sütunu "Puan" görevindeki sütun (bkz. lib/roles.ts), posteri "Poster" görevi;
// posteri olmayan kayıtta kapak görseline düşülür.
function TopRatedRow({
  board,
  rows,
  onOpenDetail,
  titleClass,
}: {
  board: Board
  rows: Row[]
  onOpenDetail: (row: Row) => void
  titleClass: string
}) {
  const puanProp = resolveRole(board, 'puan')
  const posterProp = resolveRole(board, 'poster')
  const coverProp = board.properties.find((p) => p.id === board.coverPropertyId)
  const titleProp = board.properties.find((p) => p.id === board.titlePropertyId)
  const top = useMemo(() => {
    if (!puanProp) return []
    return rows
      .map((r) => ({ r, avg: ratingAverage(r.values[puanProp.id], puanProp) }))
      .filter((x): x is { r: Row; avg: number } => x.avg !== null && x.avg > 0)
      .sort((a, b) => b.avg - a.avg || b.r.createdAt - a.r.createdAt)
      .slice(0, 10)
  }, [rows, puanProp])
  if (top.length < 3) return null
  return (
    <div>
      <div className="flex items-baseline gap-3 mb-2">
        <h2 className={titleClass}>{ttx('Arşivindeki En İyi {0}', top.length)}</h2>
        <span className="text-xs text-neutral-500">{tt('verdiğin puana göre')}</span>
      </div>
      {/* v1.28 (H1): yan oklu ortak şerit; büyüyen afişin gölgesi kırpılmasın diye eski pay korunuyor */}
      <ScrollRow className="gap-2 -mx-4! px-4! pt-2 pb-3!" arrowTop="55%">
        {top.map(({ r, avg }, i) => {
          const img = (posterProp && (r.values[posterProp.id] as string)) || (coverProp && (r.values[coverProp.id] as string)) || ''
          const name = titleProp ? titleText(titleProp, r.values[titleProp.id]) : ''
          return (
            <button key={r.id} onClick={() => onOpenDetail(r)} className="group shrink-0 flex items-end text-left" title={name}>
              <svg viewBox="0 0 90 150" className="h-[150px] w-[90px] -mr-5 shrink-0" aria-hidden>
                <text
                  x="88"
                  y="138"
                  textAnchor="end"
                  fontSize={i === 9 ? 118 : 150}
                  fontWeight={900}
                  letterSpacing={i === 9 ? -10 : 0}
                  className="fill-neutral-950 stroke-neutral-500 group-hover:stroke-[#00c0fa] transition-colors"
                  strokeWidth={3}
                  style={{ fontFamily: 'inherit' }}
                >
                  {i + 1}
                </text>
              </svg>
              <span className="relative block w-[112px] aspect-[2/3] rounded-lg overflow-hidden bg-neutral-800 shadow-lg shadow-black/40 transition-transform duration-300 group-hover:scale-105">
                {img ? (
                  <img src={img} alt={name} loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover" />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-xs text-neutral-400">{name}</span>
                )}
                <span className="absolute top-1.5 right-1.5 text-[10px] font-semibold text-white bg-black/70 rounded px-1.5 py-0.5">
                  <Icon name="star" className="h-[0.95em] w-[0.95em]" /> {avg.toFixed(1)}
                </span>
              </span>
            </button>
          )
        })}
      </ScrollRow>
    </div>
  )
}

export default function AnaSayfa() {
  const { activeProfileId } = useProfiles()
  const { settings, loading: settingsLoading, saveSettings } = useHomeSettings()
  const { boards, loading: boardsLoading } = useBoards()
  const { board, loading: boardLoading } = useBoard(settings.boardId ?? undefined)
  const { rows, loading: rowsLoading } = useRows(settings.boardId ?? undefined)
  const { episodes } = useEpisodes()
  const [detailRow, setDetailRow] = useState<Row | null>(null)
  const [videoShowing, setVideoShowing] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  // Filtreye bir detay penceresinden gelindiyse (bkz. RowDetailModal.goToFilter) "Filtreyi Kaldır"
  // oraya — o sayfaya ve o detay penceresine — geri döner; yoksa eskisi gibi ana sayfaya.
  const filterReturn = location.state as { returnTo?: string; scrollY?: number } | null
  function clearAdHocFilter() {
    if (filterReturn?.returnTo) navigate(filterReturn.returnTo, { state: { scrollY: filterReturn.scrollY } })
    else navigate('/')
  }

  // Uygulamayla gelen 10 varsayılan mod (bkz. types.ts'teki BUILTIN_MOODS) — SADECE bu board
  // için daha önce hiç denenmediyse (moodSeedKey, StrictMode'un aynı effect'i iki kez art arda
  // çalıştırmasına karşı senkron bir kilit — bkz. useToast.tsx'teki aynı gerekçe) VE mod satırı
  // gerçekten boşsa (kullanıcının kendi eklediği modları asla ezmez, ör. bu oturumda Luko'nun
  // zaten var olan 10 modu — sadece gerçekten yeni/boş bir profil için tetiklenir). Kullanıcı
  // "benim eklediğim 10 tane modu ve görsellerini default olarak" dedi.
  const moodSeedKey = useRef<string | null>(null)
  useEffect(() => {
    // Ayarlar yüklenmeden (settingsLoading) ya da ekrandaki arşiv henüz ayarlardaki arşiv değilken
    // (profil değişirken önceki profilin arşivi bir an ekranda kalabiliyor) ASLA çalışmaz — yoksa boş
    // varsayılan ayarlar dosyanın üzerine yazılıyordu (bkz. useHomeSettings.ts saveSettings notu).
    if (settingsLoading || !board || board.id !== settings.boardId || settings.moodRow?.seeded) return
    if (moodSeedKey.current === board.id) return
    moodSeedKey.current = board.id
    if ((settings.moodRow?.moods?.length ?? 0) > 0) return
    const builtins = resolveBuiltinMoods(board)
    saveSettings({
      ...settings,
      moodRow: {
        // Her zaman açık — 10 mod her zaman üretildiği için (bazıları kapalı olsa bile, bkz.
        // resolveBuiltinMoods) burayı görünür bırakmak, kullanıcının bu özelliği fark etmesi
        // için önemli ("adam bu modların gelebileceğini nerden bilecek").
        enabled: true,
        title: settings.moodRow?.title ?? tt('Bunları da İzle'),
        position: settings.moodRow?.position ?? 1,
        moods: builtins,
        seeded: true,
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, settings.moodRow?.seeded, settingsLoading])

  const coverProp = board ? board.properties.find((p) => p.id === board.coverPropertyId && p.type === 'image') : undefined
  const titleProp = board ? board.properties.find((p) => p.id === board.titlePropertyId) : undefined
  const titleImageProp = board ? board.properties.find((p) => p.id === board.titleImagePropertyId && p.type === 'image') : undefined
  const synopsisProp = resolveRole(board, 'sinopsis')
  const urlProp = resolveRole(board, 'video')
  const yasProp = resolveRole(board, 'yas')
  const posterRole = resolveRole(board, 'poster')

  // Kapak görseli olmayan kayıtlar, ayardan açılınca ana sayfanın (vitrin dahil) hiçbir
  // yerinde gösterilmiyor — ama başka bir yerden (ör. arama, detay linki) doğrudan açılabilsin
  // diye `rows`'un kendisinden değil, sadece burada türetilen listelerden çıkarılıyor.
  // Telefonda üstteki "Diziler / Filmler" hapı seçiliyse vitrin ve bütün satırlar o türe göre (bkz. lib/mobile/kindFilter)
  const kindRows = useMobileKindRows(board, rows)
  const visibleRows = settings.hideWithoutCover && coverProp ? kindRows.filter((r) => Boolean(r.values[coverProp.id])) : kindRows

  // "Bunları da İzle" (mod) satırının havuzu: Durum'u "İzlenecek" olan tüm kayıtlar — aktif
  // bölüm/filtreden bağımsız, her zaman arşivin tamamına bakar (bkz. kullanıcı isteği
  // "izlenecekler listemden ... çekecek").
  const durumProp = resolveRole(board, 'durum')
  const izlenecekOptionId = board ? resolveStatusOption(board, 'izlenecek') : undefined
  const izlenecekPool = durumProp && izlenecekOptionId ? visibleRows.filter((r) => r.values[durumProp.id] === izlenecekOptionId) : []

  const bolumId = searchParams.get('bolum')
  const activeSection = bolumId ? (settings.sections ?? []).find((s) => s.id === bolumId) : undefined

  // Bir oyuncu (ya da herhangi bir çoklu-seçim/seçim) rozetine tıklanınca buraya gelinir —
  // isimli bir "bölüm" değil, anlık bir filtre: o değere sahip kayıtları kart olarak listeler.
  const filterPropId = searchParams.get('filterProp')
  const filterOptionId = searchParams.get('filterOption')
  const filterProperty = filterPropId ? board?.properties.find((p) => p.id === filterPropId) : undefined
  const filterOption = filterProperty?.options?.find((o) => o.id === filterOptionId)
  const adHocFilter = filterProperty && filterOption ? { propertyId: filterProperty.id, optionIds: [filterOption.id] } : null

  const activeFilter = activeSection ?? adHocFilter
  const scopedRows = activeFilter ? rowsForFilter(activeFilter, visibleRows) : visibleRows
  const displayRows = [...scopedRows].reverse()
  const sectionTitle = activeSection?.name ?? (adHocFilter ? tt('Kayıtlar') : tt('Tümü'))

  // "Tümü" kartları varsayılan olarak her girişte karışık sırada gelir — ama artık Ayarlar'dan
  // "Sıralı Getir" seçilebiliyor (bkz. HomeSettingsPanel.tsx'teki allSectionOrder), o zaman
  // olduğu gibi (ekleme sırasına göre) kalır. Bir isimli bölüm/anlık filtre sayfasındaysak
  // (activeFilter varsa) bu ayardan bağımsız, sıralama zaten hiç karışmaz. Bağımlılık dizisi
  // (içerik id'lerinin birleşimi) referans değil İÇERİK bazlı — yoksa her render'da (ör. detay
  // penceresi açılınca) yeniden karışırdı.
  const scopedRowsKey = scopedRows.map((r) => r.id).join(',')
  const allSectionOrder = settings.allSectionOrder ?? 'karisik'
  const tumuRows = useMemo(() => {
    if (activeFilter || allSectionOrder === 'sirali') return displayRows
    return shuffle(displayRows)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedRowsKey, activeFilter, allSectionOrder])

  // "En altta rastgele satırlarla doldur" — her girişte (bu bileşen her mount olduğunda,
  // showcase'in "her ziyarette rastgele" mantığıyla aynı fikir) yeni bir seçim yapılır, aynı
  // içerik değişmediği sürece render'lar arasında sabit kalır.
  const autoFillEnabled = Boolean(settings.autoFill?.enabled) && Boolean(board)
  const autoFillCount = Math.max(0, settings.autoFill?.count ?? 0)
  const visibleRowsKey = visibleRows.map((r) => r.id).join(',')
  const autoFillFilterKey = [settings.autoFill?.include, settings.autoFill?.exclude, settings.autoFill?.excludeProps]
    .map((a) => (a ?? []).join(','))
    .join('|')
  const autoFillPicks = useMemo<AutoFillEntry[]>(() => {
    if (!autoFillEnabled || !board || autoFillCount === 0) return []
    return pickAutoFill(board, shuffle(buildAutoFillPool(board, visibleRows, settings.autoFill)), autoFillCount)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFillEnabled, autoFillCount, board?.id, visibleRowsKey, autoFillFilterKey])

  // Vitrinin rastgele seçileceği havuz: bir bölüm sayfasındaysak o bölümün kayıtları,
  // değilsek Ana Sayfa Ayarları'ndaki vitrin filtresi (yoksa arşivin tamamı). Anlık oyuncu/seçenek
  // filtresinde vitrin hiç gösterilmiyor — rastgele bir video/afişin araya girmesi yerine, sade
  // bir liste olarak kalsın istendi.
  // Filtre/bölüm sayfası olup olmadığı adres çubuğundan (URL) HEMEN belli — arşiv bilgisinin
  // yüklenmesini beklemiyoruz. Eskiden kayıtlar arşiv bilgisinden önce yüklenirse vitrin
  // "filtre yok" sanıp arşivin tamamından rastgele bir kayıt seçiyor, arşiv sonra yüklenip filtre
  // anlaşılınca da o seçim temizlenmediği için oyuncu sayfasının üstünde vitrin kalıyordu.
  const adHocRequested = Boolean(filterPropId)
  const sectionPending = Boolean(bolumId) && !activeSection
  const showcasePool =
    adHocRequested || sectionPending
      ? []
      : activeSection
        ? scopedRows
        : hasActiveFilter(settings.showcaseFilter)
          ? rowsForFilter(settings.showcaseFilter, visibleRows)
          : visibleRows

  const showcaseFilterKey = conditionsKey(filterConditions(settings.showcaseFilter))
  // Anlık oyuncu/seçenek filtresi de havuz anahtarına dahil — yoksa uygulama içinden (sayfa
  // yenilenmeden) bir rozete tıklanınca, önceki vitrin state'i temizlenmeden kalıp görünmeye devam ediyordu.
  const adHocFilterKey = `${filterPropId ?? ''}:${filterOptionId ?? ''}`
  const poolKey = `${bolumId ?? ''}:${activeSection?.id ?? ''}|${showcaseFilterKey}|${adHocFilterKey}`

  // Vitrinde her girişte havuzdan rastgele bir kayıt seçilir, ama o ziyaret boyunca (aynı
  // bölüm/filtre havuzunda kaldığı sürece) sabit kalır — art arda değişip durmaz.
  // Kaydın kopyası değil sadece kimliği tutulur; kayıt her çizimde güncel listeden bulunur — yoksa
  // düzenlenen kayıt vitrinde eski haliyle, silinen kayıt da vitrinde kalıyordu (bulunamazsa yenisi seçilir)
  const [featuredId, setFeaturedId] = useState<string | null>(null)
  const poolById = new Map(showcasePool.map((r) => [r.id, r] as const))
  const featured = featuredId ? poolById.get(featuredId) : undefined
  const setFeatured = (r: Row | undefined) => setFeaturedId(r ? r.id : null)
  const pickedForKey = useRef<string | null>(null)

  useEffect(() => {
    if (pickedForKey.current !== poolKey) {
      pickedForKey.current = poolKey
      setFeatured(undefined)
      setVideoShowing(false)
    }
  }, [poolKey])

  useEffect(() => {
    if (!settings.showcase || featured || showcasePool.length === 0) return
    setFeatured(showcasePool[Math.floor(Math.random() * showcasePool.length)])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.showcase, showcasePool, featured])

  // "Slayt" vitrini (Ana Sayfa Ayarları › Vitrin görünümü): fragman yok; havuzdan rastgele seçilen
  // birkaç kayıt 8 saniyede bir sırayla değişiyor, noktalardan istenen seçilebiliyor, fare üzerindeyken
  // (ya da detay penceresi açıkken) duruyor. İlk slayt yukarıdaki normal seçim; diğerleri ona eklenir.
  const slideshow = (settings.showcaseStyle ?? 'klasik') === 'slayt'
  // Slaytlar da kimlik olarak tutulur; silinen kayıtlar listeden kendiliğinden düşer
  const [slideIds, setSlideIds] = useState<string[]>([])
  const slides = slideIds.map((id) => poolById.get(id)).filter((r): r is Row => Boolean(r))
  const slidesKey = slides.map((r) => r.id).join(',')
  const [slidePaused, setSlidePaused] = useState(false)
  useEffect(() => {
    if (!slideshow || !featured) {
      setSlideIds([])
      return
    }
    setSlideIds((prev) => {
      if (prev.includes(featured.id)) return prev
      const others = shuffle(showcasePool.filter((r) => r.id !== featured.id)).slice(0, 5)
      return [featured.id, ...others.map((r) => r.id)]
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideshow, featured?.id, poolKey])
  const slideIndex = featured ? slides.findIndex((r) => r.id === featured.id) : -1
  useEffect(() => {
    if (!slideshow || slides.length < 2 || slidePaused || detailRow) return
    const ids = slidesKey.split(',')
    const t = setTimeout(() => setFeaturedId(ids[(slideIndex + 1) % ids.length] ?? null), 8000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideshow, slidesKey, slideIndex, slidePaused, detailRow])

  const featuredTitle = featured && titleProp ? titleText(titleProp, featured.values[titleProp.id]) : ''
  const featuredTitleImage = featured && titleImageProp ? ((featured.values[titleImageProp.id] as string) ?? '') : ''
  const featuredImage = featured && coverProp ? ((featured.values[coverProp.id] as string) ?? '') : ''
  const featuredLink = featured && urlProp ? ((featured.values[urlProp.id] as string) ?? '') : ''
  const featuredYt = featuredLink ? parseYouTubeUrl(featuredLink) : null
  const featuredMeta = featured && board ? showcaseMeta(board, featured, episodes[featured.id]?.length) : []
  const featuredAgeRating = featured && yasProp ? ((featured.values[yasProp.id] as string) ?? '').trim() : ''
  const featuredSynopsis = featured && synopsisProp ? ((featured.values[synopsisProp.id] as string) ?? '') : ''

  // Video oynarken YouTube'un embed'ini bir <canvas>'a çizip anlık renk okumak mümkün değil
  // (iframe içeriği farklı bir kaynaktan geldiği için tarayıcı güvenliği engelliyor) — bu yüzden
  // "anlık" ambiyans için en yakın gerçekçi çözüm, video oynarken YouTube'un kendi kapak
  // görselini (thumbnail) ambiyans kaynağı yapmak; video bitip/durdurulup afişe dönülünce
  // ambiyans da arşivdeki kapak görseline geri döner.
  const videoThumbnail = featuredYt ? `https://img.youtube.com/vi/${featuredYt.id}/hqdefault.jpg` : ''
  const ambientSource = videoShowing && videoThumbnail ? videoThumbnail : featuredImage
  // Vitrin de yapımın kendi rengine bürünür (detay penceresindeki gibi): sol taraftaki koyu perde ve sinema
  // görünümünde alttaki geçiş o rengin koyu tonuyla. Yazılar görselin üstünde, hep beyaz — açık temada da renkli.
  const heroTint = useAmbientTint(featuredImage, { lightness: 0.11, maxSat: 0.6, inLight: true })
  const { theme } = useThemeMode()

  // Seri vitrini (öneri A4): açıksa ve sırası geldiyse vitrinin yerine Koleksiyon'dan bir seri bandı
  const seriesSpot = useSeriesSpot(board, kindRows, activeProfileId, settings, !MOBILE && !adHocRequested && !bolumId && !settingsLoading)

  const detayParam = searchParams.get('detay')
  const openRow = detailRow ?? (detayParam ? (rows.find((r) => r.id === detayParam) ?? null) : null)

  function closeDetail() {
    setDetailRow(null)
    if (searchParams.get('detay')) {
      setSearchParams(
        (prev) => {
          prev.delete('detay')
          return prev
        },
        { replace: true },
      )
    }
  }

  // Profil seçilmeden ("Kim izliyor?" ekranı açıkken) arkada bitmeyen bir "Yükleniyor..." görünmesin
  if (!activeProfileId) return null
  if (settingsLoading || boardsLoading) return <PageSkeleton kind="home" />

  if (!settings.boardId) {
    // İki farklı durum, iki farklı mesaj: hiç arşiv yoksa önce bir tane oluşturması lazım
    // (seçecek bir şey yok); arşivi varsa ama ana sayfa için seçilmemişse asıl sorun sadece bu.
    const hasAnyBoard = boards.length > 0
    return (
      <EmptyState
        art="arsiv"
        title={hasAnyBoard ? tt('Ana sayfa için bir arşiv seç') : tt('ARGUS\'a hoş geldin!')}
        text={
          hasAnyBoard
            ? tt('Ana sayfada hangi arşivin gösterileceğini henüz seçmedin. Ayarlar → Ana Sayfa Ayarları → Görünüm\'den seçebilirsin.')
            : tt('Henüz bir arşivin yok — burada bir şey göstermeden önce en az bir arşiv oluşturman lazım.')
        }
      >
        {/* v1.28 (A1): metin "Ana Sayfa Ayarları → Görünüm" diyordu ama düğme Veritabanı sekmesini açıyordu */}
        <Link to={hasAnyBoard ? HOME_SETTINGS_URL : '/arsivlerim'} style={primaryButtonStyle} className={`text-sm px-4 py-2 rounded-lg ${PRIMARY_BUTTON}`}>
          {hasAnyBoard ? tt('Ayarlara Git') : tt('Arşiv Oluştur')}
        </Link>
      </EmptyState>
    )
  }

  if (boardLoading || rowsLoading) return <PageSkeleton kind="home" />
  if (!board) {
    return (
      <div className="px-4 py-16 text-center">
        <p className="text-neutral-500 text-sm">{tt('Seçili arşiv bulunamadı, Ana Sayfa Ayarları\'ndan tekrar seç.')}</p>
        {/* v1.28 (A1): ayara giden düğme yoktu, kullanıcı yolu kendisi bulmak zorundaydı */}
        <Link to={HOME_SETTINGS_URL} style={primaryButtonStyle} className={`inline-block mt-4 text-sm px-4 py-2 rounded-lg ${PRIMARY_BUTTON}`}>
          {tt('Ayarlara Git')}
        </Link>
      </div>
    )
  }

  // Vitrin görünümü "Sinema": kenardan kenara, menünün arkasına kadar uzanan büyük vitrin.
  const cinematic = (settings.showcaseStyle ?? 'klasik') === 'sinema'
  const showcaseExtras = Boolean(settings.showcaseExtras)
  const heroPeek = showcaseExtras && cinematic && Boolean(featured) && !adHocRequested && !MOBILE && seriesSpot.status === 'off'
  // Telefonda satırlar hep dikey afiş, ekrana 3 tane sığacak genişlikte (Netflix uygulamasındaki gibi)
  const landscape = MOBILE ? false : settings.layout !== 'izgara'
  // Telefonda satır başlıkları Netflix uygulamasındaki gibi küçük ve kalın
  const titleClass = MOBILE ? 'text-[17px] font-bold text-neutral-50' : rowTitleClass(settings.rowTitleSize)
  const bodySections = sortByOrder(
    (settings.sections ?? []).filter((s) => s.showInBody !== false),
    settings.bodyOrder ?? [],
  )
  const cardSize = settings.cardSize ?? 'orta'
  const cardWidth = MOBILE ? Math.floor((window.innerWidth - 32 - 2 * 12) / 3.15) : landscape ? CARD_WIDTHS[cardSize].yatay : CARD_WIDTHS[cardSize].dikey
  // Dikey + Küçük'te "her zaman göster" güzel durmuyor (bkz. HomeSettingsPanel.tsx'teki
  // infoAlwaysUnavailable) — ayarlar panelinde bu kombinasyonda hem devre dışı bırakılıp hem
  // otomatik kapatılıyor, ama eski (bu kısıtlamadan önce kaydedilmiş) veriler için burada da
  // aynı kombinasyonda savunmacı olarak yok sayılıyor.
  const showInfoAlways = (settings.showInfoAlways ?? false) && !(!landscape && cardSize === 'kucuk')

  // Ana içerik ("Tümü" ya da bir filtre/bölümün grid'i) ve bölüm satırları önce ayrı ayrı
  // hazırlanıyor, sonra mod satırı kullanıcının Ayarlar'dan seçtiği `position`e göre bu
  // dizinin içine ekleniyor — böylece mod satırı sabit bir yere değil, istenen "kaçıncı satır"a
  // yerleşiyor (1 = en üstte, "Tümü"den önce).
  const mainContentNode =
    scopedRows.length === 0 ? (
      adHocFilter ? (
        <p key="main" className="text-neutral-500 text-sm px-3 sm:px-6">
          {tt('Bu değeri taşıyan başka kayıt yok.')}
        </p>
      ) : (
        <EmptyState key="main" art="kayit" title={tt('Bu arşivde henüz kayıt yok.')} text={tt('Arşiv tablosunda "+ Yeni Ekle" ile ya da pusula (Keşfet) düğmesiyle ilk yapımını ekleyebilirsin.')}>
          <Link to={`/board/${board.id}`} style={primaryButtonStyle} className={`text-sm px-4 py-2 rounded-lg ${PRIMARY_BUTTON}`}>
            {tt('İlk yapımını ekle')}
          </Link>
        </EmptyState>
      )
    ) : activeFilter ? (
      // Bir oyuncu/seçenek rozetine tıklayınca gelinen liste (adHocFilter) VE üstteki
      // menüye eklenmiş, tıklanınca kendi sayfası açılan "bölüm"ler (activeSection) —
      // ana düzen ayarı "yatay" (tek satır kaydırmalı) olsa bile, ikisi de arama
      // sonuçlarıyla aynı şekilde aşağı doğru listelensin istendi. Kart şekli (landscape)
      // yine ayarı takip ediyor, sadece dizilişi HomeRow'un tek-satır kaydırması değil,
      // arama sonuçlarındaki gibi auto-fill grid (bkz. GlobalSearch.tsx'teki aynı desen).
      <div key="main">
        {/* adHocFilter kendi başlığını (oyuncu fotoğrafı/adıyla) yukarıda zaten gösteriyor —
            burada sadece isimli bir "bölüm" sayfasındaysak (activeSection) HomeRow'un eskiden
            gösterdiği başlığı kaybetmeyelim diye tekrar ediyoruz. */}
        {/* v1.28 (N4): başlık da kartlar da ana sayfa ayarlarını (satır başlığı boyutu, bilgileri her zaman göster) izliyor */}
        {activeSection && <h2 className={`${titleClass} mb-2`}>{sectionTitle}</h2>}
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${landscape ? '15rem' : '8.5rem'}, 1fr))` }}>
          {displayRows.map((row) => (
            <HomeCard key={row.id} board={board} row={row} landscape={landscape} fill onOpenDetail={setDetailRow} showInfoAlways={showInfoAlways} />
          ))}
        </div>
      </div>
    ) : (
      // "Tümü" de (isimli bölümler/autoFill gibi) HER ZAMAN yatay kaydırmalı tek satır —
      // "Izgara" ayarı hiçbir yerde çok-satırlı bir grid'e dönüşmüyor, SADECE HomeCard'ın kart
      // şeklini (dikey poster / yatay banner) değiştiriyor. İlk sürümde "Tümü" gerçek bir
      // çok-satırlı grid'e dönüyordu, kullanıcı düzeltti: "o da yatay görünümdeki gibi olacak
      // alta doğru listelenmeyecek sağa sola kaydırmalı olacak yani bu dikey görünümün farkı
      // dikey posterlerin gelmesi sadece" — `layout` ayarı artık SADECE `landscape` boolean'ı
      // üzerinden kart en/boy oranını değiştiriyor, yapısal hiçbir farkı yok.
      <HomeRow
        key="main"
        title={sectionTitle}
        board={board}
        rows={tumuRows}
        landscape={landscape}
        onOpenDetail={setDetailRow}
        cardWidth={cardWidth}
        showInfoAlways={showInfoAlways}
        titleClass={titleClass}
      />
    )

  // Adlı bölümler de aynı sebeple hep yatay kaydırmalı tek satır (bkz. yukarıdaki not) —
  // `landscape` burada da SADECE HomeCard'ın kart şeklini değiştiriyor, yapıyı değil.
  const bodyRowNodes = bodySections.map((section) => (
    <HomeRow
      key={section.id}
      title={section.name}
      board={board}
      rows={rowsForFilter(section, displayRows)}
      landscape={landscape}
      onOpenDetail={setDetailRow}
      cardWidth={cardWidth}
      showInfoAlways={showInfoAlways}
      titleClass={titleClass}
    />
  ))

  // "Tümü" satırını tamamen kapatabilme — kullanıcı "bu ana sayfadaki tümü kısmı var ya o
  // istesek de istemesek de geliyo... onu da kapatıp açabileceğim bi şey olarak ekle" dedi.
  // Sadece bileşik (varsayılan) ana sayfa görünümünü etkiler — bir bölüm/anlık filtre
  // sayfasındayken (activeFilter) mainContentNode zaten ayrı bir dalda render ediliyor,
  // bu ayardan etkilenmez.
  const showAllSection = settings.showAllSection ?? true
  const moodEnabled = Boolean(settings.moodRow?.enabled) && izlenecekPool.length > 0
  // Satırlar Ana Sayfa Ayarları › Görünüm › "Satırların sırası"ndaki tek listeye göre dizilir (bkz. lib/homeRows.ts).
  const rowNodes = new Map<string, React.ReactNode>()
  if (showAllSection) rowNodes.set('all', mainContentNode)
  bodySections.forEach((s, i) => rowNodes.set(`section:${s.id}`, bodyRowNodes[i]))
  rowNodes.set('new-episodes', <NewEpisodesRow key="new-episodes" board={board} rows={kindRows} onOpenDetail={setDetailRow} titleClass={titleClass} />)
  rowNodes.set('on-this-day', <OnThisDayRow key="on-this-day" board={board} rows={kindRows} onOpenDetail={setDetailRow} titleClass={titleClass} />)
  if (settings.aklimdaRow?.enabled ?? true)
    rowNodes.set('aklimda', <AklimdaRow key="aklimda" board={board} rows={kindRows} onOpenDetail={setDetailRow} titleClass={titleClass} />)
  if (settings.continueRow?.enabled)
    rowNodes.set('continue', <ContinueRow key="continue" board={board} rows={kindRows} episodes={episodes} onOpenDetail={setDetailRow} titleClass={titleClass} />)
  if (settings.forgotten?.enabled ?? true)
    rowNodes.set('forgotten', <ForgottenRow key="forgotten" board={board} rows={kindRows} episodes={episodes} onOpenDetail={setDetailRow} titleClass={titleClass} />)
  if (settings.topRated?.enabled)
    rowNodes.set('top-rated', <TopRatedRow key="top-rated" board={board} rows={visibleRows} onOpenDetail={setDetailRow} titleClass={titleClass} />)
  if (moodEnabled && settings.moodRow)
    rowNodes.set(
      'mood',
      <MoodRow
        key="mood-row"
        title={settings.moodRow.title ?? ''}
        moods={settings.moodRow.moods}
        board={board}
        rows={izlenecekPool}
        onOpenDetail={setDetailRow}
        titleClass={titleClass}
      />,
    )
  let defaultViewRows: React.ReactNode[] = homeRowOrder(settings)
    .map((e) => rowNodes.get(e.key))
    .filter((n): n is React.ReactNode => n !== undefined)

  // Y30: 1–15 Temmuz "Yılın yarısı" mini Flashback kartı en üstte (kendi görünürlüğüne kendisi karar verir)
  defaultViewRows = [<YariYilCard key="yari-yil" board={board} rows={rows} />, ...defaultViewRows]

  // "En altta rastgele satırlarla doldur" — her zaman en sonda, mod satırından da sonra, ve
  // bölümlerle aynı sebeple hep yatay kaydırmalı (bkz. bodyRowNodes'daki not).
  if (autoFillPicks.length > 0) {
    defaultViewRows = [
      ...defaultViewRows,
      ...autoFillPicks.map((e) =>
        e.kind === 'mixed' ? (
          <MixedGroupRow
            key={`autofill-mix-${e.propertyId}`}
            board={board}
            title={e.title}
            subtitle={e.subtitle}
            groups={e.groups}
            onOpenDetail={setDetailRow}
            titleClass={titleClass}
          />
        ) : (
          <HomeRow
            key={`autofill-${e.c.optionId}`}
            title={e.c.label}
            board={board}
            rows={e.c.rows}
            landscape={landscape}
            onOpenDetail={setDetailRow}
            cardWidth={cardWidth}
            showInfoAlways={showInfoAlways}
            titleClass={titleClass}
          />
        ),
      ),
    ]
  }

  return (
    <div className={MOBILE ? 'px-4 pt-1 pb-6 space-y-7' : `px-4 py-6 ${cinematic ? 'space-y-10' : 'space-y-8'}`}>
      {/* Telefonda en üstte: "PC ile X gündür eşitlenmedi" kartı ve "Diziler / Filmler" hapları (v1.26) */}
      {MOBILE && <MobileHomeTop board={board} showPills={!activeSection && !adHocRequested} />}
      {featured && !adHocRequested && MOBILE && (
        // Telefonda vitrin: ortada büyük kart (bkz. MobileHero)
        <MobileHero
          image={featuredImage || ((posterRole && (featured.values[posterRole.id] as string)) ?? '')}
          title={featuredTitle}
          titleImage={featuredTitleImage}
          meta={featuredMeta.slice(0, 3)}
          ageRating={featuredAgeRating}
          onDetails={() => setDetailRow(featured)}
          onNext={showcasePool.length > 1 ? () => setFeatured(shuffle(showcasePool.filter((r) => r.id !== featured.id))[0]) : undefined}
        />
      )}
      {seriesSpot.status === 'ready' && seriesSpot.spot && <SeriesSpotlight spot={seriesSpot.spot} onOpenDetail={setDetailRow} />}
      {featured && !adHocRequested && !MOBILE && seriesSpot.status === 'off' && (
        // Sinema: kenar boşluğu yok, menünün arkasına kadar uzanıyor (sayfanın px-4 / py-6 payı +
        // 64px'lik menü yüksekliği kadar yukarı ve yanlara taşıyor).
        <div
          className={cinematic ? 'relative -mx-4 -mt-[88px]' : 'relative mx-3 sm:mx-6'}
          onMouseEnter={slideshow ? () => setSlidePaused(true) : undefined}
          onMouseLeave={slideshow ? () => setSlidePaused(false) : undefined}
          style={slideshow ? { animation: 'argus-fade-in .6s ease-out' } : undefined}
          key={slideshow ? `slayt-${featured.id}` : 'vitrin'}
        >
          {ambientSource && !cinematic && (
            // 70px'lik tam boyutlu bir blur, kaydırma sırasında her karede yeniden boyanıp
            // ciddi bir takılmaya sebep oluyordu. Aynı görünümü, görseli 1/4 boyutunda (1/16
            // piksel alanında) blurlayıp CSS transform'la 4 kat büyüterek çok daha ucuza elde
            // ediyoruz — blur maliyeti raster alanıyla orantılı, büyütme ise neredeyse bedava.
            <div
              aria-hidden
              className="pointer-events-none absolute left-0 right-0 opacity-60"
              style={{
                top: '-90px',
                bottom: '50%',
                transform: 'scale(1.15)',
                WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 40%, transparent 100%)',
                maskImage: 'linear-gradient(to bottom, black 0%, black 40%, transparent 100%)',
              }}
            >
              {/* Vitrinin kenarlarından yumuşakça taşıp devam etsin diye kırpma yok — küçük
                  boyutta blurlayıp büyüterek ucuzlattığımız katman burada da aynı taşmayı
                  (eski tam boyutlu blur'un doğal kenar bulanıklığını) koruyor. */}
              <div
                className="absolute top-0 left-0 transition-[background-image] duration-700"
                style={{
                  width: '25%',
                  height: '25%',
                  backgroundImage: `url(${ambientSource})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  filter: 'blur(15px) saturate(1.2)',
                  transform: 'scale(4)',
                  transformOrigin: 'top left',
                  willChange: 'transform',
                }}
              />
            </div>
          )}
          <ShowcaseBanner
            key={slideshow ? featured.id : 'vitrin'}
            imageUrl={featuredImage}
            // Detay penceresi açıkken (openRow) bu vitrin videosu arkada, görünmez halde
            // oynamaya devam ediyordu — detay penceresinin kendi videosuyla aynı anda iki
            // oynatıcı çalışmış oluyordu. Pencere açıkken null vererek durduruyoruz, pencere
            // kapanınca (openRow tekrar boşalınca) vitrin videosu normal şekilde geri gelir.
            videoId={openRow || slideshow ? null : (featuredYt?.id ?? null)}
            startSeconds={featuredYt?.start ?? 0}
            trailerSource={featured ? { rowId: featured.id } : undefined}
            title=""
            onShowingVideoChange={setVideoShowing}
            cinematic={cinematic}
            extras={showcaseExtras}
          />
          {cinematic && (
            <>
              <div
                className={`pointer-events-none absolute inset-0 z-[3] transition-[background] duration-700 ${heroTint ? '' : 'bg-gradient-to-r from-black/75 via-black/20 to-transparent'}`}
                style={heroTint ? { background: `linear-gradient(to right, ${heroTint}d9 0%, ${heroTint}66 32%, transparent 62%)` } : undefined}
              />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-neutral-950/70 to-transparent z-[4]" />
              <div
                className={`pointer-events-none absolute inset-x-0 bottom-0 h-56 z-[4] ${heroTint && theme !== 'light' ? '' : 'bg-gradient-to-t from-neutral-950 via-neutral-950/60 to-transparent'}`}
                style={
                  heroTint && theme !== 'light'
                    ? { background: `linear-gradient(to top, var(--color-neutral-950) 0%, color-mix(in srgb, ${heroTint} 70%, var(--color-neutral-950)) 38%, transparent 100%)` }
                    : undefined
                }
              />
            </>
          )}
          <FeaturedOverlay
            cinematic={cinematic}
            title={featuredTitle}
            titleImage={featuredTitleImage}
            meta={featuredMeta}
            ageRating={featuredAgeRating}
            synopsis={featuredSynopsis}
            onMoreInfo={() => setDetailRow(featured)}
            extras={showcaseExtras}
            rowId={featured.id}
            boardId={board.id}
            tint={heroTint}
          />
          {slideshow && slides.length > 1 && (
            <div className={`absolute z-10 flex gap-1.5 ${cinematic ? 'bottom-24 right-8' : 'bottom-4 right-5'}`}>
              {slides.map((r, i) => (
                <button
                  key={r.id}
                  onClick={() => setFeatured(r)}
                  title={titleProp ? titleText(titleProp, r.values[titleProp.id]) : ''}
                  className={
                    showcaseExtras
                      ? `relative h-[3px] overflow-hidden rounded-full transition-all ${i === slideIndex ? 'w-11 bg-white/25' : 'w-5 bg-white/25 hover:bg-white/50'}`
                      : `h-1.5 rounded-full transition-all ${i === slideIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/80'}`
                  }
                >
                  {/* Süslü vitrinde etkin slaytın çizgisi 8 saniyede dolar (bkz. slayt zamanlayıcısı) */}
                  {showcaseExtras && i === slideIndex && (
                    <span
                      key={r.id}
                      className="absolute inset-0 bg-white origin-left"
                      style={{ animation: 'argus-slayt-dol 8s linear forwards', animationPlayState: slidePaused || detailRow ? 'paused' : 'running' }}
                    />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {adHocFilter && (
        <div className="px-3 sm:px-6 flex items-center gap-4">
          {filterOption?.image && (
            <img
              src={filterOption.image}
              alt={filterOption.label}
              className="w-16 aspect-[2/3] object-cover rounded-lg bg-neutral-800 shrink-0"
            />
          )}
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-semibold text-neutral-50">{filterOption?.label}</h1>
              <button
                onClick={clearAdHocFilter}
                className="inline-flex items-center gap-1.5 text-sm text-neutral-400 hover:text-neutral-50 border border-neutral-800 hover:border-neutral-600 rounded-lg px-3 py-1.5 transition"
              >
                <Icon name="close" className="h-3.5 w-3.5" />
                {filterReturn?.returnTo ? tt('Filtreyi Kaldır ve Geri Dön') : tt('Filtreyi Kaldır')}
              </button>
            </div>
            {filterOption?.subtitle && <p className="text-sm text-neutral-400 mt-1">{stripFlags(filterOption.subtitle)}</p>}
          </div>
        </div>
      )}

      {heroPeek ? (
        // Süslü sinema vitrininde satırlar vitrinin altına biraz biner
        <div className="relative z-[6] -mt-28 space-y-10">{activeFilter ? mainContentNode : defaultViewRows}</div>
      ) : activeFilter ? (
        mainContentNode
      ) : (
        defaultViewRows
      )}

      {openRow && <RowDetailModal board={board} row={openRow} onClose={closeDetail} />}
    </div>
  )
}
