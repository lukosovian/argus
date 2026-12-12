import { useEffect, useState } from 'react'
import { useProfiles } from '../../hooks/useProfiles'
import { useToast } from '../../hooks/useToast'
import { api } from '../../lib/api'
import { PRIMARY_BUTTON, SECONDARY_BUTTON, primaryButtonStyle } from '../../lib/theme'
import { tt } from '../../lib/i18n'
import { LineSkeleton } from '../Skeleton'

// "API" sekmesi — TMDB API anahtarını profil başına burada saklıyoruz (bkz. server/index.js'teki
// /api-key uçları). Bu anahtar, bir kaydın 🔄 (TMDB'den doldur) butonuna basıldığında ya da
// arşivdeki "Genel Güncelleme" ile kullanılır: film/dizi bilgisi (poster, banner, ülke,
// yönetmen, sinopsis, oyuncular, süre, yaş sınırı, fragman, dizilerde sezon/bölüm) TMDB'den
// otomatik çekilip doldurulur. Artık herkes kendi anahtarını girmek zorunda — uygulama artık
// tek bir kişiye gömülü bir anahtarla çalışmıyor (bkz. server/index.js'teki göç notu).
export default function ApiPanel() {
  const { activeProfileId } = useProfiles()
  const { notify } = useToast()
  const [loading, setLoading] = useState(true)
  const [key, setKey] = useState('')
  const [saved, setSaved] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!activeProfileId) return
    setLoading(true)
    api
      .getApiKey()
      .then(({ tmdbApiKey }) => {
        setKey(tmdbApiKey)
        setSaved(tmdbApiKey)
      })
      // v1.28: okunamazsa sessiz kalmasın (eskiden yakalanmıyordu)
      .catch((e) => notify(e instanceof Error ? e.message : tt('API anahtarı okunamadı.'), 'danger'))
      .finally(() => setLoading(false))
  }, [activeProfileId, notify])

  // v1.28: "Dene" — kayıtlı anahtarla TMDB'den küçük bir şey (tür listesi) istenir; gelirse anahtar çalışıyor.
  const [testing, setTesting] = useState(false)
  async function handleTest() {
    setTesting(true)
    try {
      const r = await api.getTmdbGenres('movie')
      if (r.needsApiKey) notify(tt('Kayıtlı bir anahtar yok.'), 'danger')
      else if (r.genres.length > 0) notify(tt('Anahtar çalışıyor, TMDB bağlantısı tamam.'), 'success')
      else notify(tt('TMDB bu anahtarı kabul etmedi ya da TMDB\'ye ulaşılamadı. Anahtarı kontrol edip tekrar dene.'), 'danger')
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Denenemedi.'), 'danger')
    } finally {
      setTesting(false)
    }
  }

  async function handleSave() {
    setBusy(true)
    try {
      await api.saveApiKey(key.trim())
      setSaved(key.trim())
      notify(key.trim() ? tt('API anahtarı kaydedildi.') : tt('API anahtarı kaldırıldı.'), 'success')
    } catch (e) {
      // Kaydedilemezse sessiz kalmasın (kullanıcı kaydedildi sanıyordu)
      notify(e instanceof Error ? e.message : tt('Kaydedilemedi.'), 'danger')
    } finally {
      setBusy(false)
    }
  }

  const dirty = key.trim() !== saved

  // Anahtar ekranda açıkça durmasın — varsayılan gizli, göz simgesiyle görülebilir.
  const [reveal, setReveal] = useState(false)

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-neutral-400 flex-1 min-w-[16rem]">
          {tt('Bir kaydı TMDB\'den otomatik doldurmak (poster, oyuncular, yönetmen, süre gibi bilgileri kendisi getirmek) için kendi ücretsiz TMDB anahtarını gir. Girmezsen ARGUS\'un geri kalanı normal çalışır, sadece otomatik doldurma kullanılamaz.')}
        </p>
        {!loading && (
          <span
            className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-medium rounded-full px-3 py-1 border ${
              saved ? 'text-emerald-400 bg-emerald-400/10 border-emerald-400/25' : 'text-amber-400 bg-amber-400/10 border-amber-400/25'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${saved ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {saved ? tt('Bağlı') : tt('Anahtar yok')}
          </span>
        )}
      </div>

      <div className="rounded-2xl border border-neutral-800 bg-neutral-900/50 p-5">
        <label className="block text-sm font-medium text-neutral-200 mb-2">{tt('TMDB API Anahtarı')}</label>
        {loading ? (
          <LineSkeleton lines={2} />
        ) : (
          <>
            <div className="relative">
              <input
                value={key}
                onChange={(e) => setKey(e.target.value)}
                type={reveal ? 'text' : 'password'}
                placeholder={tt('TMDB API anahtarını buraya yapıştır')}
                className="w-full rounded-lg bg-neutral-800 border border-neutral-700 pl-3 pr-20 py-2.5 text-neutral-100 outline-none focus:border-[#00c0fa]/60 text-sm font-mono"
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => setReveal((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-neutral-400 hover:text-neutral-50 px-2 py-1 rounded-lg hover:bg-neutral-700 transition"
              >
                {reveal ? tt('Gizle') : tt('Göster')}
              </button>
            </div>
            <p className="text-xs text-neutral-500 mt-1.5 mb-4">{tt('Bu anahtar sadece bu bilgisayarda, bu profil için saklanır.')}</p>
            <button
              onClick={handleSave}
              disabled={!dirty || busy}
              style={primaryButtonStyle}
              className={`text-sm px-4 py-2 rounded-lg ${PRIMARY_BUTTON}`}
            >
              {busy ? tt('Kaydediliyor...') : tt('Kaydet')}
            </button>
            {saved && (
              <button
                onClick={handleTest}
                disabled={dirty || testing}
                title={dirty ? tt('Önce kaydet') : tt('Kayıtlı anahtarı TMDB\'de dene')}
                className={`ml-2 text-sm px-4 py-2 rounded-lg ${SECONDARY_BUTTON}`}
              >
                {testing ? tt('Deneniyor...') : tt('Dene')}
              </button>
            )}
          </>
        )}
      </div>

      <div className="rounded-2xl border border-neutral-800 bg-neutral-900/50 p-5">
        <p className="text-sm font-medium text-neutral-200 mb-3">{tt('Anahtar nasıl alınır?')}</p>
        <ol className="space-y-2.5">
          {[
            <>
              <a href="https://www.themoviedb.org/signup" target="_blank" rel="noreferrer" className="text-[#00c0fa] hover:underline">
                {tt('themoviedb.org')}
              </a>{' '}
              {tt('adresinde ücretsiz bir hesap aç.')}
            </>,
            <>{tt('Hesap Ayarları › API sekmesine git, "API Anahtarı İste"ye bas (kişisel kullanım seçilebilir).')}</>,
            <>
              {tt('TMDB kısa bir başvuru formu doldurtur: uygulama adına "ARGUS", kullanım amacına "kişisel film/dizi arşivi" yazabilirsin, web sitesi istenirse "localhost" yeterli. Başvuru genelde hemen onaylanır.')}
            </>,
            <>{tt('Sana verilen "API Anahtarı (v3 auth)" değerini kopyalayıp yukarıdaki kutuya yapıştır ve Kaydet\'e bas.')}</>,
          ].map((t, i) => (
            <li key={i} className="flex gap-3 text-sm text-neutral-400">
              <span className="h-5 w-5 shrink-0 rounded-full bg-[#00c0fa]/15 text-[#00c0fa] text-[11px] font-bold flex items-center justify-center mt-px">
                {i + 1}
              </span>
              <span>{t}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
