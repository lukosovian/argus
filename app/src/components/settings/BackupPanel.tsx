import { useCallback, useEffect, useState } from 'react'
import { api, type BackupInfo } from '../../lib/api'
import { useToast } from '../../hooks/useToast'
import { PRIMARY_BUTTON, primaryButtonStyle } from '../../lib/theme'
import { SettingsSection, choiceClass } from './SettingsUi'
import { tt, ttx, fmtDate, locale } from '../../lib/i18n'
import { LineSkeleton } from '../Skeleton'
import RecoveryCard from './RecoveryCard'
import StorageCare, { fmtBytes } from './StorageCare'
import Icon from '../Icon'
import Select from '../Select'
import LoadError from '../LoadError'

// Yedekleme (bkz. server/backup.js): seçilen klasöre veri + görseller. OneDrive / Google Drive klasörü
// seçilirse yedek kendiliğinden buluta da gider. İş arka planda sürer, burada ilerlemesi görünür.
function fmtSnap(name: string): string {
  const m = name.match(/^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})$/)
  if (!m) return name
  return `${fmtDate(Number(m[1]), Number(m[2]) - 1, Number(m[3]))}, ${m[4]}:${m[5]}`
}
// Kilit simgesi ("Silinmesin" düğmesi) — v1.28 (H2): çizgi yerine uygulamanın dolgulu kilit ikonları
function LockIcon({ open }: { open?: boolean }) {
  return <Icon name={open ? 'unlock' : 'lock'} className="h-3.5 w-3.5" />
}
function fmtTime(ms: number): string {
  return new Date(ms).toLocaleString(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
}

export default function BackupPanel() {
  const { notify, confirm } = useToast()
  const [info, setInfo] = useState<BackupInfo | null>(null)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  // Yedekten dönüşten sonra ARGUS yeniden başlarken: eski sunucunun kimliği (yenisi gelince sayfa yenilenir)
  const [restarting, setRestarting] = useState<string | null>(null)

  // v1.28 (H7): yedek bilgisi gelmeyince sonsuza kadar iskelet dönüyordu — artık "Yüklenemedi · Tekrar dene"
  const [failed, setFailed] = useState(false)
  const load = useCallback(
    () =>
      api
        .getBackup()
        .then((i) => {
          setInfo(i)
          setFailed(false)
        })
        .catch(() => setFailed(true)),
    [],
  )
  useEffect(() => {
    if (restarting === null) return
    const started = Date.now()
    const id = setInterval(async () => {
      const next = await api.getBackup().catch(() => null)
      // Yeni sunucu cevap verdi (kimliği değişti) ya da 2 dakika geçti: sayfa yenilensin
      if ((next && next.bootId && next.bootId !== restarting) || Date.now() - started > 120_000) {
        clearInterval(id)
        window.location.reload()
      }
    }, 1500)
    return () => clearInterval(id)
  }, [restarting])
  useEffect(() => {
    load()
  }, [load])
  // İş sürerken saniyede bir ilerlemeyi sor; bitince sonucu bildir.
  const running = Boolean(info?.job?.running)
  useEffect(() => {
    if (!running) return
    const id = setInterval(async () => {
      const next = await api.getBackup().catch(() => null)
      if (!next) return
      setInfo(next)
      if (next.job && !next.job.running) {
        if (next.job.error) notify(next.job.error, 'danger')
        else if (next.job.kind === 'restore') {
          // v1.26 (H6): dönüş bitince ARGUS kendini yeniden başlatıyor — yeni sunucu ayağa kalkınca sayfa yenilenir
          const restarting = Boolean((next.job.result as { restarting?: boolean } | null)?.restarting)
          if (restarting) {
            notify(tt('Yedek geri yüklendi. ARGUS yeniden başlatılıyor, birkaç saniye sürer…'))
            setRestarting(next.bootId ?? '')
          } else {
            notify(tt('Yedek geri yüklendi, sayfa yenileniyor...'))
            setTimeout(() => window.location.reload(), 1200)
          }
        } else {
          const r = next.job.result as { mediaCopied?: number } | null
          notify(tt('Yedek alındı{0}.', r?.mediaCopied ? tt(' — {0} yeni görsel kopyalandı', r.mediaCopied) : ''), 'success')
        }
      }
    }, 1000)
    return () => clearInterval(id)
  }, [running, notify])

  async function save(patch: { target?: string; auto?: 'off' | 'daily' | 'weekly'; keep?: number; retention?: 'count' | 'tiered' }) {
    setBusy(true)
    try {
      await api.saveBackupSettings(patch)
      await load()
      if (patch.target !== undefined) notify(tt('Yedek klasörü kaydedildi.'))
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Kaydedilemedi.'), 'danger')
    } finally {
      setBusy(false)
    }
  }

  async function runNow() {
    try {
      await api.runBackup()
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Yedek başlatılamadı.'), 'danger')
    }
  }

  // Masaüstü uygulamasında Windows'un klasör seçme penceresi (tarayıcıda bu düğme görünmez)
  const pickFolder = typeof window !== 'undefined' ? window.argusApp?.pickFolder : undefined
  async function chooseFolder() {
    if (!pickFolder) return
    try {
      const dir = await pickFolder(info?.settings.target || undefined)
      if (dir) await save({ target: dir })
    } catch {
      notify(tt('Klasör seçme penceresi açılamadı.'), 'danger')
    }
  }

  async function toggleLock(name: string, locked: boolean) {
    try {
      await api.lockBackup(name, locked)
      await load()
      notify(locked ? tt('Bu yedek artık silinmeyecek.') : tt('Kilit kaldırıldı; bu yedek de sırası gelince silinebilir.'))
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Kaydedilemedi.'), 'danger')
    }
  }

  async function restore(name: string) {
    // v1.28 (P1): ortada açılan, kendiliğinden kapanmayan onay penceresi — kayıt farkı biliniyorsa yazıyor
    const d = info?.details?.[name]
    const cur = info?.current ?? null
    const diff = d && d.records != null && cur ? d.records - cur.records : null
    const details: string[] = [tt('Yedek: {0}', fmtSnap(name))]
    if (d && d.records != null) details.push(tt('{0} profil · {1} kayıt', d.profiles ?? 0, d.records.toLocaleString(locale())))
    if (diff !== null)
      details.push(
        diff === 0
          ? tt('Şu ankiyle aynı sayıda kayıt')
          : diff < 0
            ? tt('Şu ankinden {0} kayıt AZ — geri yüklersen bunlar arşivden çıkar', (-diff).toLocaleString(locale()))
            : tt('Şu ankinden {0} kayıt fazla', diff.toLocaleString(locale())),
      )
    details.push(tt('Şu anki verin silinmez, ARGUS klasöründe "data_geri_yukleme_oncesi" adıyla kenara alınır.'))
    const ok = await confirm({
      modal: true,
      title: tt('Yedekten geri yüklensin mi?'),
      message: tt('Arşivlerin, ayarların ve geçmişin bu yedeğin alındığı ana döner.'),
      details,
      confirmLabel: tt('Geri yükle'),
      tone: diff !== null && diff < 0 ? 'danger' : 'info',
    })
    if (!ok) return
    try {
      await api.restoreBackup(name)
      await load()
    } catch (e) {
      notify(e instanceof Error ? e.message : tt('Geri yüklenemedi.'), 'danger')
    }
  }

  if (!info) return failed ? <LoadError onRetry={() => void load()} message={tt('Yedek bilgileri yüklenemedi.')} /> : <LineSkeleton lines={4} />
  const s = info.settings
  const job = info.job
  const pct = job && job.total ? Math.round((job.done / job.total) * 100) : 0
  const retention = s.retention ?? 'count'
  const cur = info.current ?? null

  return (
    <div className="space-y-4">
      {restarting !== null && (
        <div className="flex items-center gap-3 rounded-xl border border-[#00c0fa]/30 bg-[#00c0fa]/[0.06] px-4 py-3">
          <span className="h-4 w-4 shrink-0 rounded-full border-2 border-[#00c0fa] border-t-transparent animate-spin" />
          <p className="text-sm text-neutral-200">{tt('Yedek geri yüklendi. ARGUS yeniden başlatılıyor — hazır olunca sayfa kendiliğinden yenilenecek.')}</p>
        </div>
      )}
      <RecoveryCard />
      <SettingsSection
        title={tt('Yedeklerin konacağı klasör')}
        description={tt('OneDrive ya da Google Drive klasörünü seçersen yedeklerin kendiliğinden buluta da gider; bilgisayarına bir şey olsa bile kaybolmaz.')}
      >
        <div className="space-y-3">
          {s.target ? (
            <p className="text-sm text-neutral-200 break-all">
              <span className="text-neutral-500">{tt('Şu an:')}{' '}</span>
              {s.target}
              {!info.targetExists && <span className="text-amber-400">{' '}{tt('— bu klasör şu an bulunamıyor')}</span>}
            </p>
          ) : (
            <p className="text-sm text-amber-400">{tt('Henüz bir klasör seçilmedi.')}</p>
          )}
          {info.suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {info.suggestions.map((sg) => (
                <button
                  key={sg.path}
                  disabled={busy}
                  onClick={() => save({ target: sg.path })}
                  className={`text-left text-xs rounded-lg border px-3 py-2 transition ${choiceClass(s.target === sg.path)}`}
                >
                  <span className="block font-medium">{sg.label}</span>
                  <span className="block text-[11px] text-neutral-500 break-all">{sg.path}</span>
                </button>
              ))}
            </div>
          )}
          {pickFolder && (
            <button
              disabled={busy}
              onClick={chooseFolder}
              className="text-sm rounded-lg border border-neutral-700 text-neutral-200 hover:border-neutral-500 px-3 py-2 disabled:opacity-40"
            >
              {tt('Klasör seç…')}
            </button>
          )}
          <div className="flex gap-2">
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder={tt('Başka bir klasör: ör. D:\\Yedeklerim (Gezgin\'de adres çubuğundan kopyalayıp yapıştır)')}
              className="flex-1 min-w-0 rounded-lg bg-neutral-800 border border-neutral-700 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-500"
            />
            <button
              disabled={busy || !custom.trim()}
              onClick={() => save({ target: custom.trim() }).then(() => setCustom(''))}
              className="shrink-0 text-sm rounded-lg border border-neutral-700 text-neutral-200 hover:border-neutral-500 px-3 disabled:opacity-40"
            >
              {tt('Kaydet')}
            </button>
          </div>
          <p className="text-[11px] text-neutral-600">{tt('Yedekler seçtiğin klasörün içinde "ARGUS Yedek" adlı bir klasöre konur.')}</p>
        </div>
      </SettingsSection>

      <SettingsSection title={tt('Yedek al')} description={tt('Önce arşivlerin, ayarların ve geçmişin (birkaç saniye), sonra görseller kopyalanır. Görsellerde sadece yeniler kopyalandığı için sadece ilk yedek uzun sürer.')}>
        <div className="space-y-3">
          {job?.running ? (
            <div>
              <div className="flex items-baseline justify-between text-xs mb-1.5">
                <span className="text-neutral-300">
                  {job.kind === 'restore' ? tt('Geri yükleniyor') : tt('Yedek alınıyor')} ·{' '}
                  {job.phase === 'veri' ? tt('arşivler ve ayarlar') : job.phase === 'medya' ? tt('görseller') : tt('hazırlanıyor')}
                </span>
                <span className="text-neutral-500 tabular-nums">
                  {job.done}/{job.total} · %{pct}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-[#00c0fa] to-[#015eea] transition-all" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-[11px] text-neutral-500 mt-1.5">{tt('Bu sırada ARGUS\'u kullanmaya devam edebilirsin, iş arka planda sürüyor.')}</p>
            </div>
          ) : (
            <button
              onClick={runNow}
              disabled={!s.target || !info.targetExists}
              style={primaryButtonStyle}
              className={`text-sm px-4 py-2 rounded-lg ${PRIMARY_BUTTON} disabled:opacity-40`}
            >
              {tt('Şimdi yedek al')}
            </button>
          )}
          <p className="text-xs text-neutral-500">
            {s.lastAt ? <>{tt('Son yedek:')}{' '}<span className="text-neutral-300">{fmtTime(s.lastAt)}</span></> : tt('Henüz yedek alınmadı.')}
            {s.lastError && <span className="text-rose-400">{' '}{ttx('· Son denemede hata: {0}', s.lastError)}</span>}
          </p>
          <div>
            <p className="text-xs text-neutral-400 mb-1.5">{tt('Otomatik yedek (ARGUS açıkken)')}</p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['off', tt('Kapalı')],
                  ['daily', tt('Her gün')],
                  ['weekly', tt('Her hafta')],
                ] as const
              ).map(([v, label]) => (
                <button key={v} disabled={busy} onClick={() => save({ auto: v })} className={`text-xs rounded-full border px-3.5 py-1.5 transition ${choiceClass(s.auto === v)}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-neutral-400 mb-1.5">{tt('Eski yedekler')}</p>
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => save({ retention: 'count' })} className={`text-xs rounded-full border px-3.5 py-1.5 transition ${choiceClass(retention === 'count')}`}>
                {tt('Son birkaç yedek kalsın')}
              </button>
              <button disabled={busy} onClick={() => save({ retention: 'tiered' })} className={`text-xs rounded-full border px-3.5 py-1.5 transition ${choiceClass(retention === 'tiered')}`}>
                {tt('Kademeli')}
              </button>
            </div>
            {retention === 'tiered' && (
              <p className="text-[11px] text-neutral-500 mt-1.5">
                {tt('Son 7 günden her gün bir, ondan önceki 4 haftadan her hafta bir, ondan önceki 12 aydan her ay bir yedek kalır; gerisi silinir. Böylece hem yakın hem eski bir yedeğin olur.')}
              </p>
            )}
          </div>
          {retention === 'count' && (
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            {tt('Kaç yedek saklansın')}
            {/* v1.28 (P7): tarayıcının açılır listesi yerine uygulamanın kendi Select'i */}
            <Select
              value={String(s.keep)}
              onChange={(v) => save({ keep: Number(v) })}
              className="w-20"
              aria-label={tt('Kaç yedek saklansın')}
              options={[3, 5, 10, 20, 30].map((n) => ({ value: String(n), label: String(n) }))}
            />
            <span className="text-neutral-600">{tt('(eskiler silinir; görseller tek kopya tutulur)')}</span>
          </div>
          )}
          <p className="text-[11px] text-neutral-600">{tt('"Silinmesin" diye işaretlediğin yedekler hiçbir zaman silinmez ve bu sayıya katılmaz.')}</p>
        </div>
      </SettingsSection>

      <SettingsSection title={tt('Yedekten geri yükle')} description={tt('Bir yedeği seçersen arşivlerin, ayarların ve geçmişin o ana döner; eksik görseller de yedekten geri gelir.')}>
        {info.snapshots.length === 0 ? (
          <p className="text-sm text-neutral-500">{tt('Bu klasörde henüz yedek yok.')}</p>
        ) : (
          <ul className="space-y-1.5">
            {info.snapshots.map((n, i) => {
              const d = info.details?.[n]
              // Şu anki veriye göre kayıt farkı — yanlış yedeğe dönmeden önce "bunda daha az kayıt var" görülsün
              const diff = d && d.records != null && cur ? d.records - cur.records : null
              return (
                <li key={n} className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm text-neutral-200">
                      {fmtSnap(n)}
                      {i === 0 && <span className="ml-2 text-[11px] text-emerald-400">{tt('en yeni')}</span>}
                      {d?.label === 'guncelleme' && <span className="ml-2 text-[11px] text-sky-400">{tt('Güncelleme öncesi')}</span>}
                    </p>
                    <p className="text-[11px] text-neutral-500">
                      {d && d.records != null ? (
                        <>
                          {tt('{0} profil · {1} kayıt', d.profiles ?? 0, d.records.toLocaleString(locale()))}
                          {d.bytes != null && <> · {fmtBytes(d.bytes)}</>}
                          {diff !== null && (
                            <span className={diff < 0 ? 'text-amber-400' : diff > 0 ? 'text-emerald-400' : ''}>
                              {' · '}
                              {diff === 0
                                ? tt('şu ankiyle aynı sayıda kayıt')
                                : diff < 0
                                  ? tt('şu ankinden {0} kayıt az', (-diff).toLocaleString(locale()))
                                  : tt('şu ankinden {0} kayıt fazla', diff.toLocaleString(locale()))}
                            </span>
                          )}
                        </>
                      ) : (
                        tt('içerik bilgisi yok')
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      disabled={running}
                      onClick={() => toggleLock(n, !d?.locked)}
                      title={d?.locked ? tt('Kilitli: bu yedek hiç silinmez. Kilidi kaldırmak için tıkla.') : tt('Bu yedeği kilitle; eski yedekler silinirken buna dokunulmasın.')}
                      className={`inline-flex items-center gap-1 text-xs rounded-full border px-2.5 py-1 transition disabled:opacity-40 ${
                        d?.locked ? 'border-amber-500/50 bg-amber-500/10 text-amber-300' : 'border-neutral-700 text-neutral-500 hover:text-neutral-200 hover:border-neutral-500'
                      }`}
                    >
                      <LockIcon open={!d?.locked} />
                      {/* v1.28: kilitliyken de kilitsizken de aynı yazıyordu — artık durumu söylüyor */}
                      {d?.locked ? tt('Kilitli') : tt('Silinmesin')}
                    </button>
                    <button
                      disabled={running}
                      onClick={() => restore(n)}
                      className="text-xs rounded-full border border-neutral-700 text-neutral-300 hover:border-amber-500/60 hover:text-amber-300 px-3 py-1 transition disabled:opacity-40"
                    >
                      {tt('Geri yükle')}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </SettingsSection>

      <StorageCare />
    </div>
  )
}
