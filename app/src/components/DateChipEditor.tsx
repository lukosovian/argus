import { useState } from 'react'
import { formatEntry, isFullDate, isUnknownDate, makeEntry, parseEntry, UNKNOWN_DATE } from '../lib/dateRange'
import { tt, monthNames, dayNames } from '../lib/i18n'
import Icon from './Icon'

const TR_MONTHS = monthNames()
const TR_DAYS = dayNames('two')

export function fmt(iso: string): string {
  const [y, m, day] = iso.split('-')
  return y && m && day ? `${day}.${m}.${y}` : iso
}
function iso(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
// Elle yazılan tarihi okur: "12.03.2024", "12/3/2024", "12-03-24", "2024-03-12". Geçersizse null.
// İki haneli yıl 20xx sayılır (bu yıldan büyükse 19xx).
export function parseTypedDate(text: string): string | null {
  const t = text.trim()
  let y: number, m: number, d: number
  const isoM = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/.exec(t)
  const trM = /^(\d{1,2})[-./ ](\d{1,2})[-./ ](\d{2}|\d{4})$/.exec(t)
  const packed = /^(\d{2})(\d{2})(\d{4})$/.exec(t)
  if (isoM) [y, m, d] = [Number(isoM[1]), Number(isoM[2]), Number(isoM[3])]
  else if (trM || packed) {
    const g = (trM ?? packed)!
    ;[d, m, y] = [Number(g[1]), Number(g[2]), Number(g[3])]
    if (g[3].length === 2) {
      const now = new Date().getFullYear()
      y = 2000 + y > now ? 1900 + y : 2000 + y
    }
  } else return null
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return null
  if (d > new Date(y, m, 0).getDate()) return null
  return iso(y, m - 1, d)
}
// Yazarken noktaları kendisi koysun: "12032024" → "12.03.2024"
export function autoDots(v: string): string {
  // Sadece rakam ya da bizim koyduğumuz noktalar varsa yeniden biçimle; "1.3.2024" gibi elle
  // noktalanmışsa dokunma
  if (!/^\d+$|^\d{2}\.\d*$|^\d{2}\.\d{2}\.\d*$/.test(v)) return v.replace(/[^\d./\- ]/g, '').slice(0, 10)
  const n = v.replace(/\./g, '').slice(0, 8)
  return n.length > 4 ? `${n.slice(0, 2)}.${n.slice(2, 4)}.${n.slice(4)}` : n.length > 2 ? `${n.slice(0, 2)}.${n.slice(2)}` : n
}

function todayIso() {
  const t = new Date()
  return iso(t.getFullYear(), t.getMonth(), t.getDate())
}

// Küçük takvim — tarayıcının kendi tarih seçicisi yerine. Kullanıcı "geride bir aya gidiyorum, o ayda
// bugünün gününü de seçiyor" dedi: Chrome'un seçicisinde ay/yıl değiştirmek de değeri değiştiriyordu ve
// biz her değişikliği hemen ekliyorduk. Burada ay/yıl gezmek hiçbir şey seçmez; sadece güne tıklamak seçer.
// Başlığa (ay adına) tıklayınca yıl → ay seçimi açılır (eski yıllara hızlı gitmek için).
export function MiniCalendar({
  selected,
  rangeStart,
  onPick,
  initial,
  noFuture = false,
}: {
  selected: { start: string; end?: string | null } | null
  rangeStart: string | null
  onPick: (d: string) => void
  initial: string
  // v1.28 (P6): izleme tarihinde gelecek günler seçilemesin (soluk ve tıklanamaz)
  noFuture?: boolean
}) {
  const [cursor, setCursor] = useState(() => ({ y: Number(initial.slice(0, 4)), m: Number(initial.slice(5, 7)) - 1 }))
  const [mode, setMode] = useState<'days' | 'months' | 'years'>('days')
  const [hover, setHover] = useState<string | null>(null)
  const today = todayIso()
  const first = new Date(cursor.y, cursor.m, 1)
  const lead = (first.getDay() + 6) % 7
  const daysIn = new Date(cursor.y, cursor.m + 1, 0).getDate()
  const shift = (delta: number) => {
    const d = new Date(cursor.y, cursor.m + delta, 1)
    setCursor({ y: d.getFullYear(), m: d.getMonth() })
  }
  // Vurgulanacak aralık: kayıtlı seçim ya da (bitiş seçilirken) başlangıç → fareyle üzerine gelinen gün
  const lo = rangeStart ? (hover && hover < rangeStart ? hover : rangeStart) : selected?.start
  const hi = rangeStart ? (hover && hover > rangeStart ? hover : rangeStart) : (selected?.end ?? selected?.start)
  const nav = 'h-7 w-7 rounded-md text-neutral-400 hover:text-neutral-50 hover:bg-neutral-800 transition'
  const yearsFrom = Math.floor(cursor.y / 12) * 12

  return (
    <div className="rounded-lg border border-neutral-700 bg-neutral-900 p-2 select-none">
      <div className="flex items-center justify-between mb-1.5">
        <button type="button" aria-label={tt('Önceki')} className={`${nav} inline-flex items-center justify-center`} onClick={() => (mode === 'days' ? shift(-1) : mode === 'months' ? setCursor({ ...cursor, y: cursor.y - 1 }) : setCursor({ ...cursor, y: cursor.y - 12 }))}>
          <Icon name="chevronLeft" className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setMode(mode === 'days' ? 'months' : mode === 'months' ? 'years' : 'days')}
          className="text-sm font-semibold text-neutral-100 hover:text-[#00c0fa] px-2 py-0.5 rounded transition"
          title={tt('Ay / yıl seç')}
        >
          {mode === 'days' ? `${TR_MONTHS[cursor.m]} ${cursor.y}` : mode === 'months' ? cursor.y : `${yearsFrom} – ${yearsFrom + 11}`}
        </button>
        <button type="button" aria-label={tt('Sonraki')} className={`${nav} inline-flex items-center justify-center`} onClick={() => (mode === 'days' ? shift(1) : mode === 'months' ? setCursor({ ...cursor, y: cursor.y + 1 }) : setCursor({ ...cursor, y: cursor.y + 12 }))}>
          <Icon name="chevronRight" className="h-4 w-4" />
        </button>
      </div>

      {mode === 'years' && (
        <div className="grid grid-cols-4 gap-1">
          {Array.from({ length: 12 }, (_, i) => yearsFrom + i).map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => {
                setCursor({ ...cursor, y })
                setMode('months')
              }}
              className={`py-2 rounded-md text-sm transition ${y === cursor.y ? 'bg-[#00c0fa]/15 text-[#7fdcff]' : 'text-neutral-300 hover:bg-neutral-800'}`}
            >
              {y}
            </button>
          ))}
        </div>
      )}
      {mode === 'months' && (
        <div className="grid grid-cols-3 gap-1">
          {TR_MONTHS.map((name, m) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                setCursor({ ...cursor, m })
                setMode('days')
              }}
              className={`py-2 rounded-md text-sm transition ${m === cursor.m ? 'bg-[#00c0fa]/15 text-[#7fdcff]' : 'text-neutral-300 hover:bg-neutral-800'}`}
            >
              {name.slice(0, 3)}
            </button>
          ))}
        </div>
      )}
      {mode === 'days' && (
        <div className="grid grid-cols-7 gap-0.5 text-center" onMouseLeave={() => setHover(null)}>
          {TR_DAYS.map((d) => (
            <span key={d} className="text-[10px] text-neutral-500 py-0.5">
              {d}
            </span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`b${i}`} />
          ))}
          {Array.from({ length: daysIn }, (_, i) => {
            const d = iso(cursor.y, cursor.m, i + 1)
            const edge = d === lo || d === hi
            const inRange = lo && hi && d > lo && d < hi
            const blocked = noFuture && d > today
            return (
              <button
                key={d}
                type="button"
                disabled={blocked}
                title={blocked ? tt('Gelecekteki bir gün izleme tarihi olamaz') : undefined}
                onClick={() => onPick(d)}
                onMouseEnter={() => setHover(d)}
                className={`h-7 rounded-md text-xs tabular-nums transition ${
                  blocked
                    ? 'text-neutral-700 cursor-not-allowed'
                    : edge
                    ? 'bg-[#00c0fa] text-white font-semibold'
                    : inRange
                      ? 'bg-[#00c0fa]/20 text-neutral-100'
                      : d === today
                        ? 'text-[#7fdcff] ring-1 ring-[#00c0fa]/50 hover:bg-neutral-800'
                        : d > today
                          ? 'text-neutral-600 hover:bg-neutral-800'
                          : 'text-neutral-200 hover:bg-neutral-800'
                }`}
              >
                {i + 1}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Çoklu Tarih (multidate) alanının ve bölüm bazlı izleme tiklerinin (SeasonsBrowser) ikisinin de
// kullandığı ortak düzenleyici: tarih kutucukları (kaldırılabilir, tıklayınca düzenlenir) + küçük takvim.
// `allowRange`: İzleme Tarihi gibi alanlarda "Bitiş tarihi" anahtarı çıkar — açıkken önce başladığın,
// sonra bitirdiğin güne tıklanır ("başladım → bitirdim", Notion'daki end date; bkz. lib/dateRange.ts).
// Bölüm tiklerinde yok. Seçim bir güne tıklar tıklamaz kaydedilir (ayrı "Ekle" yok): bu bileşen dışarı
// tıklayınca kapanan bir açılır pencerenin içinde de kullanılıyor.
export default function DateChipEditor({
  dates,
  onChange,
  allowRange = false,
  allowApprox = false,
  autoFocus = false,
  allowFuture = false,
}: {
  dates: string[]
  onChange: (dates: string[]) => void
  autoFocus?: boolean
  // v1.28 (P6): bu düzenleyici izleme tarihleri için — gelecek günler varsayılan olarak seçilemez
  allowFuture?: boolean
  allowRange?: boolean
  // "Sadece yıl" ve "Hatırlamıyorum" düğmeleri (İzleme Tarihi gibi alanlarda; bkz. lib/dateRange.ts)
  allowApprox?: boolean
}) {
  // Düzenlenen öğe (listede durur, yeni güne tıklanınca onun yerine geçer)
  const [editing, setEditing] = useState<string | null>(null)
  const [rangeOn, setRangeOn] = useState(false)
  // Bitiş modunda seçilen başlangıç (ikinci tıklama bitişi seçer)
  const [pendingStart, setPendingStart] = useState<string | null>(null)
  const [calKey, setCalKey] = useState(0)
  // "Sadece yıl" kutusu açık mı, içindeki yıl
  const [yearOpen, setYearOpen] = useState(false)
  const [yearText, setYearText] = useState('')
  // Takvimin üstündeki yazma kutusu (takvimde gezinmeden GG.AA.YYYY yazmak için; bitiş açıksa iki kutu).
  // Kullanıcı "elle yaz'a basmaya gerek kalmadan direk yazma yeri olsa" dedi — hep açık.
  const [typeStart, setTypeStart] = useState('')
  const [typeEnd, setTypeEnd] = useState('')

  // Aynı tarihler tek kutucukta "×2" olarak gösterilir
  const counts = new Map<string, number>()
  for (const d of dates) counts.set(d, (counts.get(d) ?? 0) + 1)
  const sorted = [...counts.keys()].sort()
  const editingYear = editing && !isFullDate(editing) && !isUnknownDate(editing) ? `${editing}-01-01` : null
  // Yeni tarih eklerken takvim bugünün ayında açılır (kullanıcı "tarih ekle dediğim zaman bugünün tarihini
  // açsın" dedi — önceden en son girilmiş tarihin ayında, ör. yıllar öncesinde açılıyordu). Var olan bir
  // tarih düzenlenirken o tarihin ayında açılır.
  const initial = editing && isFullDate(editing) ? parseEntry(editing).start : (editingYear ?? todayIso())
  const thisYear = new Date().getFullYear()
  const yearNum = Number(yearText)
  const yearValid = /^\d{4}$/.test(yearText) && yearNum >= 1900 && yearNum <= thisYear

  // Açılır pencerede kutuya hemen yazılabilsin (yeni kayıt penceresinde başlıktan odak çalmasın diye sadece
  // autoFocus verilince); dokunmatikte klavye kendiliğinden açılmasın
  const [autoFocusType] = useState(() => autoFocus && typeof window !== 'undefined' && !window.matchMedia?.('(pointer: coarse)').matches)
  const typedStart = parseTypedDate(typeStart)
  const typedEnd = rangeOn && allowRange ? parseTypedDate(typeEnd) : null
  const todayStr = todayIso()
  const future = (d: string | null) => !allowFuture && Boolean(d) && d! > todayStr
  const typeValid = Boolean(typedStart) && (!(rangeOn && allowRange) || Boolean(typedEnd)) && !future(typedStart) && !future(typedEnd)
  // P6: son silinen tarih — düzenleyici açıkken "Geri al" ile geri gelir
  const [removed, setRemoved] = useState<{ entry: string; at: number } | null>(null)
  function saveTyped() {
    if (!typeValid || !typedStart) return
    if (rangeOn && allowRange && typedEnd) {
      const [a, b] = typedStart <= typedEnd ? [typedStart, typedEnd] : [typedEnd, typedStart]
      save(makeEntry(a, b))
    } else save(typedStart)
    setTypeStart('')
    setTypeEnd('')
  }

  function saveYear() {
    if (!yearValid) return
    save(String(yearNum))
    setYearOpen(false)
  }

  // Aynı gün (ya da aynı "2019") iki kez eklenebilir — aynı gün iki kez izlemek mümkün (H4). Eskiden aynı
  // değer listeden silinip yeniden ekleniyordu, ikinci giriş birincinin yerine geçiyordu. Düzenlemede de
  // sadece düzenlenen TEK öğe değişir (aynısından iki tane varsa diğeri kalır).
  function save(entry: string) {
    setRemoved(null)
    const at = editing !== null ? dates.indexOf(editing) : -1
    const rest = at >= 0 ? dates.filter((_, j) => j !== at) : [...dates]
    // "?" (hatırlamıyorum) tek olur; iki tane bilinmeyen izleme anlamsız
    const next = entry === UNKNOWN_DATE && rest.includes(UNKNOWN_DATE) ? rest : [...rest, entry]
    onChange(next.sort())
    setEditing(null)
    setPendingStart(null)
  }

  function pick(d: string) {
    if (allowRange && rangeOn) {
      if (!pendingStart) {
        setPendingStart(d)
        return
      }
      const [a, b] = pendingStart <= d ? [pendingStart, d] : [d, pendingStart]
      save(makeEntry(a, b))
      return
    }
    save(d)
  }

  function startEdit(d: string) {
    setEditing(d)
    setPendingStart(null)
    setRangeOn(Boolean(parseEntry(d).end))
    setCalKey((k) => k + 1) // takvim o tarihin ayına gitsin
    const e = isFullDate(d) ? parseEntry(d) : null
    setTypeStart(e ? fmt(e.start) : '')
    setTypeEnd(e?.end ? fmt(e.end) : '')
  }

  function cancel() {
    setEditing(null)
    setPendingStart(null)
    setTypeStart('')
    setTypeEnd('')
  }

  const quick = (offset: number) => {
    const t = new Date()
    t.setDate(t.getDate() - offset)
    return iso(t.getFullYear(), t.getMonth(), t.getDate())
  }

  return (
    <div className="space-y-2">
      {removed && (
        <div role="status" className="flex items-center justify-between gap-2 rounded-md bg-neutral-800/70 px-2.5 py-1 text-[11px] text-neutral-300">
          <span className="min-w-0 truncate">{tt('{0} silindi', formatEntry(removed.entry, fmt))}</span>
          <button
            type="button"
            onClick={() => {
              const next = [...dates]
              next.splice(Math.min(removed.at, next.length), 0, removed.entry)
              onChange(next.sort())
              setRemoved(null)
            }}
            className="shrink-0 font-semibold text-[#00c0fa] hover:underline"
          >
            {tt('Geri al')}
          </button>
        </div>
      )}
      {sorted.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {sorted.map((d, idx) => {
            const e = parseEntry(d)
            const active = editing === d
            return (
              <span
                key={`${d}-${idx}`}
                className={`inline-flex items-center gap-1 text-xs border rounded-full pl-2.5 pr-1.5 py-1 text-neutral-300 ${
                  active ? 'bg-[#00c0fa]/10 border-[#00c0fa]/60' : 'bg-neutral-800 border-neutral-700'
                }`}
              >
                <button type="button" onClick={() => (active ? cancel() : startEdit(d))} title={tt('Bu tarihi düzenle')} className="hover:text-neutral-50 transition">
                  {!isFullDate(d) ? (
                    <span className="italic">{formatEntry(d, fmt)}</span>
                  ) : (
                    <>
                      {fmt(e.start)}
                      {e.end && (
                        <>
                          <span className="text-neutral-500"> → </span>
                          {fmt(e.end)}
                        </>
                      )}
                    </>
                  )}
                  {(counts.get(d) ?? 1) > 1 && (
                    <span className="ml-1 rounded-full bg-[#00c0fa]/20 px-1.5 text-[10px] font-semibold text-[#7fdcff]" title={tt('Bu tarihte {0} kez izlendi', counts.get(d) ?? 1)}>
                      ×{counts.get(d)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (active) cancel()
                    // Sadece tıklanan tarih silinsin — aynı tarihten iki tane varsa (ör. iki "2019" tekrar izleme) ikisi birden gitmesin.
                    const at = dates.indexOf(d)
                    onChange(dates.filter((_, j) => j !== at))
                    setRemoved({ entry: d, at })
                  }}
                  title={tt('Bu tarihi sil')}
                  aria-label={tt('Bu tarihi sil')}
                  // v1.28 (P6): silme hedefi büyüdü (eskiden 16 piksellik "×")
                  className="-my-1 h-6 w-6 flex items-center justify-center rounded-full text-neutral-500 hover:text-neutral-50 hover:bg-neutral-700 transition"
                >
                  <Icon name="close" className="h-3 w-3" />
                </button>
              </span>
            )
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-neutral-400 min-w-0">
          {editing
            ? !isFullDate(editing)
              ? tt('{0} — hatırladıysan güne tıkla', formatEntry(editing, fmt))
              : tt('{0}{1} düzenleniyor — yeni güne tıkla', fmt(parseEntry(editing).start), parseEntry(editing).end ? ' → ' + fmt(parseEntry(editing).end!) : '')
            : pendingStart
              ? tt('Başlangıç {0} — şimdi bitirdiğin güne tıkla', fmt(pendingStart))
              : rangeOn
                ? tt('Önce başladığın güne tıkla')
                : tt('Eklemek için bir güne tıkla')}
        </p>
        {allowRange && (
          <label className="flex items-center gap-1.5 shrink-0 cursor-pointer text-[11px] text-neutral-300">
            <span>{tt('Bitiş tarihi')}</span>
            <button
              type="button"
              role="switch"
              aria-checked={rangeOn}
              onClick={() => {
                setRangeOn((v) => !v)
                setPendingStart(null)
              }}
              className={`relative h-4 w-7 rounded-full transition ${rangeOn ? 'bg-[#00c0fa]' : 'bg-neutral-700'}`}
            >
              <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${rangeOn ? 'left-3.5' : 'left-0.5'}`} />
            </button>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {[
          [typeStart, setTypeStart, rangeOn && allowRange ? tt('Başlangıç') : tt('Tarih yaz: GG.AA.YYYY'), true] as const,
          ...(rangeOn && allowRange ? [[typeEnd, setTypeEnd, tt('Bitiş'), false] as const] : []),
        ].map(([val, setVal, ph, first], i) => (
          <span key={i} className="contents">
            {i === 1 && <span className="text-neutral-500 text-xs">→</span>}
            <input
              autoFocus={first && autoFocusType}
              inputMode="numeric"
              value={val}
              onChange={(e) => setVal(autoDots(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  saveTyped()
                }
              }}
              placeholder={ph}
              aria-label={ph}
              className={`${rangeOn && allowRange ? 'w-28' : 'w-40'} rounded-md border bg-neutral-900 px-2 py-1 text-xs text-neutral-100 tabular-nums outline-none focus:border-[#00c0fa] ${
                val && !parseTypedDate(val) ? 'border-red-500/70' : 'border-neutral-700'
              }`}
            />
          </span>
        ))}
        <button
          type="button"
          disabled={!typeValid}
          onClick={saveTyped}
          className="text-[11px] rounded-lg bg-[#00c0fa] px-2.5 py-1 font-medium text-neutral-950 disabled:opacity-40 transition"
        >
          {editing ? tt('Kaydet') : tt('Ekle')}
        </button>
      </div>

      <MiniCalendar
        key={calKey}
        initial={initial}
        selected={editing ? parseEntry(editing) : null}
        rangeStart={pendingStart}
        onPick={pick}
        noFuture={!allowFuture}
      />

      <div className="flex flex-wrap items-center gap-1.5">
        {!rangeOn &&
          [
            [tt('Bugün'), 0],
            [tt('Dün'), 1],
          ].map(([label, off]) => (
            <button
              key={label}
              type="button"
              onClick={() => pick(quick(off as number))}
              className="text-[11px] rounded-lg border border-neutral-700 px-2 py-1 text-neutral-300 hover:border-[#00c0fa] hover:text-[#7fdcff] transition"
            >
              {label}
            </button>
          ))}
        {allowApprox && !rangeOn && (
          <>
            <button
              type="button"
              onClick={() => {
                setYearOpen((v) => !v)
                setYearText(editingYear ? editingYear.slice(0, 4) : '')
              }}
              title={tt('Gününü hatırlamıyorsan sadece yılını yaz')}
              className={`whitespace-nowrap text-[11px] rounded-lg border px-2 py-1 transition ${
                yearOpen ? 'border-[#00c0fa] text-[#7fdcff]' : 'border-neutral-700 text-neutral-300 hover:border-[#00c0fa] hover:text-[#7fdcff]'
              }`}
            >
              {tt('Sadece yıl')}
            </button>
            {!dates.includes(UNKNOWN_DATE) && (
              <button
                type="button"
                onClick={() => save(UNKNOWN_DATE)}
                title={tt('Ne zaman izlediğini hiç hatırlamıyorsan — İzlendi sayılır, takvime ve yıllık sayımlara girmez')}
                className="whitespace-nowrap text-[11px] rounded-lg border border-neutral-700 px-2 py-1 text-neutral-300 hover:border-[#00c0fa] hover:text-[#7fdcff] transition"
              >
                {tt('Hatırlamıyorum')}
              </button>
            )}
          </>
        )}
        {(editing || pendingStart) && (
          <button type="button" onClick={cancel} className="ml-auto text-[11px] text-neutral-400 hover:text-neutral-100">
            {tt('Vazgeç')}
          </button>
        )}
      </div>

      {allowApprox && yearOpen && !rangeOn && (
        <div className="flex items-center gap-1.5">
          <input
            autoFocus
            inputMode="numeric"
            maxLength={4}
            value={yearText}
            onChange={(e) => setYearText(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                saveYear()
              }
            }}
            placeholder={tt('ör. {0}', thisYear - 5)}
            className="w-20 rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-100 outline-none focus:border-[#00c0fa]"
          />
          <button
            type="button"
            disabled={!yearValid}
            onClick={saveYear}
            className="text-[11px] rounded-lg bg-[#00c0fa] px-2.5 py-1 font-medium text-neutral-950 disabled:opacity-40 transition"
          >
            {tt('Ekle')}
          </button>
          <span className="text-[11px] text-neutral-500">{tt('Günü bilinmiyor, sadece yılı yazılır')}</span>
        </div>
      )}
    </div>
  )
}
