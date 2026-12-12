import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { PRIMARY_BUTTON, SECONDARY_BUTTON, primaryButtonStyle } from '../lib/theme'
import { tt } from '../lib/i18n'
import Icon from '../components/Icon'
import { useDialogFocus } from './useDialogFocus'

// Uygulama içi bildirim sistemi — tarayıcının `alert`/`confirm` pop-up'ları yerine
// sağ altta beliren küçük kartlar. İki kullanımı var:
//   notify('Profil silindi')                       → kendiliğinden kaybolan bilgi mesajı
//   await confirm({ message: 'Emin misin?' })      → "Sil / Vazgeç" butonlu, cevabı beklenen kart
//   notify('Kayıt silindi', 'info', { action: { label: 'Geri al', onClick } })  → yanında bir düğme olan bilgi
// `confirm` bir Promise<boolean> döner, yani çağıran taraf `if (!(await confirm(...))) return`
// diyerek tam da native `window.confirm` gibi kullanabilir — ama ekranı kilitleyen bir
// pop-up açılmaz, kullanıcı isterse görmezden gelebilir (bir süre sonra kendiliğinden kapanır
// ve "hayır" sayılır).
//
// Not: Bu bir Context — aynı anda birden fazla bileşen bildirim gösterebilsin ve hepsi TEK bir
// listeyi paylaşsın diye (bkz. useProfiles.tsx'teki aynı ders: düz bir custom hook her
// tüketiciye ayrı bir state kopyası verir).

type ToastTone = 'info' | 'success' | 'danger'

type ConfirmOptions = {
  message: string
  /** Onay butonunun yazısı — ör. "Sil". */
  confirmLabel?: string
  cancelLabel?: string
  tone?: ToastTone
  // Cevap verilene kadar ekranda kalsın (süre dolunca "vazgeçildi" sayılmasın) — ör. güncelleme sorusu.
  persist?: boolean
  /** v1.28 (P1): geri dönüşü zor işlerde (profil/arşiv silme, yedekten geri yükleme) köşedeki küçük kart yerine
   *  ekranın ortasında açılan, kendiliğinden kapanmayan gerçek onay penceresi. Enter = onayla, Esc = vazgeç. */
  modal?: boolean
  /** Pencerenin başlığı (modal) — boşsa yalnızca mesaj. */
  title?: string
  /** Pencerede mesajın altında madde madde ek bilgi (ad, kayıt sayısı, fark…). */
  details?: string[]
}

/** Bilgi kartındaki tek düğme (ör. "Geri al") — tıklanınca kart kapanır. */
export type ToastAction = { label: string; onClick: () => void | Promise<unknown> }
type NotifyOptions = { action?: ToastAction }

type Toast = {
  action?: ToastAction
  id: string
  message: string
  tone: ToastTone
  confirmLabel?: string
  cancelLabel?: string
  /** true ise kartta "onayla/vazgeç" butonları var ve bir Promise cevabı bekliyor. */
  asks?: boolean
  /** Doluysa kart köşede değil, bu ekran noktasının (son tıklamanın) yanında açılır. */
  at?: { x: number; y: number }
  modal?: boolean
  title?: string
  details?: string[]
  /** Süresiz kart (persist/modal) — fareyle üstünden çıkınca da süre başlamaz. */
  sticky?: boolean
}

type ToastContextValue = {
  notify: (message: string, tone?: ToastTone, options?: NotifyOptions) => void
  confirm: (options: ConfirmOptions) => Promise<boolean>
}

const ToastContext = createContext<ToastContextValue | null>(null)

