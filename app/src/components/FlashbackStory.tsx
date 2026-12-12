import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useToast } from '../hooks/useToast'
import { PRIMARY_BUTTON, primaryButtonStyle } from '../lib/theme'
import { fmtDuration, TR_DAYS, TR_DAYS_SHORT, TR_MONTHS } from '../lib/flashback'
import { whiteLogo } from '../lib/whiteLogo'
import { useEscape } from '../hooks/useEscape'
import { useReducedMotion } from '../lib/reducedMotion'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { tt, fmtDate, locale } from '../lib/i18n'
import Icon, { STAR_PATH } from './Icon'
import { fontReady } from '../lib/fontReady'
import { saveOrShareImages, SHARES_INSTEAD, type ImageFile } from '../lib/mobile/shareImage'

// Flashback'in hikâye kartları — kullanıcı önce "en çarpıcı istatistikleri tek bir dikey (9:16) kart
// olarak" istedi, sonra "bir tane değil, Spotify / YouTube gibi farklı konularda birden fazla" dedi.
// Her konu kendi renkleriyle ayrı bir 1080x1920 tuvale çizilir; hikâye gibi ileri-geri gezilir, tek tek
// ya da hepsi birden PNG olarak indirilir. Verisi olmayan kart (ör. maraton yoksa) atlanır. Görseller
// /medya'dan (ARGUS'un kendi adresi) geldiği için tuval kirlenmiyor.

export interface StoryPoster {
  title: string
  poster: string
  score?: number | null
  year?: number | null
}
export interface StoryData {
  year: string
  titles: number
  activeDays: number
  films: number
  episodes: number
  seriesFinished: number
  totalMin: number
  filmMin: number
  seriesMin: number
  persona: { title: string; why: string; badges: { title: string; why: string }[] }
  months: number[]
  weekdays: number[]
  streak: { days: number; start: string; end: string }
  top: StoryPoster[]
  avg: number | null
  judge: string
  lowest: StoryPoster | null
  genres: { label: string; count: number }[]
  countries: { label: string; count: number }[]
  marathons: { name: string; line: string; kind: 'seri' | 'dizi'; posters: string[] }[]
  actors: { label: string; image?: string; count: number }[]
  decades: { label: string; count: number }[]
  newShare: number
  classicShare: number
  oldest: StoryPoster | null
  posters: string[]
}

const W = 1080
const H = 1920
const L = 90
type Ctx = CanvasRenderingContext2D
type Imgs = Map<string, HTMLImageElement | null>

