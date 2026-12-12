// v1.28 (A12): görsel kartları (Paylaş kartı, Flashback hikâye kartları, Koleksiyon görseli) kaydetme / gönderme.
// PC'de <a download> ile İndirilenler'e iner. Telefonda (Android WebView) <a download> hiçbir şey yapmıyordu ama ekranda
// "İndirilenler klasörüne kaydedildi" yazıyordu — artık telefonda Android'in paylaş menüsü açılır (Galeri'ye kaydet,
// WhatsApp, Instagram…). Önce tarayıcının kendi paylaşımı (navigator.share, dosyalı) denenir; WebView'da genelde yok,
// o zaman ArgusNative.shareImage (Java: ArgusPlugin.shareImage, önbellek klasörü + FileProvider).
import { ArgusNative } from './native'
import { MOBILE } from './ui'

export type ImageFile = { blob: Blob; name: string }
// saved: PC'de İndirilenler'e indi · shared: paylaş menüsü açıldı / gönderildi · cancelled: kullanıcı vazgeçti · failed
export type SaveResult = 'saved' | 'shared' | 'cancelled' | 'failed'

const safeName = (n: string) => n.replace(/[\\/:*?"<>|]/g, '').trim() || 'ARGUS.png'

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => {
      const s = String(r.result || '')
      resolve(s.slice(s.indexOf(',') + 1))
    }
    r.onerror = () => reject(r.error)
    r.readAsDataURL(b)
  })
}

function downloadOne(f: ImageFile) {
  const url = URL.createObjectURL(f.blob)
  const a = document.createElement('a')
  a.href = url
  a.download = safeName(f.name)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

async function webShare(files: ImageFile[], title?: string): Promise<SaveResult | null> {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return null
  const list = files.map((f) => new File([f.blob], safeName(f.name), { type: f.blob.type || 'image/png' }))
  try {
    if (!navigator.canShare({ files: list })) return null
  } catch {
    return null
  }
  try {
    await navigator.share({ files: list, title })
    return 'shared'
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : null
  }
}

// Telefonda paylaş menüsü, PC'de indirme. Birden çok dosya telefonda tek bir paylaşımda gider.
export async function saveOrShareImages(files: ImageFile[], title?: string): Promise<SaveResult> {
  if (!files.length) return 'failed'
  if (!MOBILE) {
    for (let k = 0; k < files.length; k++) {
      if (k) await new Promise((r) => setTimeout(r, 350))
      downloadOne(files[k])
    }
    return 'saved'
  }
  const web = await webShare(files, title)
  if (web) return web
  try {
    const payload = await Promise.all(files.map(async (f) => ({ name: safeName(f.name), data: await blobToBase64(f.blob) })))
    await ArgusNative.shareImage({ files: payload, title: title || '' })
    return 'shared'
  } catch {
    return 'failed'
  }
}

export const saveOrShareImage = (blob: Blob, name: string, title?: string) => saveOrShareImages([{ blob, name }], title)

// Düğme yazıları için: telefonda "Paylaş", PC'de "İndir"
export const SHARES_INSTEAD = MOBILE