// Bilgi mesajı kısa, cevap bekleyen onay kartı daha uzun durur (kullanıcının okuyup
// karar vermesi gerekiyor); süre dolarsa onay "vazgeçildi" sayılır.
// Kullanıcı "bildirimlerin süreleri kısa, okumaya yetişemiyorum" dedi: en az 7 sn, uzun mesajda
// okuma süresi kadar (karakter başına ~70 ms, en çok 20 sn). Fare üstündeyken hiç kapanmıyor.
const NOTIFY_MIN_MS = 7000
const NOTIFY_MAX_MS = 20000
const notifyMs = (message: string) => Math.min(NOTIFY_MAX_MS, Math.max(NOTIFY_MIN_MS, message.length * 70))
// "Geri al" gibi bir düğmesi olan kart biraz daha uzun durur — kullanıcı fark edip tıklayabilsin.
const ACTION_EXTRA_MS = 5000
// Fareyle üstünden çıkınca kalan süre
const RESUME_MS = 3000
const CONFIRM_MS = 12000
// Onay kartından fare çıkınca kalan süre (okuyup karar verebilsin)
const CONFIRM_RESUME_MS = 6000
// Onay kartı son tıklamanın yanında açılıyor (kullanıcı "silmek istediğine emin misin yazısı taa
// en sağda çıkıyo, silme butonunun orda sorsun" dedi). Tıklama bundan eskiyse (ör. klavyeyle
// tetiklendiyse) o nokta alakasız olabilir — o zaman eskisi gibi köşede.
const POINTER_FRESH_MS = 4000

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  // Promise'ın `resolve`'u bilerek state'te değil burada: state güncelleyicisinin içinden
  // yan etki çağırmak (StrictMode'da iki kez çalışabilir) doğru değil.
  const resolvers = useRef<Record<string, (ok: boolean) => void>>({})
  const lastPointer = useRef<{ x: number; y: number; t: number } | null>(null)

  // Capture aşamasında dinleniyor — tıklanan menü kendini kapatıp olayı durdursa bile konum alınsın.
  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      lastPointer.current = { x: e.clientX, y: e.clientY, t: Date.now() }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [])

  const dismiss = useCallback((id: string, answer: boolean) => {
    clearTimeout(timers.current[id])
    delete timers.current[id]
    const resolve = resolvers.current[id]
    delete resolvers.current[id]
    setToasts((list) => list.filter((x) => x.id !== id))
    resolve?.(answer)
  }, [])

  // Sayfa kapanırken/provider kalkarken bekleyen zamanlayıcılar kalmasın.
  useEffect(() => {
    const running = timers.current
    return () => {
      Object.values(running).forEach(clearTimeout)
    }
  }, [])

  const push = useCallback(
    (toast: Omit<Toast, 'id'>, ms: number) => {
      const id = Math.random().toString(36).slice(2)
      setToasts((list) => [...list, { ...toast, id, sticky: !Number.isFinite(ms) }])
      // Infinity: süresiz (setTimeout Infinity'yi 0 sayar, o yüzden hiç kurulmuyor)
      if (Number.isFinite(ms)) timers.current[id] = setTimeout(() => dismiss(id, false), ms)
      return id
    },
    [dismiss],
  )

  const notify = useCallback(
    (message: string, tone: ToastTone = 'info', options?: NotifyOptions) => {
      push({ message, tone, action: options?.action }, notifyMs(message) + (options?.action ? ACTION_EXTRA_MS : 0))
    },
    [push],
  )

  // Fare kartın üstündeyken süre durur, çıkınca birkaç saniye daha kalır.
  const hold = useCallback(
    (id: string, holding: boolean, resumeMs = RESUME_MS) => {
      clearTimeout(timers.current[id])
      if (holding) delete timers.current[id]
      else timers.current[id] = setTimeout(() => dismiss(id, false), resumeMs)
    },
    [dismiss],
  )

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        const p = lastPointer.current
        // Süresiz sorular (güncelleme gibi) kullanıcının tıklamasıyla açılmıyor — köşede dursun.
        const at = !options.persist && !options.modal && p && Date.now() - p.t < POINTER_FRESH_MS ? { x: p.x, y: p.y } : undefined
        const id = push(
          {
            message: options.message,
            tone: options.tone ?? 'danger',
            confirmLabel: options.confirmLabel ?? tt('Evet'),
            cancelLabel: options.cancelLabel ?? tt('Vazgeç'),
            asks: true,
            at,
            modal: options.modal,
            title: options.title,
            details: options.details,
          },
          // Ortadaki onay penceresi kendiliğinden kapanmaz (P1)
          options.persist || options.modal ? Infinity : CONFIRM_MS,
        )
        resolvers.current[id] = resolve
      }),
    [push],
  )

  // v1.28 (P1): onaylar klavyeyle de cevaplanabilsin — Enter = onayla, Esc = vazgeç. Önce ortadaki pencere,
  // yoksa en son açılan küçük onay kartı cevaplanır. Capture aşamasında dinleniyor ki Esc arkadaki pencereyi
  // (useEscape) kapatmasın, Enter da az önce tıklanan "Sil" düğmesine ikinci kez basmasın.
  const toastsRef = useRef(toasts)
  toastsRef.current = toasts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' && e.key !== 'Enter') return
      // Basılı tutulan Enter (Sil'e basan tuşun tekrarı) onayı hemen vermesin
      if (e.repeat) return
      const list = toastsRef.current
      const modal = [...list].reverse().find((t) => t.asks && t.modal)
      // Süresiz köşe soruları (ör. güncelleme) klavyeyle cevaplanmasın — başka bir yerde basılan Enter onu onaylamasın
      const target = modal ?? [...list].reverse().find((t) => t.asks && !t.sticky)
      if (!target) return
      // Odak kartın/pencerenin kendi düğmelerinden birindeyse (ör. Tab ile "Vazgeç"e gelindiyse) Enter o düğmeye kalsın
      if (e.key === 'Enter' && (document.activeElement as HTMLElement | null)?.closest?.('[data-toast] button')) return
      if (!modal && e.key === 'Enter') {
        // Küçük kartta, kullanıcı bir yazı alanında yazıyorsa Enter'ı ona bırak
        const el = document.activeElement as HTMLElement | null
        if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || (el.tagName === 'INPUT' && !el.closest('[data-toast]')))) return
      }
      e.preventDefault()
      e.stopPropagation()
      dismiss(target.id, e.key === 'Enter')
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [dismiss])

  return (
    <ToastContext.Provider value={{ notify, confirm }}>
      {children}
      <ToastHost toasts={toasts} onAnswer={dismiss} onHold={hold} />
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error(tt('useToast, ToastProvider içinde kullanılmalı'))
  return ctx
}