// ---- çizim yardımcıları ------------------------------------------------------------------------

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function cover(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const ratio = w / h
  let sw = img.naturalWidth
  let sh = img.naturalHeight
  let sx = 0
  let sy = 0
  if (sw / sh > ratio) {
    sw = sh * ratio
    sx = (img.naturalWidth - sw) / 2
  } else {
    sh = sw / ratio
    sy = (img.naturalHeight - sh) / 4
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

function picture(ctx: Ctx, img: HTMLImageElement | null | undefined, x: number, y: number, w: number, h: number, r: number) {
  ctx.save()
  rr(ctx, x, y, w, h, r)
  ctx.clip()
  ctx.fillStyle = 'rgba(255,255,255,0.08)'
  ctx.fillRect(x, y, w, h)
  if (img) cover(ctx, img, x, y, w, h)
  ctx.restore()
}

function font(ctx: Ctx, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily || 'sans-serif'}`
}

function fit(ctx: Ctx, text: string, maxW: number, weight: number, size: number) {
  let s = size
  font(ctx, weight, s)
  while (ctx.measureText(text).width > maxW && s > 18) {
    s -= 2
    font(ctx, weight, s)
  }
  return s
}

function text(ctx: Ctx, t: string, x: number, y: number, weight: number, size: number, color: string, maxW?: number) {
  ctx.fillStyle = color
  if (maxW) fit(ctx, t, maxW, weight, size)
  else font(ctx, weight, size)
  ctx.fillText(t, x, y)
}

// Puan: önce ARGUS'un yıldız ikonu, sonra sayı (emoji/yazı karakteri yıldızı her cihazda farklı görünüyordu).
// `right` ise sağa yaslı (x sağ kenar).
const STAR = typeof Path2D !== 'undefined' ? new Path2D(STAR_PATH) : null
function starText(ctx: Ctx, t: string, x: number, y: number, weight: number, size: number, color: string, right = false) {
  font(ctx, weight, size)
  const s = size * 0.85
  const gap = size * 0.2
  const total = s + gap + ctx.measureText(t).width
  const x0 = right ? x - total : x
  if (STAR) {
    ctx.save()
    ctx.translate(x0, y - size * 0.8)
    ctx.scale(s / 24, s / 24)
    ctx.fillStyle = color
    ctx.strokeStyle = color
    ctx.lineWidth = 1.6
    ctx.lineJoin = 'round'
    ctx.fill(STAR)
    ctx.stroke(STAR)
    ctx.restore()
  }
  const align = ctx.textAlign
  ctx.textAlign = 'left'
  text(ctx, t, x0 + s + gap, y, weight, size, color)
  ctx.textAlign = align
}

// Satırlara böl (en fazla `lines` satır)
function wrap(ctx: Ctx, t: string, x: number, y: number, maxW: number, lineH: number, lines: number) {
  const words = t.split(' ')
  let line = ''
  let n = 0
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y + n * lineH)
      line = w
      if (++n === lines) return n
    } else line = test
  }
  if (line) ctx.fillText(line, x, y + n * lineH)
  return n + 1
}

interface Theme {
  top: string
  mid: string
  bottom: string
  glow1: string
  glow2: string
  accent: string
}

function background(ctx: Ctx, th: Theme) {
  const bg = ctx.createLinearGradient(0, 0, W * 0.3, H)
  bg.addColorStop(0, th.top)
  bg.addColorStop(0.55, th.mid)
  bg.addColorStop(1, th.bottom)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  const glow = (x: number, y: number, r: number, col: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, col)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }
  glow(W * 0.1, 160, 760, th.glow1)
  glow(W * 0.95, H - 180, 860, th.glow2)
  // film şeridi delikleri
  ctx.fillStyle = 'rgba(255,255,255,0.07)'
  for (let y = 30; y < H; y += 64) {
    rr(ctx, 18, y, 26, 36, 6)
    ctx.fill()
    rr(ctx, W - 44, y, 26, 36, 6)
    ctx.fill()
  }
}

function header(ctx: Ctx, th: Theme, year: string, kicker: string) {
  text(ctx, `ARGUS · FLASHBACK ${year}`, L, 140, 700, 30, th.accent)
  text(ctx, kicker, L, 270, 800, 64, '#ffffff', W - L * 2)
}

// Sol altta beyaz ARGUS "A" logosu (bkz. lib/whiteLogo.ts); yüklenemezse yazıyla
// Alt şerit (v1.24): solda Flashback'in "Bozuk Sinyal" yazısı (renk kaymalı), sağda ARGUS logosu ve kart sırası
function footer(ctx: Ctx, n: number, total: number, logo: HTMLCanvasElement | null) {
  const y = H - 70
  ctx.save()
  ctx.font = `400 58px Anton, Impact, 'Arial Narrow', sans-serif`
  ctx.globalAlpha = 0.9
  ctx.fillStyle = '#00e1ff'
  ctx.fillText('FLASHBACK', L - 4, y)
  ctx.fillStyle = '#ff2d8a'
  ctx.fillText('FLASHBACK', L + 4, y)
  ctx.globalAlpha = 1
  ctx.fillStyle = '#ffffff'
  ctx.fillText('FLASHBACK', L, y)
  ctx.restore()
  ctx.textAlign = 'right'
  text(ctx, `${n} / ${total}`, W - L - 84, y - 6, 500, 26, 'rgba(255,255,255,0.4)')
  ctx.textAlign = 'left'
  if (logo) {
    ctx.save()
    ctx.globalAlpha = 0.75
    ctx.drawImage(logo, W - L - 64, H - 124, 64, 64)
    ctx.restore()
  }
}

function hBars(ctx: Ctx, items: { label: string; value: number }[], x: number, y: number, w: number, rowH: number, color: string, labelW = 0) {
  const max = Math.max(...items.map((i) => i.value), 1)
  items.forEach((it, i) => {
    const yy = y + i * rowH
    if (labelW) text(ctx, it.label, x, yy + rowH * 0.62, 600, Math.min(34, rowH * 0.5), 'rgba(255,255,255,0.8)', labelW - 20)
    const bx = x + labelW
    const bw = w - labelW - 70
    rr(ctx, bx, yy + rowH * 0.2, bw, rowH * 0.55, 10)
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    ctx.fill()
    rr(ctx, bx, yy + rowH * 0.2, Math.max(14, (it.value / max) * bw), rowH * 0.55, 10)
    ctx.fillStyle = color
    ctx.fill()
    text(ctx, String(it.value), bx + bw + 18, yy + rowH * 0.62, 700, Math.min(30, rowH * 0.45), 'rgba(255,255,255,0.7)')
  })
}

function vBars(ctx: Ctx, values: number[], labels: string[], x: number, y: number, w: number, h: number, color: string, highlight: number) {
  const max = Math.max(...values, 1)
  const gap = 10
  const bw = (w - gap * (values.length - 1)) / values.length
  values.forEach((v, i) => {
    const bh = Math.max(8, (v / max) * h)
    rr(ctx, x + i * (bw + gap), y + h - bh, bw, bh, 8)
    ctx.fillStyle = i === highlight ? color : 'rgba(255,255,255,0.14)'
    ctx.fill()
    ctx.textAlign = 'center'
    text(ctx, labels[i], x + i * (bw + gap) + bw / 2, y + h + 40, 500, 24, 'rgba(255,255,255,0.55)')
    ctx.textAlign = 'left'
  })
}

// ---- kartlar -----------------------------------------------------------------------------------

interface CardDef {
  id: string
  label: string
  theme: Theme
  show: (d: StoryData) => boolean
  images: (d: StoryData) => string[]
  draw: (ctx: Ctx, d: StoryData, img: Imgs) => void
}

const T = {
  blue: { top: '#02040c', mid: '#061433', bottom: '#12072a', glow1: 'rgba(0,192,250,0.24)', glow2: 'rgba(160,60,255,0.2)', accent: '#7fdcff' },
  teal: { top: '#01100f', mid: '#03302c', bottom: '#041a2a', glow1: 'rgba(45,212,191,0.28)', glow2: 'rgba(0,192,250,0.2)', accent: '#5eead4' },
  purple: { top: '#0d0418', mid: '#2a0c4a', bottom: '#3b0a2e', glow1: 'rgba(168,85,247,0.35)', glow2: 'rgba(236,72,153,0.28)', accent: '#e9d5ff' },
  amber: { top: '#150b02', mid: '#3a1d04', bottom: '#2a0d06', glow1: 'rgba(251,191,36,0.3)', glow2: 'rgba(239,68,68,0.22)', accent: '#fcd34d' },
  green: { top: '#03110a', mid: '#073a22', bottom: '#0c2a12', glow1: 'rgba(34,197,94,0.3)', glow2: 'rgba(163,230,53,0.2)', accent: '#86efac' },
  red: { top: '#140304', mid: '#3d0a10', bottom: '#2a0a02', glow1: 'rgba(239,68,68,0.32)', glow2: 'rgba(249,115,22,0.26)', accent: '#fca5a5' },
  pink: { top: '#15030e', mid: '#3d0a2c', bottom: '#1e0a3a', glow1: 'rgba(236,72,153,0.32)', glow2: 'rgba(129,140,248,0.24)', accent: '#f9a8d4' },
  sepia: { top: '#120c05', mid: '#33230f', bottom: '#1c1208', glow1: 'rgba(217,170,90,0.3)', glow2: 'rgba(180,120,60,0.22)', accent: '#f5d6a0' },
  indigo: { top: '#05061a', mid: '#12164a', bottom: '#0a1030', glow1: 'rgba(99,102,241,0.34)', glow2: 'rgba(56,189,248,0.22)', accent: '#c7d2fe' },
}

const CARDS: CardDef[] = [
  {
    id: 'ozet',
    label: tt('Özet'),
    theme: T.blue,
    show: () => true,
    images: (d) => d.posters.slice(0, 12),
    draw: (ctx, d, img) => {
      text(ctx, 'ARGUS', L, 150, 700, 34, T.blue.accent)
      // v1.24: "Bozuk Sinyal" — Anton, camgöbeği/eflatun renk kayması
      const glitch = (t: string, x: number, y: number, size: number, fill: string) => {
        ctx.font = `400 ${size}px Anton, Impact, 'Arial Narrow', sans-serif`
        ctx.fillStyle = 'rgba(0,225,255,0.9)'
        ctx.fillText(t, x - 6, y)
        ctx.fillStyle = 'rgba(255,45,138,0.9)'
        ctx.fillText(t, x + 6, y)
        ctx.fillStyle = fill
        ctx.fillText(t, x, y)
      }
      glitch('FLASHBACK', L - 4, 300, 160, '#ffffff')
      glitch(d.year, L - 4, 470, 150, '#0b0b12')
      text(ctx, tt('Bu yıl'), L, 580, 500, 40, 'rgba(255,255,255,0.6)')
      text(ctx, tt('{0} farklı yapım izledin', d.titles), L, 650, 800, 62, '#ffffff', W - L * 2)
      text(ctx, tt('{0} gün ekran başındaydın', d.activeDays), L, 715, 500, 38, 'rgba(255,255,255,0.7)', W - L * 2)
      // poster mozaiği
      const cols = 4
      const gap = 16
      const pw = (W - L * 2 - gap * (cols - 1)) / cols
      const ph = pw * 1.5
      d.posters.slice(0, 12).forEach((p, i) => {
        const x = L + (i % cols) * (pw + gap)
        const y = 800 + Math.floor(i / cols) * (ph + gap)
        if (y + ph < H - 120) picture(ctx, img.get(p), x, y, pw, ph, 16)
      })
    },
  },
  {
    id: 'sure',
    label: tt('Ekran süren'),
    theme: T.teal,
    show: (d) => d.totalMin > 0,
    images: () => [],
    draw: (ctx, d) => {
      header(ctx, T.teal, d.year, tt('Ekran başında geçen süre'))
      const hours = Math.round(d.totalMin / 60)
      const days = Math.floor(hours / 24)
      const g = ctx.createLinearGradient(L, 400, L + 700, 760)
      g.addColorStop(0, '#5eead4')
      g.addColorStop(1, '#38bdf8')
      ctx.fillStyle = g
      font(ctx, 900, 420)
      ctx.fillText(String(days || hours), L - 16, 740)
      text(ctx, days ? tt('gün') : tt('saat'), L, 830, 800, 90, '#ffffff')
      text(ctx, tt('Tam olarak {0} · {1} saat', fmtDuration(d.totalMin), hours), L, 900, 500, 36, 'rgba(255,255,255,0.7)', W - L * 2)
      // film / dizi dağılımı
      const bw = W - L * 2
      const fw = d.totalMin ? (d.filmMin / d.totalMin) * bw : 0
      rr(ctx, L, 990, bw, 56, 28)
      ctx.fillStyle = '#38bdf8'
      ctx.fill()
      ctx.save()
      rr(ctx, L, 990, bw, 56, 28)
      ctx.clip()
      ctx.fillStyle = '#5eead4'
      ctx.fillRect(L, 990, fw, 56)
      ctx.restore()
      text(ctx, tt('Film · {0} saat', Math.round(d.filmMin / 60)), L, 1110, 700, 36, '#5eead4')
      ctx.textAlign = 'right'
      text(ctx, tt('Dizi · {0} saat', Math.round(d.seriesMin / 60)), W - L, 1110, 700, 36, '#38bdf8')
      ctx.textAlign = 'left'
      // eğlenceli karşılaştırma
      const orbits = Math.round(d.totalMin / 92.7)
      rr(ctx, L, 1220, W - L * 2, 330, 36)
      ctx.fillStyle = 'rgba(255,255,255,0.07)'
      ctx.fill()
      text(ctx, tt('Bu sürede Uluslararası Uzay İstasyonu'), L + 50, 1310, 500, 36, 'rgba(255,255,255,0.75)', W - L * 2 - 100)
      text(ctx, tt('Dünya\'nın etrafında'), L + 50, 1360, 500, 36, 'rgba(255,255,255,0.75)')
      text(ctx, tt('{0} tur', orbits.toLocaleString(locale())), L + 50, 1470, 900, 100, '#ffffff', W - L * 2 - 100)
      text(ctx, tt('atardı.'), L + 50, 1520, 500, 36, 'rgba(255,255,255,0.75)')
      text(ctx, tt('{0} film · {1} bölüm', d.films, d.episodes), L, 1680, 700, 44, 'rgba(255,255,255,0.85)')
    },
  },
  {
    id: 'unvan',
    label: tt('Unvanın'),
    theme: T.purple,
    show: (d) => Boolean(d.persona.title),
    images: () => [],
    draw: (ctx, d) => {
      header(ctx, T.purple, d.year, tt('Bu yılın unvanı'))
      ctx.fillStyle = '#ffffff'
      font(ctx, 900, 150)
      let size = 150
      while (size > 80 && d.persona.title.split(' ').some((w) => ctx.measureText(w).width > W - L * 2)) {
        size -= 8
        font(ctx, 900, size)
      }
      const lines = wrap(ctx, d.persona.title, L, 520, W - L * 2, size * 1.05, 3)
      let y = 520 + (lines - 1) * size * 1.05 + 110
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      font(ctx, 500, 40)
      y += wrap(ctx, d.persona.why ? `${d.persona.why}.` : '', L, y, W - L * 2, 52, 3) * 52 + 60
      d.persona.badges.slice(0, 3).forEach((b) => {
        rr(ctx, L, y, W - L * 2, 170, 32)
        ctx.fillStyle = 'rgba(255,255,255,0.08)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(233,213,255,0.25)'
        ctx.lineWidth = 2
        ctx.stroke()
        text(ctx, b.title, L + 44, y + 75, 800, 50, '#ffffff', W - L * 2 - 88)
        text(ctx, b.why, L + 44, y + 130, 500, 32, 'rgba(255,255,255,0.6)', W - L * 2 - 88)
        y += 200
      })
    },
  },
  {
    id: 'favoriler',
    label: tt('Favorilerin'),
    theme: T.amber,
    show: (d) => d.top.length > 0,
    images: (d) => [...d.top.map((t) => t.poster), d.lowest?.poster ?? ''],
    draw: (ctx, d, img) => {
      header(ctx, T.amber, d.year, tt('Yılın favorilerin'))
      const f = d.top[0]
      const pw = 420
      const ph = 630
      picture(ctx, img.get(f.poster), L, 340, pw, ph, 28)
      rr(ctx, L + 20, 340 + ph - 90, 190, 70, 20)
      ctx.fillStyle = '#fbbf24'
      ctx.fill()
      starText(ctx, `${f.score?.toFixed(1)}`, L + 36, 340 + ph - 40, 900, 44, '#1c1002')
      text(ctx, '1', L + pw + 50, 470, 900, 160, T.amber.accent)
      ctx.fillStyle = '#ffffff'
      font(ctx, 800, 56)
      wrap(ctx, f.title, L + pw + 50, 580, W - L * 2 - pw - 50, 66, 4)
      // 2-5
      const rest = d.top.slice(1, 5)
      const gap = 20
      const sw = (W - L * 2 - gap * 3) / 4
      rest.forEach((t, i) => {
        const x = L + i * (sw + gap)
        picture(ctx, img.get(t.poster), x, 1030, sw, sw * 1.5, 18)
        text(ctx, `${i + 2}`, x + 14, 1030 + 56, 900, 48, '#ffffff')
        starText(ctx, `${t.score?.toFixed(1)}`, x, 1030 + sw * 1.5 + 44, 800, 32, '#fbbf24')
      })
      const y = 1030 + sw * 1.5 + 110
      if (d.avg !== null) {
        text(ctx, tt('Puan ortalaman {0} / 10', d.avg.toFixed(1)), L, y, 800, 46, '#ffffff', W - L * 2)
        text(ctx, d.judge, L, y + 55, 500, 36, T.amber.accent)
      }
      if (d.lowest && y + 330 < H - 100) {
        rr(ctx, L, y + 110, W - L * 2, 200, 28)
        ctx.fillStyle = 'rgba(244,63,94,0.14)'
        ctx.fill()
        picture(ctx, img.get(d.lowest.poster), L + 24, y + 128, 110, 164, 14)
        text(ctx, tt('Yılın hayal kırıklığı'), L + 160, y + 180, 600, 32, '#fda4af')
        text(ctx, d.lowest.title, L + 160, y + 235, 800, 44, '#ffffff', W - L * 2 - 330)
        ctx.textAlign = 'right'
        starText(ctx, `${d.lowest.score?.toFixed(1)}`, W - L - 30, y + 235, 900, 44, '#fb7185', true)
        ctx.textAlign = 'left'
      }
    },
  },
  {
    id: 'turler',
    label: tt('Türlerin'),
    theme: T.green,
    show: (d) => d.genres.length > 0,
    images: () => [],
    draw: (ctx, d) => {
      header(ctx, T.green, d.year, tt('En çok izlediğin türler'))
      d.genres.slice(0, 5).forEach((g, i) => {
        const y = 440 + i * 190
        text(ctx, String(i + 1), L, y + 40, 900, i === 0 ? 150 : 110, i === 0 ? T.green.accent : 'rgba(255,255,255,0.3)')
        text(ctx, g.label, L + 170, y, 800, i === 0 ? 76 : 60, '#ffffff', W - L * 2 - 170)
        text(ctx, tt('{0} yapım', g.count), L + 172, y + 55, 500, 34, 'rgba(255,255,255,0.55)')
      })
      if (d.countries[0]) {
        rr(ctx, L, 1450, W - L * 2, 230, 32)
        ctx.fillStyle = 'rgba(255,255,255,0.07)'
        ctx.fill()
        text(ctx, tt('En çok izlediğin ülke'), L + 44, 1530, 500, 34, 'rgba(255,255,255,0.6)')
        text(ctx, d.countries[0].label, L + 44, 1620, 900, 72, '#ffffff', W - L * 2 - 300)
        ctx.textAlign = 'right'
        text(ctx, tt('{0} yapım', d.countries[0].count), W - L - 44, 1620, 700, 40, T.green.accent)
        ctx.textAlign = 'left'
      }
    },
  },
  {
    id: 'maraton',
    label: tt('Maratonların'),
    theme: T.red,
    show: (d) => d.marathons.length > 0,
    images: (d) => d.marathons.slice(0, 3).flatMap((m) => m.posters.slice(0, 4)),
    draw: (ctx, d, img) => {
      header(ctx, T.red, d.year, tt('Maratonların'))
      d.marathons.slice(0, 3).forEach((m, i) => {
        const y = 380 + i * 460
        rr(ctx, L, y, W - L * 2, 420, 36)
        ctx.fillStyle = 'rgba(255,255,255,0.07)'
        ctx.fill()
        const ps = m.posters.slice(0, 4)
        ps.forEach((_, j) => {
          const k = ps.length - 1 - j // arkadakiler önce çizilsin
          picture(ctx, img.get(ps[k]), L + 40 + k * 70, y + 50, 210, 315, 18)
        })
        const tx = L + 40 + (ps.length - 1) * 70 + 250
        const tw = W - L - 40 - tx
        text(ctx, m.kind === 'seri' ? tt('SERİYİ TÜKETTİN') : tt('DİZİ MARATONU'), tx, y + 120, 800, 28, T.red.accent)
        ctx.fillStyle = '#ffffff'
        font(ctx, 900, 58)
        const n = wrap(ctx, m.name, tx, y + 195, tw, 64, 2)
        text(ctx, m.line, tx, y + 195 + n * 64 + 10, 600, 38, 'rgba(255,255,255,0.75)', tw)
      })
    },
  },
  {
    id: 'oyuncular',
    label: tt('Oyuncuların'),
    theme: T.pink,
    show: (d) => d.actors.length > 0,
    images: (d) => d.actors.slice(0, 5).map((a) => a.image ?? ''),
    draw: (ctx, d, img) => {
      header(ctx, T.pink, d.year, tt('En çok karşına çıkanlar'))
      const a = d.actors[0]
      picture(ctx, img.get(a.image ?? ''), L, 340, 400, 600, 28)
      text(ctx, '1', L + 450, 470, 900, 160, T.pink.accent)
      ctx.fillStyle = '#ffffff'
      font(ctx, 800, 60)
      const n = wrap(ctx, a.label, L + 450, 590, W - L * 2 - 450, 68, 3)
      text(ctx, tt('{0} yapımda', a.count), L + 452, 590 + n * 68 + 10, 500, 38, 'rgba(255,255,255,0.65)')
      d.actors.slice(1, 5).forEach((x, i) => {
        const y = 1010 + i * 190
        picture(ctx, img.get(x.image ?? ''), L, y, 120, 160, 16)
        text(ctx, String(i + 2), L + 160, y + 70, 900, 56, 'rgba(255,255,255,0.35)')
        text(ctx, x.label, L + 240, y + 70, 800, 50, '#ffffff', W - L * 2 - 240)
        text(ctx, tt('{0} yapım', x.count), L + 242, y + 122, 500, 32, 'rgba(255,255,255,0.55)')
      })
    },
  },
  {
    id: 'nostalji',
    label: tt('Nostalji radarı'),
    theme: T.sepia,
    show: (d) => d.decades.length > 0,
    images: (d) => [d.oldest?.poster ?? ''],
    draw: (ctx, d, img) => {
      header(ctx, T.sepia, d.year, tt('Nostalji radarı'))
      text(ctx, tt('İzlediklerinin çıkış yılları'), L, 330, 500, 36, 'rgba(255,255,255,0.6)')
      const items = d.decades.slice(-7).map((x) => ({ label: x.label, value: x.count }))
      hBars(ctx, items, L, 380, W - L * 2, 96, '#e9b872', 200)
      let y = 380 + items.length * 96 + 60
      const half = (W - L * 2 - 24) / 2
      ;[
        [`%${Math.round(d.newShare * 100)}`, tt('yeni ({0}–{1})', Number(d.year) - 1, d.year)],
        [`%${Math.round(d.classicShare * 100)}`, tt('20 yıldan eski')],
      ].forEach(([v, l], i) => {
        rr(ctx, L + i * (half + 24), y, half, 190, 28)
        ctx.fillStyle = 'rgba(255,255,255,0.07)'
        ctx.fill()
        text(ctx, v, L + i * (half + 24) + 36, y + 105, 900, 80, '#ffffff')
        text(ctx, l, L + i * (half + 24) + 38, y + 155, 500, 30, 'rgba(255,255,255,0.6)', half - 70)
      })
      y += 250
      if (d.oldest && y + 330 < H - 100) {
        picture(ctx, img.get(d.oldest.poster), L, y, 220, 330, 22)
        text(ctx, tt('En eski izlediğin'), L + 260, y + 70, 500, 34, 'rgba(255,255,255,0.6)')
        ctx.fillStyle = '#ffffff'
        font(ctx, 800, 56)
        const n = wrap(ctx, d.oldest.title, L + 260, y + 150, W - L * 2 - 260, 64, 2)
        text(ctx, String(d.oldest.year ?? ''), L + 260, y + 150 + n * 64 + 40, 900, 80, T.sepia.accent)
      }
    },
  },
  {
    id: 'zaman',
    label: tt('Zaman alışkanlıkların'),
    theme: T.indigo,
    show: (d) => d.months.some((m) => m > 0),
    images: () => [],
    draw: (ctx, d) => {
      header(ctx, T.indigo, d.year, tt('Zaman alışkanlıkların'))
      const bm = d.months.indexOf(Math.max(...d.months))
      text(ctx, tt('En yoğun ayın'), L, 380, 500, 36, 'rgba(255,255,255,0.6)')
      text(ctx, TR_MONTHS[bm], L, 480, 900, 96, '#ffffff')
      vBars(ctx, d.months, TR_MONTHS.map((m) => m.slice(0, 1)), L, 530, W - L * 2, 260, '#818cf8', bm)
      const bd = d.weekdays.indexOf(Math.max(...d.weekdays))
      text(ctx, tt('En çok izlediğin gün'), L, 940, 500, 36, 'rgba(255,255,255,0.6)')
      text(ctx, tt('{0} günleri', TR_DAYS[bd]), L, 1040, 900, 96, '#ffffff', W - L * 2)
      vBars(ctx, d.weekdays, TR_DAYS_SHORT, L, 1090, W - L * 2, 220, '#38bdf8', bd)
      rr(ctx, L, 1440, W - L * 2, 250, 32)
      ctx.fillStyle = 'rgba(255,255,255,0.07)'
      ctx.fill()
      text(ctx, tt('En uzun serin'), L + 44, 1515, 500, 34, 'rgba(255,255,255,0.6)')
      text(ctx, tt('{0} gün üst üste', d.streak.days), L + 44, 1610, 900, 80, '#ffffff', W - L * 2 - 88)
      if (d.streak.days > 1) {
        const f = (s: string) => fmtDate(null, Number(s.slice(5, 7)) - 1, Number(s.slice(8)))
        text(ctx, `${f(d.streak.start)} – ${f(d.streak.end)}`, L + 46, 1660, 500, 30, T.indigo.accent)
      }
    },
  },
]

async function drawCard(card: CardDef, d: StoryData, n: number, total: number): Promise<Blob> {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const srcs = [...new Set(card.images(d).filter(Boolean))]
  const [logo, loaded] = await Promise.all([whiteLogo(), Promise.all(srcs.map(loadImage)), fontReady(), document.fonts.load('400 58px Anton', 'FLASHBACK').catch(() => null)])
  const img: Imgs = new Map(srcs.map((s, i) => [s, loaded[i]]))
  ctx.textBaseline = 'alphabetic'
  background(ctx, card.theme)
  card.draw(ctx, d, img)
  footer(ctx, n, total, logo)
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
  if (!blob) throw new Error(tt('Kart oluşturulamadı.'))
  return blob
}

// ---- görüntüleyici -----------------------------------------------------------------------------

// Bir kartın ekranda kalma süresi (kendiliğinden ilerlerken)
const STORY_MS = 6000

export default function FlashbackStory({ data, onClose }: { data: StoryData; onClose: () => void }) {
  const { notify } = useToast()
  const cards = CARDS.filter((c) => c.show(data))
  const [urls, setUrls] = useState<(string | null)[]>(() => cards.map(() => null))
  const [i, setI] = useState(0)
  const [busy, setBusy] = useState(false)
  // v1.24 (F5): kartlar hikâye gibi kendiliğinden ilerler. Basılı tutunca durur, sağ/sol dokunuş ileri/geri.
  const [paused, setPaused] = useState(false)
  const [held, setHeld] = useState(false)
  const [progress, setProgress] = useState(0)
  const [ended, setEnded] = useState(false)
  const elapsed = useRef(0)
  const downAt = useRef(0)
  // "Hareketi azalt" açıksa: kartlar yine kendiliğinden ilerler ama daha yavaş ve kayarak gelmeden
  const still = useReducedMotion()
  const storyMs = still ? STORY_MS * 1.5 : STORY_MS

  useEffect(() => {
    let alive = true
    const made: string[] = []
    ;(async () => {
      for (let k = 0; k < cards.length; k++) {
        try {
          const b = await drawCard(cards[k], data, k + 1, cards.length)
          if (!alive) return
          const u = URL.createObjectURL(b)
          made.push(u)
          setUrls((prev) => prev.map((x, j) => (j === k ? u : x)))
        } catch {
          /* bu kart çizilemedi — atla */
        }
      }
    })()
    return () => {
      alive = false
      made.forEach((u) => URL.revokeObjectURL(u))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const goTo = useCallback(
    (k: number) => {
      const n = Math.min(cards.length - 1, Math.max(0, k))
      elapsed.current = 0
      setProgress(0)
      setEnded(false)
      setI(n)
    },
    [cards.length],
  )
  const go = useCallback((dir: number) => setI((x) => {
    const n = Math.min(cards.length - 1, Math.max(0, x + dir))
    elapsed.current = 0
    setProgress(0)
    setEnded(false)
    return n
  }), [cards.length])

  // İlerleme: kart hazırsa ve duraklatılmamışsa süre akar; bitince sonrakine, sonuncuda durur
  const running = !paused && !held && !ended && Boolean(urls[i])
  useEffect(() => {
    if (!running) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      elapsed.current += now - last
      last = now
      const p = Math.min(1, elapsed.current / storyMs)
      setProgress(p)
      if (p >= 1) {
        if (i < cards.length - 1) go(1)
        else setEnded(true)
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [running, i, cards.length, go, storyMs])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === ' ') {
        e.preventDefault()
        setPaused((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, go])

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  useEscape(true, onClose)

  // v1.28 (A12): telefonda <a download> çalışmıyordu (yine de "indirildi" deniyordu) — ortak yardımcı telefonda paylaş
  // menüsünü açar (hepsi tek seferde), PC'de İndirilenler'e indirir. "İndirildi" sadece PC'de gerçekten inince.
  const fileOf = (k: number) => `ARGUS Flashback ${data.year} - ${k + 1} ${cards[k].label}.png`
  async function saveCards(ks: number[]) {
    const files: ImageFile[] = []
    for (const k of ks) {
      const u = urls[k]
      if (!u) continue
      try {
        files.push({ blob: await (await fetch(u)).blob(), name: fileOf(k) })
      } catch {
        /* bu kart alınamadı — atla */
      }
    }
    if (!files.length) return
    setBusy(true)
    const r = await saveOrShareImages(files, `ARGUS Flashback ${data.year}`)
    setBusy(false)
    if (r === 'saved') notify(files.length > 1 ? tt('{0} kart indirildi — İndirilenler klasörüne bakabilirsin.', files.length) : tt('Kart indirildi — İndirilenler klasörüne bakabilirsin.'))
    else if (r === 'failed') notify(tt('Kartlar paylaşılamadı.'), 'danger')
  }
  const save = (k: number) => void saveCards([k])
  const saveAll = () => void saveCards(cards.map((_, k) => k))

  const ready = urls.every(Boolean)

  return createPortal(
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Flashback" className="fixed inset-0 z-[70] bg-black/92 overflow-y-auto py-5 px-4" onClick={onClose}>
      <div className="mx-auto w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-2 gap-2">
          <p className="text-neutral-100 font-semibold min-w-0 truncate">
            {cards[i].label} <span className="text-neutral-500 font-normal text-sm">· {i + 1}/{cards.length}</span>
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => (ended ? goTo(0) : setPaused((p) => !p))}
              aria-label={ended ? tt('Bir daha oynat') : paused ? tt('Oynat') : tt('Durdur')}
              title={ended ? tt('Bir daha oynat') : paused ? tt('Oynat') : tt('Durdur (Boşluk)')}
              className="h-9 w-9 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-sm"
            >
              <Icon name={ended ? 'refresh' : paused ? 'play' : 'pause'} className="h-4 w-4 mx-auto" />
            </button>
            <button onClick={onClose} aria-label={tt('Kapat')} className="h-9 w-9 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300">
              <Icon name="close" className="h-4 w-4 mx-auto" />
            </button>
          </div>
        </div>
        {/* hikâye çubukları: geçilenler dolu, şu anki dolmakta */}
        <div className="flex gap-1 mb-2">
          {cards.map((c, k) => (
            <button key={c.id} onClick={() => goTo(k)} aria-label={c.label} className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
              <span className="block h-full bg-white" style={{ width: `${k < i ? 100 : k === i ? progress * 100 : 0}%` }} />
            </button>
          ))}
        </div>
        <div
          className="relative aspect-[9/16] rounded-2xl overflow-hidden border border-neutral-800 bg-neutral-900 flex items-center justify-center select-none cursor-pointer"
          onPointerDown={() => {
            downAt.current = Date.now()
            setHeld(true)
          }}
          onPointerLeave={() => setHeld(false)}
          onPointerUp={(e) => {
            setHeld(false)
            // Kısa dokunuş: sol üçte bir geri, gerisi ileri; uzun basış sadece durdurur
            if (Date.now() - downAt.current > 280) return
            const r = e.currentTarget.getBoundingClientRect()
            if (e.clientX - r.left < r.width / 3) go(-1)
            else if (i < cards.length - 1) go(1)
            else setEnded(true)
          }}
        >
          {urls[i] ? (
            <img key={i} src={urls[i]!} alt={cards[i].label} draggable={false} className="h-full w-full object-contain" style={still ? undefined : { animation: 'fb-card-in .7s ease-out' }} />
          ) : (
            <span className="text-sm text-neutral-500">{tt('Hazırlanıyor…')}</span>
          )}
          {(paused || held) && !ended && urls[i] && <span className="absolute top-3 right-3 text-[11px] font-semibold rounded-full bg-black/60 text-white px-2.5 py-1">{tt('Durdu')}</span>}
          {ended && (
            <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/90 to-transparent flex flex-col gap-2" onPointerUp={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
              <button onClick={saveAll} disabled={!ready || busy} style={primaryButtonStyle} className={`text-sm px-3 py-2.5 rounded-lg ${PRIMARY_BUTTON} disabled:opacity-50`}>
                <span className="inline-flex items-center justify-center gap-1.5">
                  <Icon name={SHARES_INSTEAD ? 'share' : 'download'} className="h-4 w-4" />
                  {busy ? tt('Hazırlanıyor…') : SHARES_INSTEAD ? tt('Hepsini paylaş ({0})', cards.length) : tt('Hepsini indir ({0})', cards.length)}
                </span>
              </button>
              <button onClick={() => goTo(0)} className="text-sm px-3 py-2 rounded-lg border border-white/30 text-white hover:border-white/60 inline-flex items-center justify-center gap-1.5">
                <Icon name="refresh" className="h-4 w-4" />
                {tt('Bir daha oynat')}
              </button>
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={() => save(i)} disabled={!urls[i]} style={primaryButtonStyle} className={`text-sm px-3 py-2.5 rounded-lg ${PRIMARY_BUTTON} disabled:opacity-50`}>
            <span className="inline-flex items-center justify-center gap-1.5">
              <Icon name={SHARES_INSTEAD ? 'share' : 'download'} className="h-4 w-4" />
              {SHARES_INSTEAD ? tt('Bu kartı paylaş') : tt('Bu kartı indir')}
            </span>
          </button>
          <button onClick={saveAll} disabled={!ready || busy} className="text-sm px-3 py-2.5 rounded-lg border border-neutral-700 text-neutral-200 hover:border-neutral-500 disabled:opacity-50 inline-flex items-center justify-center gap-1.5">
            <Icon name={SHARES_INSTEAD ? 'share' : 'download'} className="h-4 w-4" />
            {busy ? tt('Hazırlanıyor…') : !ready ? tt('Hazırlanıyor…') : SHARES_INSTEAD ? tt('Hepsini paylaş ({0})', cards.length) : tt('Hepsini indir ({0})', cards.length)}
          </button>
        </div>
        <p className="text-[11px] text-neutral-500 text-center mt-2">{tt('Kartlar kendiliğinden ilerler. Basılı tutunca durur; sağa dokununca ileri, sola dokununca geri. 1080 × 1920, hikâyelere tam oturur.')}</p>
      </div>
    </div>,
    document.body,
  )
}