// Bildirimler her şeyin (modal'lar z-50) üstünde dursun diye z-[100]; modal açıkken
// silme onayı sorulduğunda kartın modal'ın arkasında kalmaması için gerekli.
type HoldFn = (id: string, holding: boolean, resumeMs?: number) => void

function ToastHost({ toasts, onAnswer, onHold }: { toasts: Toast[]; onAnswer: (id: string, answer: boolean) => void; onHold: HoldFn }) {
  if (toasts.length === 0) return null
  const modals = toasts.filter((t) => t.modal)
  const anchored = toasts.filter((t) => t.at && !t.modal)
  const stacked = toasts.filter((t) => !t.at && !t.modal)
  // data-toast (A9): açık menüler (ColumnMenu, AnchoredMenu) buradaki tıklamaları "dışarı tıklama" saymasın —
  // yoksa seçenek silme onayındaki "Sil"e basınca menü kapanıyordu.
  return (
    <>
      {modals.length > 0 && <ConfirmDialog toast={modals[modals.length - 1]} onAnswer={onAnswer} />}
      {stacked.length > 0 && (
        <div data-toast="" className="fixed bottom-6 right-6 z-[100] flex flex-col gap-3 w-[min(22rem,calc(100vw-3rem))]">
          {stacked.map((t) => (
            <ToastCard key={t.id} toast={t} onAnswer={onAnswer} onHold={onHold} />
          ))}
        </div>
      )}
      {anchored.map((t) => (
        <AnchoredToast key={t.id} toast={t} onAnswer={onAnswer} onHold={onHold} />
      ))}
    </>
  )
}

// Tıklanan noktanın yanına yerleşen onay kartı. Ekranın alt kısmında tıklandıysa kart
// noktanın ÜSTÜNE açılıyor, sağ kenara yakınsa sola kayıyor — hiçbir zaman ekrandan taşmıyor.
function AnchoredToast({ toast, onAnswer, onHold }: { toast: Toast; onAnswer: (id: string, answer: boolean) => void; onHold: HoldFn }) {
  const { x, y } = toast.at!
  const width = Math.min(352, window.innerWidth - 24)
  const left = Math.min(Math.max(12, x - 24), window.innerWidth - width - 12)
  const openUp = y > window.innerHeight * 0.6
  const style: React.CSSProperties = openUp
    ? { left, width, bottom: Math.max(12, window.innerHeight - y + 10) }
    : { left, width, top: Math.max(12, y + 10) }
  return (
    <div data-toast="" className="fixed z-[100]" style={style}>
      <ToastCard toast={toast} onAnswer={onAnswer} onHold={onHold} />
    </div>
  )
}

function ToastCard({ toast: t, onAnswer, onHold }: { toast: Toast; onAnswer: (id: string, answer: boolean) => void; onHold: HoldFn }) {
  return (
    <div
      // Fare üstündeyken kapanmasın — v1.28 (P1): artık onay kartında da (okurken süre dolup "vazgeçildi" sayılmasın).
      onMouseEnter={t.sticky ? undefined : () => onHold(t.id, true)}
      onMouseLeave={t.sticky ? undefined : () => onHold(t.id, false, t.asks ? CONFIRM_RESUME_MS : RESUME_MS)}
      style={{ animation: 'argus-toast-in .18s ease-out' }}
      className={`relative rounded-xl border bg-neutral-900/95 backdrop-blur-sm shadow-xl shadow-black/40 px-4 py-3 ${
        t.tone === 'danger' ? 'border-rose-500/40' : t.tone === 'success' ? 'border-emerald-500/40' : 'border-neutral-700'
      }`}
    >
      <p className="text-sm text-neutral-100 pr-5">{t.message}</p>
      {t.asks ? (
        <div className="flex items-center gap-2 mt-3">
          <button
            onClick={() => onAnswer(t.id, true)}
            className={`rounded-lg px-3 py-1.5 text-sm ${
              t.tone === 'danger' ? 'bg-rose-600 text-white font-medium transition hover:brightness-110' : PRIMARY_BUTTON
            }`}
            style={t.tone === 'danger' ? undefined : primaryButtonStyle}
          >
            {t.confirmLabel}
          </button>
          <button
            onClick={() => onAnswer(t.id, false)}
            className="rounded-lg px-3 py-1.5 text-sm text-neutral-400 hover:text-neutral-50 transition"
          >
            {t.cancelLabel}
          </button>
        </div>
      ) : (
        <>
        {t.action && (
          <div className="mt-2.5">
            <button
              onClick={() => {
                const run = t.action!.onClick
                onAnswer(t.id, false)
                void Promise.resolve()
                  .then(run)
                  .catch(() => {})
              }}
              className="rounded-lg border border-[#00c0fa]/50 px-3 py-1 text-sm text-[#00c0fa] hover:bg-[#00c0fa]/10 transition"
            >
              {t.action.label}
            </button>
          </div>
        )}
        <button
          onClick={() => onAnswer(t.id, false)}
          className="absolute top-2 right-3 text-neutral-600 hover:text-neutral-300 text-lg leading-none"
          aria-label={tt('Kapat')}
        >
          <Icon name="close" className="h-3.5 w-3.5" />
        </button>
        </>
      )}
    </div>
  )
}

// v1.28 (P1): ekranın ortasında açılan gerçek onay penceresi (profil/arşiv silme, yedekten geri yükleme).
// Kendiliğinden kapanmaz; Enter/Esc yukarıdaki klavye dinleyicisinde, arka plana tıklamak "vazgeç".
function ConfirmDialog({ toast: t, onAnswer }: { toast: Toast; onAnswer: (id: string, answer: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialogFocus(ref)
  return (
    <div data-toast="" className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onMouseDown={(e) => e.target === e.currentTarget && onAnswer(t.id, false)}>
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-label={t.title ?? t.message}
        style={{ animation: 'argus-toast-in .18s ease-out' }}
        className={`w-full max-w-md rounded-2xl border bg-neutral-900 shadow-2xl shadow-black/50 p-6 ${t.tone === 'danger' ? 'border-rose-500/40' : 'border-neutral-700'}`}
      >
        <div className="flex items-start gap-3">
          <span className={`h-10 w-10 shrink-0 rounded-full flex items-center justify-center ${t.tone === 'danger' ? 'bg-rose-500/15 text-rose-300' : 'bg-[#00c0fa]/15 text-[#00c0fa]'}`}>
            <Icon name={t.tone === 'danger' ? 'trash' : 'help'} className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            {t.title && <h2 className="text-base font-semibold text-neutral-50">{t.title}</h2>}
            <p className={`text-sm text-neutral-300 ${t.title ? 'mt-1' : ''}`}>{t.message}</p>
            {t.details && t.details.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm text-neutral-200">
                {t.details.map((d, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-neutral-500">•</span>
                    <span className="min-w-0 break-words">{d}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 mt-6">
          <button onClick={() => onAnswer(t.id, false)} className={`rounded-lg px-4 py-2 text-sm ${SECONDARY_BUTTON}`}>
            {t.cancelLabel}
          </button>
          <button
            data-autofocus=""
            onClick={() => onAnswer(t.id, true)}
            className={`rounded-lg px-4 py-2 text-sm ${t.tone === 'danger' ? 'bg-rose-600 text-white font-medium transition hover:brightness-110' : PRIMARY_BUTTON}`}
            style={t.tone === 'danger' ? undefined : primaryButtonStyle}
          >
            {t.confirmLabel}
          </button>
        </div>
        <p className="mt-3 text-right text-[11px] text-neutral-500">{tt('Enter: onayla · Esc: vazgeç')}</p>
      </div>
    </div>
  )
}
