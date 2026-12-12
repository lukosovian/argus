// pp menüsündeki "Yama Notları" ile açılan, ARGUS'un geçmiş güncellemelerini anlatan sayfa —
// kullanıcı "yama notları kısmını ekle... yama notlarını alta doğru sırala" dedi. Liste elle
// tutuluyor (otomatik bir kaynak yok) — yeni bir özellik/düzeltme eklendikçe en üste yeni bir
// ENTRIES kaydı eklenmesi yeterli, en yeni en üstte. Numara kuralı (kullanıcı isteği): her yeni
// GÜN bir üst sürüm (v1.6 → v1.7), aynı gün içindeki sonraki güncellemeler o günün alt sürümü
// (v1.6 → v1.6.1 → v1.6.2). `version` alanı lib/version.ts'teki
// APP_VERSION ile elle senkron tutulur (kullanıcı "versiyon numarası ekleyelim güncellendiği
// anlaşılmıyo" dedi).
import { useEffect, useMemo, useState } from 'react'
import { APP_VERSION } from '../lib/version'
import { BRAND_GRADIENT, BRAND_TEXT } from '../lib/theme'
import {
  PuanKartiVisual,
  BenzerOklarVisual,
  DoluOnizlemeVisual,
  OnayPenceresiVisual,
  AramaKlavyeVisual,
  PanoTasiVisual,
  SeriVitriniVisual,
  SezonSeridiVisual,
  PuanHalkasiVisual,
  OnizlemeGunlukVisual,
  SecenekAramaVisual,
  TabloYenilikVisual,
  AyPaylasVisual,
  KiminleSetVisual,
  BenzerDetayVisual,
  DetayEkleriVisual,
  FiltreDonusVisual,
  GizliSutunVisual,
  GorevVisual,
  GorselSekliVisual,
  GuncelleVisual,
  KapatPuanVisual,
  KesfetVisual,
  NeIzlesemTmdbVisual,
  OnayYeriVisual,
  RehberVisual,
  SaglikVisual,
  SinemaVisual,
  YeniBolumlerVisual,
  OtomatikFiltreVisual,
  TakvimAyVisual,
  TakvimGunVisual,
  TakvimYilVisual,
  CokluFiltreVisual,
  NeIzlesemSonucVisual,
  GenelGuncellemeVisual,
  NeIzlesemPencereVisual,
  GecmisVisual,
  BildirimVisual,
  TarihAraligiVisual,
  OyuncuPencereVisual,
  KoleksiyonVisual,
  IlerlemeVisual,
  TarihSeciciVisual,
  AcilisVisual,
  UygulamaAyarVisual,
  MukerrerVisual,
  TabloMukerrerVisual,
  SatirTasiVisual,
  SatirGuncelleVisual,
  HangisiVisual,
  KoleksiyonRafVisual,
  YedekVisual,
  SeriKisiVisual,
  SecimliGuncellemeVisual,
  TarihBilinmiyorVisual,
  SaglikTarihVisual,
  MuziklerVisual,
  MuzikEkleVisual,
  DilVisual,
  OtomatikIzleniyorVisual,
  BolumNumarasiVisual,
  VitrinSusVisual,
  EkstralarVisual,
  NeIzlesemEkstraVisual,
  MenuEkstraVisual, GirisAnimVisual, BasarimSahneVisual, PaylasHedefVisual, BasarimDetayVisual, IsiHaritaBolumVisual, TabloAcilisVisual, PaylasKartVisual, GirisSadeVisual, FlashbackHizaVisual, BiletlerimVisual, BiletTasarimVisual, OdulPaketVisual, AdDuzeltVisual, SaglikTarihsizVisual, SezonFinaliVisual, ArsivDogrulaVisual, KaynaklarVisual,
  KaldiginYerdenVisual,
  TakvimCilaVisual,
  IstatistikCilaVisual,
  EvrenCilaVisual,
  TabloCilaVisual,
  NeIzlesemFiltreVisual,
  NeIzlesemSiralamaVisual,
  SeriFilmVisual,
  DetayliPuanVisual,
  TakvimOzetVisual,
  VizyonTakvimVisual,
  TakipBildirimVisual,
  SurePlatformVisual,
  UnuttuklarinVisual,
  PuanZevkiVisual,
  TelefonUygulamaVisual,
  EvrenlerListeVisual,
  EvrenIsaretVisual,
  EvrenTurVisual,
  EvrenEskiVisual,
  EvrenHedefVisual,
  EvrenEkleVisual,
  OnceVisual,
  AbonelikVisual,
  AraVisual,
  TelefonEsitlemeVisual,
  TelefonKurulumVisual,
  BildirimGrupVisual,
  SezonTarihVisual,
  SezonNeZamanVisual,
  KimIzliyorPcVisual,
  IkonlarVisual,
  ArayuzCilaVisual,
  FragmanYedekVisual,
  MarvelTvVisual,
  EvrenDetayVisual,
  MarvelFilmleriVisual,
  EvrenOtoVisual,
  AklimdaVisual,
  KaldiginYerVisual,
  FazsizVisual,
  DetayRenkVisual,
  IskeletBosVisual,
  KisayolVisual,
  BiletIzlendiVisual,
  PanoGaleriVisual,
  NetflixAktarVisual,
  TelefonYeniVisual,
  BiletSeansVisual,
  ElleTarihVisual,
  DetayGezinVisual,
  SecenekAracVisual,
  YedekKilitVisual,
} from '../components/PatchVisuals'
import { useEscape } from '../hooks/useEscape'
import { tt, ttc } from '../lib/i18n'
import { searchFold } from '../lib/search'
import { YAMA_SEEN_KEY } from '../components/ProfileMenuV2'
// Madde türü (v1.23.3, öneri N1): Yeni / İyileştirme / Düzeltme. Yeni maddelerde başına "yeni:", "iyi:" ya da
// "duz:" yazılabilir; yazılmayan eski maddelerin türü cümlesinden tahmin edilir.
type ItemKind = 'yeni' | 'iyi' | 'duz'
const KIND_LABEL: Record<ItemKind, string> = { yeni: tt('Yeni'), iyi: tt('İyileştirme'), duz: tt('Düzeltme') }
const KIND_STYLE: Record<ItemKind, string> = {
  yeni: 'bg-emerald-500/15 text-emerald-400',
  iyi: 'bg-sky-500/15 text-sky-400',
  duz: 'bg-amber-500/15 text-amber-400',
}
function itemKind(raw: string): { kind: ItemKind; text: string } {
  const m = /^(yeni|iyi|duz):\s*/.exec(raw)
  if (m) return { kind: m[1] as ItemKind, text: raw.slice(m[0].length) }
  const s = raw.toLocaleLowerCase('tr')
  if (/düzelt|hata|sorun|bozul|giderildi|takıl|kayboluyordu|çıkmıyordu|görünmüyordu|olmuyordu|yanlış|unutuyordu|silinmiyordu/.test(s)) return { kind: 'duz', text: raw }
  if (/eklendi|^yeni |yeni bir|yeni satır|yeni sayfa|artık .*(sayfa|satır|düğme|pencere)|sayfası|satırı geldi/.test(s)) return { kind: 'yeni', text: raw }
  return { kind: 'iyi', text: raw }
}

interface PatchEntry {
  version: string
  date: string
  title: string
  items: string[]
  // Neyin değiştiğini/eklendiğini gösteren çizimler (bkz. components/PatchVisuals.tsx) —
  // kullanıcı "yama notları da wireframeler kullanabilir mi" dedi. İsteğe bağlı.
  visuals?: { caption: string; Visual: () => React.ReactNode }[]
}

const ENTRIES: PatchEntry[] = [
  {
    version: 'v1.28',
    date: tt('13 Aralık 2026'),
    title: tt('Büyük arayüz turu: oklu satırlar, detaylı önizleme, gerçek onaylar, klavye ve telefon düzeltmeleri'),
    items: [
      tt('yeni: Detay penceresinde Benzer İçerikler ve film serisi şeridinin iki yanında ok düğmeleri: fareyle üstüne gelince çıkıyor, basınca bir sayfa kayıyor.'),
      tt('yeni: Benzer İçerikler, oyuncu sayfası, Aklımda, Takvim gibi yerlerden açılan, arşivinde olmayan yapımların penceresi artık detay penceresi gibi: büyük görsel ve fragman, logo, yaş sınırı, devam ediyor/bitti, türler; oyuncular (tıklayınca oyuncu sayfası), sezonlar, film serisi, benzer içerikler; sağda yönetmen/yaratıcı (tıklanabilir), çıkış tarihi, ülke, dil, kanal ve nerede izlenir.'),
      tt('yeni: O penceredeki benzer içeriklerden birine tıklayınca aynı pencerede o açılıyor; sol üstteki Geri ya da Esc ile bir öncekine dönersin. Arşivindeki bir yapıma tıklarsan kendi kaydın açılır.'),
      tt('yeni: Ana sayfadaki bütün yana kaydırmalı satırlarda (Kaldığın yerden, Yeni bölümler, En İyi 10, mod kutuları, Aklında kalanlar…), Koleksiyon raflarında, Ödüller setlerinde, Abonelik ve İstatistikler\'de fareyle üstüne gelince kaydırma okları çıkıyor.'),
      tt('yeni: Mod kutusuna tıklayınca o modun bütün yapımları bir listede açılıyor, içinden "Rastgele seç" de diyebiliyorsun.'),
      tt('yeni: Aramada ok tuşlarıyla sonuçlar arasında gezip Enter ile açabiliyorsun; Esc her zaman kapatıyor, sonuçların üstünde kapat düğmesi var; bir yapım açınca arama kapanıyor.'),
      tt('yeni: Profil silme, arşiv silme ve yedekten geri yükleme ekranın ortasında açılan, kendiliğinden kapanmayan bir onay penceresiyle soruluyor; arşivin adı, kaç kayıt silineceği ve yedekte kaç kayıt az/fazla olduğu yazıyor. Küçük onay kartlarına da Enter ile evet, Esc ile vazgeç denebiliyor.'),
      tt('yeni: Pano görünümünde kartın köşesindeki üç noktayla kart sürüklemeden başka sütuna taşınabiliyor.'),
      tt('yeni: Arşivde arama ya da filtre hiçbir kayıt bırakmayınca "Eşleşen kayıt yok" yazıyor; tek tıkla filtre ve arama temizleniyor. "Filtreyi temizle" artık aramayı da temizliyor.'),
      tt('yeni: Sağlık Kontrolü düğmesinin köşesinde kaç sorun olduğu yazıyor.'),
      tt('yeni: Ne İzlesem\'deki "Bir daha gösterme" ve Keşfet\'teki gizleme "Geri al"ınabiliyor; Müzikler\'de silinen şarkı ve hızlı menüdeki "İzledim" de geri alınabiliyor.'),
      tt('yeni: Birlikte izle\'de öbür profilin sevdiği ya da izleyeceği, senin arşivinde olmayan bir yapımın afişine basınca o yapımın penceresi açılıyor.'),
      tt('yeni: Oyunlarda 1–4 tuşlarıyla cevap verebilirsin; Oyuncuyu bil\'de kalan süre çubukla görünüyor; yeterli yapım yoksa Oyun salonuna dönüş düğmesi var.'),
      tt('yeni: TMDB anahtarının çalışıp çalışmadığı Ayarlar\'da "Dene" düğmesiyle denenebiliyor.'),
      tt('yeni: Telefonda alttan açılan küçük pencereler aşağı sürükleyince kapanıyor; telefon Takvim\'inde başka aya geçince "Bugün" çipi çıkıyor.'),
      tt('iyi: Ana sayfanın arşivini değiştirince neyin sıfırlandığı söyleniyor, "Geri al" ile eski ayarlar geri geliyor.'),
      tt('iyi: Kayıt düzenlerken ve bilet eklerken değişiklik varken dışarı tıklayınca ya da Esc\'e basınca "çıkılsın mı?" diye soruluyor. Sağlık Kontrolü\'nde tek grubu birleştirmeden, Geçmiş\'te "Eklemeyi geri al"dan ve puan kriteri silmeden önce de soruluyor.'),
      tt('iyi: Bilgi gelmeyince Sağlık Kontrolü, Geçmiş, Yedekleme, Biletlerim, Birlikte izle, Evrenler ve Abonelik "Yüklenemedi · Tekrar dene" gösteriyor (eskiden "Sorun yok", "0 bilet" ya da sonsuz yükleniyor görünüyordu).'),
      tt('iyi: İzleme tarihi takviminde gelecekteki günler seçilemiyor; tarih silme düğmesi büyüdü, silinen tarih geri alınabiliyor.'),
      tt('iyi: Tablodaki bağlantılar "Link" yerine sitenin adını gösteriyor (YouTube, IMDb, Netflix…).'),
      tt('iyi: Koleksiyon\'da raftaki afişe basınca yapımın detayı açılıyor; sembolü köşedeki kalemle değiştiriyorsun.'),
      tt('iyi: Yıllık hedefte ay adları ve Vazgeç düğmesi; Abonelik maliyetinde platform seçmediysen "Platformlarını seç" düğmesi; bildirimler zile basınca hemen açılıyor.'),
      tt('iyi: İstatistikler\'de ısı haritası bugüne kayarak açılıyor ve altında "Az–Çok" renk açıklaması var; Evrenler\'de paylaş/indir/ad-renk düğmeleri "⋯" menüsünde.'),
      tt('iyi: Yardım Merkezi\'nde Türkçe harf kullanmadan yazınca da arama buluyor, konuların ikonları yenilendi, Günlük görünümü ve detay penceresinin yenilikleri anlatıldı.'),
      tt('iyi: Kalan emoji ve yazı karakteri simgeler (✓ ↻ × ‹ › 🔥 ✂️…) her yerde ARGUS\'un dolgulu ikonları oldu; ayar sekmeleri ve tablo araç çubuğunun ikonları da.'),
      tt('iyi: Ana düğmeler, Vazgeç düğmeleri, seçili çip ve süzgeçler ve pencerelerin kapat düğmesi her sayfada aynı görünüyor; ayarlardaki eski tip açılır listeler ve onay kutuları uygulamanın kendi görünümünde.'),
      tt('iyi: Klavyeyle gezerken kart bilgileri, kaydırma okları ve araç ipuçları da görünüyor; profil menüsü ve profil seçici Esc ile kapanıyor.'),
      tt('iyi: Ne İzlesem açılırken boş ekran yerine dönen bir halka; medya klasöründen görsel seçerken küçük resimler.'),
      tt('iyi: Telefonda afişe basılı tutunca menü hemen açılıyor; bölüm listesi ayrı kutuda kaymıyor, düğmeler parmakla daha kolay basılıyor; Paylaş kartında önizleme üstte; Flashback ısı haritası okunur boyutta yana kayıyor ve unvan kartı dokununca parlıyor.'),
      tt('duz: Telefonda Paylaş kartı, Flashback hikâyesi, Koleksiyon görseli, takvim ve evren görselleri Android\'in paylaş menüsünü açıyor (Galeri\'ye kaydet, WhatsApp…); eskiden hiçbir şey inmediği halde "kaydedildi" deniyordu.'),
      tt('duz: Telefonda PC kapalıyken kurulan bitirme planı kaybolmuyor, PC\'ye bağlanınca gönderiliyor.'),
      tt('duz: Ana sayfadaki "Ayarlara Git" yanlış sekmeyi açıyordu, artık Ana Sayfa Ayarları › Görünüm\'ü açıyor.'),
      tt('duz: Takvimde günü bilinmeyen izlemeler bozuk görünmüyor (yıl ya da "Tarih bilinmiyor" yazıyor); "Diziyi bitirdim" hatalı tarih aralığı kaydetmiyor; ekleme/kaldırma hata verirse uyarı çıkıyor.'),
      tt('duz: Bilet silme onayı açıkken Enter ve ok tuşları arkadaki bileti çevirmiyor; süzgeç açıkken oklar sadece süzülen biletlerde geziyor.'),
      tt('duz: Ödüller\'de çift tıklama iki paket almıyor.'),
      tt('duz: Kayıt düzenleme penceresinde imleç en alttaki alana değil başlığa geliyor; kaydetme hata verince düğme takılı kalmıyor.'),
      tt('duz: Seçenek silerken çıkan onaya tıklamak sütun menüsünü kapatmıyor.'),
      tt('duz: Şablondan arşiv oluştururken aktarım yarıda kalırsa tekrar denemek ikinci bir arşiv açmıyor, kaldığı yerden devam ediyor.'),
      tt('duz: Dar pencerede seçim çubuğu sütun başlıklarının üstüne binmiyor; sol alttaki düğmeler en alttaki satırları kapatmıyor.'),
      tt('duz: Profilde eksik PIN yazınca "PIN 4 haneli olmalı" uyarısı çıkıyor.'),
      tt('duz: Ayarlar araması, arşiv "Sil" düğmesi, Aklımda kart düğmeleri ve Koleksiyon sekmeleri telefonda da görünüyor/sığıyor; telefonda evren kartlarındaki etiketler üst üste binmiyor.'),
      tt('duz: Flashback\'te yeterli izleme olmayan yılda boş kartlar yerine "Bu yıl için henüz yeterli izleme yok" yazıyor.'),
      tt('duz: Açık temada kaybolan yazılar ve düğmeler (oyunlardaki Sonraki, telefondaki uyarı rozetleri, menüdeki seçili sayfa…) artık okunuyor.'),
    ],
    visuals: [
      { caption: tt('1 şeridin iki yanında oklar'), Visual: BenzerOklarVisual },
      { caption: tt('1 oyuncular · 2 bilgiler (yönetmen tıklanır) · 3 sezonlar ve benzerler · 4 Geri'), Visual: DoluOnizlemeVisual },
      { caption: tt('1 ortada açılan onay: ne silineceği yazıyor · 2 Enter evet, Esc vazgeç'), Visual: OnayPenceresiVisual },
      { caption: tt('1 ok tuşlarıyla seçili sonuç · 2 Enter ile aç · 3 kapat'), Visual: AramaKlavyeVisual },
      { caption: tt('1 kartın köşesindeki üç nokta · 2 taşınacak sütunu seç'), Visual: PanoTasiVisual },
    ],
  },
  {
    version: 'v1.27.3',
    date: tt('28 Kasım 2026'),
    title: tt('Detay penceresinde tek puan kartı'),
    items: [
      tt('iyi: Detay penceresinde puan iki kez görünüyordu: görselin üstündeki halka kalktı, halka sağdaki Puanın kartına taşındı (kriterler altında renkli çubuklarla). Halkanın ortasında sadece puan yazıyor.'),
    ],
    visuals: [{ caption: tt('1 puan halkası artık sağdaki Puanın kartında'), Visual: PuanKartiVisual }],
  },
  {
    version: 'v1.27.2',
    date: tt('28 Kasım 2026'),
    title: tt('Arayüz yenilemesi: seri vitrini, puan halkası, sezon şeridi, tablo önizlemesi, Günlük görünümü'),
    items: [
      tt("yeni: Seri vitrini: ara sıra ana sayfanın en üstünde Koleksiyon'daki serilerinden biri büyük bir bantta gelir (kaçını izlediğin, ortalama puanın, bütün afişler, Seriyi aç / Sıradakini aç). Ana Sayfa Ayarları › Vitrin'den açıp kapatabilir, kaç açılışta bir geleceğini ve sadece bitmemiş serilerin gelmesini seçebilirsin."),
      tt("yeni: Detay penceresinde puanın büyük görselin üstünde halka olarak: her kriter ayrı renkte, ortada ortalama."),
      tt("yeni: Bölümler: her sezon bir kutu, bölümler nokta nokta (izlenen mavi, sıradaki parlıyor). Soldaki kutucuklar artık seçim yapıyor; tıklayınca bugünün tarihi atılmıyor. Seçince İzlendi yap (tarihli) / İzlenmedi yap / Bu sezonun hepsini seç çıkıyor. Seç düğmesi kalktı, çok sezonlu dizilerde kayma yok."),
      tt("yeni: Arşiv Tablosu'nda bir satırın afişine tıklayınca sağda önizleme paneli: görsel, durum, puan, özet, Bugün izledim ve Aç. ↑ ↓ ile satır değiştikçe güncellenir."),
      tt("yeni: Takvim'de üçüncü görünüm \"Günlük\": izlediklerin ay ay, gün gün defter gibi alt alta; puanın yıldız, tekrar izlediklerin işaretli."),
      tt("yeni: Ana sayfada az yapımlı satırlar (ör. tek yapımlı ülkeler) tek satırda toplanıyor: ülkeler için \"Dünyanın dört bir yanından\", kartlarda bayrak ve ülke adı, altta ülkeye göre süzme."),
      tt("yeni: Aramaya tıklayınca son açtıkların afiş olarak, altında renkli \"Türlere göz at\" kutuları."),
      tt("yeni: Aklımda'da boş kutular yerine \"Arşivinden öneriler\": İzlenecek listenden soluk afişler, + ile aklına ekle."),
      tt("yeni: Bir bilete yazdığın Kiminle kişileri, eski biletler dahil, detay penceresindeki Kiminle izledin? kısmında görünüyor; detaydan ekleyip kaldırdıkların biletle de eşleşiyor."),
      tt("iyi: Unuttukların geniş görselli kartlar oldu: kaç aydır izlemediğin, nerede kaldığın ve Devam et / Bırak kartın içinde."),
      tt("iyi: Mod satırı (Bunları da izle) büyük yüzler yerine renkli küçük mod kutuları ve köşede afiş yelpazesi."),
      tt("iyi: Geçmiş yıllarda bugün eski fotoğraf albümü gibi: çerçeveli, eğik kartlar ve tarih damgası."),
      tt("iyi: Vitrin ve Kaldığın yerden kartları yapımın kendi rengini alıyor (detay penceresindeki gibi)."),
      tt("iyi: Koleksiyon rafları gerçek raf gibi: afişler ışıklı bir rafın üstünde, izlemediklerin gri; sembol kendi renginde parlıyor."),
      tt("iyi: Evren kartlarında afişler deste halinde, üzerine gelince yelpaze gibi açılıyor; kart evrenin renginde parlıyor."),
      tt("iyi: Oyun salonu kartları oyunun kendisini gösteriyor (iki afiş ve VS, yıllı zaman çizgisi, adı kapalı özet, bulanık sahne…)."),
      tt("iyi: Aklımda, Koleksiyon, Birlikte izle, Başarımlar ve İstatistikler başlıklarının arkasında o sayfanın kendi afişleri."),
      tt("iyi: İstatistik kartlarının arkasında ilgili afiş; yeni kartlar: En yüksek puanın, En uzun takip."),
      tt("iyi: Bildirimler aynı yapıma göre gruplu, afişli ve Bugün / Bu hafta / Daha eski diye ayrılmış."),
      tt("iyi: Birlikte izle'de boş bölümler resimli, ne yapman gerektiğini söyleyen bir düğmeyle."),
      tt("iyi: Emojiler kalktı; oyunlarda, bilet formunda, bitirme planında ve başka yerlerde uygulamanın kendi dolgulu ikonları kullanılıyor."),
      tt("duz: Yeni sezonu çıkmış ama henüz izlemediğin diziler Sağlık Kontrolü'nde \"tarihsiz bölüm\" diye uyarı vermiyor."),
    ],
    visuals: [
      { caption: tt('1 ara sıra vitrinin yerine gelen seri bandı · 2 Ana Sayfa Ayarları’nda açıp kapat, sıklığını seç'), Visual: SeriVitriniVisual },
      { caption: tt('1 her sezon bir kutu, bölümler nokta nokta · 2 soldaki kutucuk seçer · 3 seçilenlere tarihli İzlendi yap'), Visual: SezonSeridiVisual },
      { caption: tt('1 her kriter ayrı renkte puan halkası'), Visual: PuanHalkasiVisual },
      { caption: tt('1 tabloda afişe tıkla, sağda önizleme · 2 Takvim’de Günlük görünümü'), Visual: OnizlemeGunlukVisual },
    ],
  },
  {
    version: 'v1.27.1',
    date: tt('28 Kasım 2026'),
    title: tt('Sezon işaretlemede Geri al'),
    items: [
      tt("duz: \"Sezonu izlendi işaretle\" ve \"izlenmedi yap\" artık Geri al ile geri alınabiliyor; dizinin durumu ve izleme tarihi de eski haline dönüyor."),
    ],
  },
  {
    version: 'v1.27',
    date: tt('28 Kasım 2026'),
    title: tt('Büyük güncelleme: tarihleri elle yazma, çoklu bölüm seçimi, detayda önceki/sonraki, seçenek araçları, yedek kilidi, telefonda sesle arama'),
    items: [
      tt("yeni: Tarih seçicide takvimin üstünde bir yazma kutusu: takvimde ay ay gezmeden tarihi direkt yaz (ör. 12.03.2024), Enter ya da Ekle. Noktaları kendisi koyuyor; Bitiş tarihi açıksa başlangıç ve bitiş için iki kutu çıkıyor. Bölüm tiklerindeki tarih seçicide de var."),
      tt("duz: Paylaş kartında izleme tarihi artık görünüyor (dizilerde en son izlediğin gün)."),
      tt("duz: Sezonu izlendi işaretlemek henüz yayınlanmamış bölümleri işaretlemiyor."),
      tt("duz: Galeride yeni kayıt önce adını soruyor, adsız boş kayıt açılmıyor."),
      tt("duz: Yedekten geri yükleyince bağlı telefonların kopmuyor, eski yedekle kaldırdığın telefon geri gelmiyor."),
      tt("duz: Takvim'de arşiv değiştirince eski filtre takılı kalmıyor; her arşivin filtresi ayrı hatırlanıyor."),
      tt("duz: Panoda da \"+ Yeni Ekle\" önce adını soruyor."),
      tt("yeni: Sütun menüsünde her seçeneğin kaç kayıtta kullanıldığı görünüyor; seçenekleri sürükleyerek sıralayabilir, birini ötekiyle birleştirebilir (geri alınabilir) ve kullanılmayanları tek tıkla temizleyebilirsin."),
      tt("yeni: Filtrede çoklu seçim sütununda birden fazla ✓ seçince \"biri / hepsi\" seçebilirsin; ör. hem Komedi hem Dram olanlar."),
      tt("yeni: Detay penceresinde ‹ › oklarıyla ya da ← → tuşlarıyla önceki/sonraki kayda geç."),
      tt("yeni: Bölümlerde \"Buraya kadar izledim\" — öncesindeki izlemediğin bölümleri tek seferde işaretler."),
      tt("yeni: Bölümlerde birden çok bölüm seçip hepsine tek seferde tarih gir ya da izlenmedi yap."),
      tt("yeni: Önemli bir yedeği \"Silinmesin\" diye kilitleyebilir, eski yedekler için \"Kademeli\" saklamayı seçebilirsin (son 7 gün her gün, 4 hafta haftada bir, 12 ay ayda bir)."),
      tt("yeni: ARGUS güncellenmeden önce verinin hızlı bir yedeği kendiliğinden alınır (\"Güncelleme öncesi\")."),
      tt("yeni: Yedek klasörünü \"Klasör seç…\" ile Windows penceresinden seçebilirsin."),
      tt("yeni: Yazı kutularında sağ tıkla Kes / Kopyala / Yapıştır / Tümünü seç menüsü."),
      tt("yeni: F11 ile tam ekran (tekrar F11 ile çıkılır)."),
      tt("yeni: Telefonda da giriş animasyonu ve profil seçince avatar geçişi; telefon Ayarları'ndan açıp kapatabilirsin."),
      tt("yeni: Telefonda yazı boyutu seçilebiliyor (%90–%125)."),
      tt("yeni: Telefonda aramada mikrofon: söylediğin arama kutusuna yazılır."),
      tt("yeni: Uygulama dikey sabit; fragmanı tam ekran yapınca video yatay döner (eskiden telefonda tam ekran hiç olmuyordu)."),
      tt("yeni: Kaldığın yerden kartındaki ✓ ile sıradaki bölümü tek tıkla izledim say."),
      tt("yeni: İstatistiklerde bir dilime ya da oyuncuya tıklayınca o kayıtlar açılıyor."),
      tt("yeni: Ne İzlesem artık sadece Aklımdakilerden de seçebiliyor."),
      tt("yeni: Keşfet'te ve Ne İzlesem sonucunda 'Aklımda tut' düğmesi."),
      tt("yeni: Zilde tek bildirimi silme (×), Temizle'den sonra Geri al ve ayarlara giden dişli."),
      tt("yeni: Biletteki \"Kiminle\" kişileri, o günkü izlemeye detaydaki \"Kiminle izledin?\" etiketi olarak da ekleniyor; iki kutu da aynı isimleri öneriyor, sinema gezilerin Birlikte izle'de de görünüyor."),
      tt("yeni: Biletlerim'de arama ve sinema / kişi / format süzgeçleri; Sinema yılın'daki sinemaya ya da kişiye tıklayınca duvar ona göre süzülüyor."),
      tt("yeni: Büyüttüğün bileti görsel olarak indirebilir ya da panoya kopyalayabilirsin (ön ya da arka yüz); telefonda paylaş menüsü açılıyor."),
      tt("yeni: Koleksiyon raflarını en üste sabitleyebilir, yukarı/aşağı taşıyabilir, kendiliğinden oluşan rafları gizleyebilirsin; gizlenenler en altta geri getirilebiliyor."),
      tt("yeni: Ödüller'de büyüttüğün kartta \"Yapımı aç\" ile yapımın detayına gidebilirsin."),
      tt("yeni: Kart albümünde ada göre arama, sıralama (Yeni gelen / Ada göre / Puana göre / Nadirlik) ve henüz çıkmamış kartları soluk gösteren \"Eksikleri göster\"."),
      tt("yeni: Yama Notları'nda arama kutusu; son ziyaretinden beri gelen sürümler \"YENİ\" diye işaretleniyor, tür süzgeci telefonda da var."),
      tt("iyi: Puanlama kriteri eklemeden de tek bir genel puan verebilirsin; içe aktarılmış eski genel puan artık görünüyor ve temizlenebiliyor."),
      tt("iyi: Tek tarihli alanlarda ve filtredeki tarih aralığında tarihi elle GG.AA.YYYY olarak yazabilirsin."),
      tt("iyi: Detaydaki bilgi kartında eklediğin ek tarih ve puan sütunları da görünüyor, bağlantılar tıklanabilir."),
      tt("iyi: Bölümler kaldığın sezondan ve bölümden açılıyor."),
      tt("iyi: Benzer İçerikler'de arşivindeki bir yapıma tıklayınca kendi kaydın açılıyor."),
      tt("iyi: Bölüm ve toplu izleme tarihlerini artık klavyeyle yazabiliyorsun."),
      tt("iyi: Yedek listesinde her yedekte kaç profil ve kayıt olduğu, boyutu ve şu ankinden kaç kayıt eksik/fazla olduğu görünüyor."),
      tt("iyi: Isı haritasında güne tıklayınca Takvim'de o günün paneli açık geliyor."),
      tt("iyi: 'Bu akşam' sorularında kendi kurduğun modlar seçenek olarak geliyor."),
      tt("iyi: Kısayol listesinde sayfa geçişleri, Ctrl+, ve Alt+1…9 da yazıyor."),
      tt("iyi: Takvim, İstatistikler, Evrenler, Keşfet ve Ne İzlesem'de tarih elle yazılabiliyor; İzledim formlarında 'Sadece yıl' da var."),
      tt("iyi: Oyun rekorların, son skorların, Günün yapımı serin ve rozetlerin kazanıldığı günler artık profilinde saklanıyor: telefonla eşitleniyor ve yedeğe giriyor; eski kayıtların kendiliğinden aktarılıyor."),
      tt("iyi: Abonelik sayfasındaki küçük afişlere tıklayınca yapımın detayı (arşivde yoksa TMDB önizlemesi) açılıyor."),
      tt("iyi: Bilet eklerken tarihi elle yazabiliyorsun (ileri tarih de olur)."),
    ],
    visuals: [
      { caption: tt('1 takvimin üstündeki yazma kutusu · 2 yazıp Ekle'), Visual: ElleTarihVisual },
      { caption: tt('1 ‹ › önceki / sonraki kayıt · 2 seçili bölümlere tek seferde tarih · 3 Buraya kadar izledim'), Visual: DetayGezinVisual },
      { caption: tt('1 seçenek sayıları ve sürükleyerek sıralama · 2 birleştir · 3 kullanılmayanları temizle'), Visual: SecenekAracVisual },
      { caption: tt('1 yedeğin içeriği · 2 Silinmesin kilidi · 3 kademeli saklama'), Visual: YedekKilitVisual },
    ],
  },
  {
    version: 'v1.26',
    date: tt('26 Kasım 2026'),
    title: tt("Büyük güncelleme: Pano ve galeri, Netflix geçmişi, yeni bildirimler, telefona ana ekran kutusu ve hareketler"),
    items: [
      tt('değişti: Arşivdeki bir yapıma sinema bileti ekleyince o günün tarihi izleme tarihlerine yazılıyor, yapım İzlendi oluyor ve puanı yoksa puan soruluyor. O gün zaten izlendi olarak yazılıysa bir şey eklenmiyor; ileri tarihli biletler (önceden alınmış) izlendi sayılmıyor.'),
      tt("yeni: Arşivde iki yeni görünüm: Pano (her durum bir sütun; kartı sürükleyince durum değişir, İzlendi'ye bırakınca bugünün tarihi eklenir ve puan sorulur) ve afiş Galerisi. Kayıtlı görünümler hangi görünümde olduğunu da hatırlıyor."),
      tt("yeni: Tabloda Ctrl+Z ile geri al, Ctrl+Y ile yinele; Ctrl+C / Ctrl+V ile hücre kopyala-yapıştır (Excel'den birkaç satır da yapıştırılabiliyor)."),
      tt("yeni: Filtrede puan ve tarih aralığı (\"8 ve üstü\", \"bu yıl\", \"geçen ay\"), her sütunda boş / dolu olanlar. Sırala'da \"Son eklenen\" ve \"Son düzenlenen\"; gizlenebilir Eklendi / Düzenlendi sütunu."),
      tt("yeni: Seçili kayıtlara \"İzledim…\" düğmesi: bugün, dün, bir gün ya da sadece yıl; geri alınabilir."),
      tt("yeni: İçe Aktar'da \"Netflix Geçmişi\": Netflix'ten indirdiğin izleme geçmişi dosyasını bırak; bölümler izlediğin günle işaretlenir, filmlere tarih yazılır, önce önizleme gösterilir, zaten girilmiş tarihler tekrar eklenmez."),
      tt("yeni: \"Var olan arşive ekle\": bir CSV'yi mevcut arşivine ekle; sütunlar eşlenir, arşivde zaten olan yapımlar için ekle / atla / ayrı ekle seçilir."),
      tt("yeni: Yeni bildirimler: izlediğin dizinin yeni bölümü çıktığı gün, izleyeceğin yapım platformundan kalkınca, puanlamayı unuttukların, sabah bülteni, Genel Güncelleme bitince (hatalıları tekrar dene), yedek aksayınca, disk azalınca. Hepsi Ayarlar › Ekstralar'dan kapatılabilir."),
      tt("yeni: Bildirimlerde türe göre haplar: Hepsi · Bölümler · Platformlar · Başarımlar · Sistem · Diğer. Windows bildirimlerine sessiz saatler (23:00–09:00): gece gelenler sabah tek özet olur."),
      tt("yeni: Haftada bir, gece ARGUS açıkken sessiz otomatik Genel Güncelleme; sonucu sabah zilde."),
      tt("yeni: Bir dosya bozulursa ARGUS son sağlam halini bulup geri getirmeyi öneriyor. Sağlık Kontrolü'nde \"Kullanılmayan görseller\" temizliği (30 gün geri getirilebilir), Yedekleme'de \"Disk ve alan\" kartı."),
      tt("yeni: Sağlık Kontrolü'nde arşivin sağlık halkası ve \"Düzeltmeye başla\": sorunlar tek tek kart olarak soruluyor."),
      tt("yeni: Tepsideki ARGUS simgesine sağ tıklayınca \"Kaldığın yerden\": son 3 dizinin sıradaki bölümünü tek tıkla işaretle."),
      tt("yeni: Kaldığın yerden kartında sıradaki bölümün kendi karesi ve adı; Yeni Bölümler kartında \"kaç bölüm gerideyim\" halkası."),
      tt("yeni: Takvim yıl görünümünde \"günü bilinmeyenler\" rafı. İstatistikler'de \"En çok tekrar izlediklerin\" kartı ve tarihi eksik izlemeler notu."),
      tt("yeni: Aramada harf farkları önemsiz (\"dunya varmis\" → \"Dünya Varmış\"); arama kutusu boşken \"Son açtıkların\"."),
      tt("yeni: Evrenler'e kendiliğinden eklenen yapımlar \"Yeni · yerini seç\" rozetiyle geliyor. Unuttukların'da gizlediklerini geri getirebilirsin. Ne İzlesem'de \"Bu hafta önerme\"."),
      tt("yeni: Her sayfanın başlığındaki \"?\" o sayfanın yardımını açıyor; Yardım Merkezi'ne Aklımda, Evrenler, Abonelik, Birlikte, Biletlerim, Ödüller, Oyun salonu ve Flashback konuları eklendi."),
      tt("yeni: Biletlerim: önceden aldığın bilet \"Yaklaşan seans\" olarak geri sayımla duruyor, seans günü hatırlatılıyor, seans bitince izlendi sayılıp puan soruluyor. Sinemadan gelen SMS/e-postayı yapıştırınca bilet kendi doluyor. \"Sinema yılın\" özeti: kaç seans, harcama, en çok gittiğin sinemalar."),
      tt("yeni: Ödüller'de \"Setlerin\": her seride kaç kart topladığın (\"3 / 5 kart\") ve hangilerinin eksik olduğu."),
      tt("yeni: Yaz ortası mini Flashback: 1–15 Temmuz arası ana sayfada \"Yılın yarısı\" kartı ve kısa hikâyesi."),
      tt("yeni: Telefonda: ana ekrana eklenebilen \"Sıradaki bölüm\" kutusu; yeni bölüm ve vizyon günü bildirimleri; isteyene sabah \"Geçmiş yıllarda bugün\"."),
      tt("yeni: Telefonda: başka uygulamada Paylaş › ARGUS ile yapım ekleme; simgeye basılı tutunca kısayollar; kilitli profile parmak izi / yüz ile geçiş."),
      tt("yeni: Telefonda: afişe basılı tutunca hızlı menü (İzledim · Aklımda · Puan ver · Detay), aşağı çekince eşitleme, kaydırınca saklanan çubuklar, detayı aşağı sürükleyip kapatma, Diziler / Filmler hapları, kayıtlı görünüm çipleri."),
      tt("yeni: Telefonda: biletler cüzdan gibi kayıyor ve bilet fotoğrafı kamerayla çekilebiliyor; paket açarken titreşim; \"Hangisi daha yüksek?\" kaydırarak oynanıyor."),
      tt("yeni: Telefonu bağlarken PC'deki kare kodu kamerayla okut. PC'de daha sonra değiştiği için uygulanmayan telefon değişiklikleri artık görünüyor (\"PC'deki kalsın / Telefondakini kullan\"). 3 günden uzun eşitlenmezse uyarı çıkıyor; uygulama kapalıyken de arada bir bekleyen değişiklikler PC'ye gönderiliyor."),
      tt("yeni: Ayarlar › Telefon Bağla'da uzun süredir bağlanmayan telefon için öneri ve \"Bütün telefonların bağlantısını kes\"."),
      tt("değişti: Telefon eşitlemesi daha hızlı: artık sadece değişen yapımlar iniyor. PC'ye giden her şey Wi-Fi'dan gidiyor (Wi-Fi zayıfken mobil veriye düşüp kopmuyor)."),
      tt("değişti: Çocuk profili süzgeci her yerde çalışıyor: Keşfet, Ne İzlesem, Evrenler, takvim, bildirimler ve telefon."),
      tt("değişti: Profil silme, veri ve görsel temizliği, arşivi bir günün başına döndürme gibi riskli işler artık sadece PC'den yapılabiliyor."),
      tt("duz: Aynı gün ya da aynı yıl ikinci izleme eklenebiliyor (\"×2\"). Bilet eklenince \"?\" izleme bilet gününe dönüşüyor, izleme sayısı şişmiyor."),
      tt("duz: TMDB bir dizinin sezon listesini boş gönderirse bölümler silinmiyor. Yedekten dönünce ARGUS kendini yeniden başlatıyor."),
      tt("duz: Bir bölüm tiki kaydedilemezse sadece o geri alınıyor. Telefon, PC'nin o an okuyamadığı dosyayı sonra tekrar deniyor."),
      tt("duz: Profil değişince zil, Günün yapımı ve Flashback eski profili göstermiyor; PIN'den vazgeçince geçiş perdesi oynamıyor; Unuttukların ve Geçmiş yıllarda bugün hemen yenileniyor."),
      tt("duz: Sağlık Kontrolü kapanınca TMDB taraması duruyor; Ödüller'de \"Başla\" hata verince uyarı çıkıyor; masaüstü penceresi sunucu hazır olunca açılıyor; telefonda \"Kim izliyor?\" gece yarısından sonra bir gün geride kalmıyor."),
      tt("değişti: Telefon, uygulama açılınca ve arka plandan dönünce PC'yi hemen arıyor; PC'nin ağ adresi değişse de bulunuyor. Eskiden kısa açıp kapatınca günlerce eşitlenmeyebiliyor, yeni sürümü göremiyordu."),
      tt("değişti: Telefonda PC bu telefonu artık tanımıyorsa sessizce \"Çevrimdışı\" kalmak yerine \"Yeniden bağlan\" çıkıyor. \"Şimdi eşitle\" PC'yi bulamazsa bunu söylüyor. Yarıda kalan eşitleme kaldığı yerden sürüyor."),
      tt("duz: Telefonda geri tuşu \"Daha fazla\" menüsünü ve aramayı kapatıyor. Yarım inen güncelleme kurulmaya çalışılmıyor."),
      tt("duz: Düzenleme penceresi açıkken TMDB'den gelen afiş, oyuncu gibi bilgiler \"Kaydet\"e basınca siliniyordu."),
      tt("duz: Eski bir bölüme \"?\" tarihi girmek diziyi İzleniyor'a çekiyordu; dizi bitince izleme tarihine bozuk bir aralık yazılabiliyordu; bir bölümünde \"?\" olan bitmiş diziye yeni bölüm gelince haber verilmiyordu."),
      tt("duz: Kaldığın yerden satırında henüz çıkmamış bölümler ilerlemeyi düşürüp \"sıradaki\" görünüyordu. Unuttukların'da \"Bırak\" kaydedilemese de kart kayboluyordu."),
      tt("duz: Takvim'de ilk izlemesi sadece yıl olan filmin tekrar izlemesi \"Tekrar izledin\" yazmıyordu. İstatistikler'de sadece yılı belli bölümler ısı haritasını bozuyordu."),
      tt("duz: CSV aktarımında ikinci izleme tarihi ve \"2019 yılında\", \"Tarih bilinmiyor\" gibi izlemeler kayboluyordu. Görsel eşleştirme hata verince takılı kalıyordu."),
      tt("duz: Eski bir yılın Flashback'inden hedef kaydetmek bu yılın hedefini siliyordu. Profil değişince yanlış \"Yeni kart paketi kazandın\" çıkabiliyordu; Başarımlar ve Flashback kartları eski profilinki kalıyordu."),
      tt("duz: Haftalık Evrenler taraması o sırada çıkardığın yapımı geri getiriyordu. Aynı adla indirilen dosya öncekinin üstüne yazılıyordu. TMDB anahtarı kaydedilemeyince uyarı çıkmıyordu."),
      tt("duz: Sağlık Kontrolü'nde artık veri temizliği, o an okunamayan bir arşivin bilgilerini silebiliyordu; artık o durumda hiçbir şey silinmiyor. Disk doluyken ya da yedekten dönüş yarıda kalınca veri korunuyor."),
      tt("duz: Yardım Merkezi güncellendi: Geri al, kayıtlı görünümler, CSV/gruplama, Biletlerim, Ödüller ve Sağlık Kontrolü'nün yeni bölümleri anlatılıyor."),
    ],
    visuals: [
      { caption: tt('1 Pano: kartı sürükle, durum değişsin · 2 afiş galerisi'), Visual: PanoGaleriVisual },
      { caption: tt('1 Netflix geçmişi dosyasını bırak · 2 önce önizleme, sonra aktar'), Visual: NetflixAktarVisual },
      { caption: tt('1 telefon ana ekranında Sıradaki bölüm · 2 afişe basılı tutunca hızlı menü'), Visual: TelefonYeniVisual },
      { caption: tt('1 yaklaşan seans geri sayımı · 2 Sinema yılın özeti'), Visual: BiletSeansVisual },
      { caption: tt('1 bilet kaydedilince o gün izlendi olur · 2 puanı yoksa puan sorulur'), Visual: BiletIzlendiVisual },
    ],
  },
  {
    version: 'v1.25',
    date: tt('20 Kasım 2026'),
    title: tt('Büyük bakım: Geri al, kayıtlı görünümler, gruplama ve onlarca düzeltme'),
    items: [
      tt('yeni: Bir şeyi silince, toplu düzenleyince, sütun türünü değiştirince ya da bölüm tikini kaldırınca çıkan bildirimde "Geri al" düğmesi var.'),
      tt('yeni: Tabloda görünüm kaydetme: filtre, sıralama, gizli sütunlar ve gruplama bir adla tablonun üstünde sekme olarak durur.'),
      tt('yeni: Tabloyu Durum, Kategori gibi bir sütuna göre gruplayabilirsin; gruplar açılıp kapanır.'),
      tt('yeni: Tablonun altında özet satırı: kaç kayıt, ortalama puan, toplam süre, boş hücreler.'),
      tt('yeni: Görünen ya da seçili kayıtları Excel\'de açılan CSV dosyası olarak indirebilirsin (… menüsü).'),
      tt('yeni: Tabloda klavyeyle gezinme: bir hücreye tıkla, oklar ve Tab ile gez, Enter ile düzenle, Esc ile çık. "/" tabloda arar, "N" yeni kayıt ekler.'),
      tt('yeni: Takvim\'de "Ayı paylaş": ayın özeti hikâye boyunda görsel olarak iner. ←/→ tuşlarıyla ya da telefonda kaydırarak ay değişir.'),
      tt('yeni: İstatistikler\'de tarih aralığı (Bu yıl, Son 12 ay, Tüm zamanlar, Özel aralık) ve iki yılı yan yana koyan "Yıl kıyasla".'),
      tt('yeni: Evrenler\'de "Sırayı paylaş": izleme sırasını yazı olarak kopyala ya da görsel olarak indir.'),
      tt('yeni: Aklımda\'da sıralama seçeneği; 60 günden uzun bekleyenlere "unutulmak üzere" etiketi.'),
      tt('yeni: Abonelik\'te platformların aylık ücretini girince son 30 güne göre "saat başı kaç ₺" ödediğin görünüyor.'),
      tt('yeni: Detayda her izleyişe "Kiminle?" ekleyebilirsin; Birlikte izle sayfasında o kişiyle kaç yapım izlediğin, en çok hangi türü ve en son neyi izlediğiniz çıkıyor.'),
      tt('yeni: Seri seti: Koleksiyon\'da bir serinin bütün film kartlarını toplayınca bir kerelik bonus paket ve rafta "Set tamam" rozeti.'),
      tt('yeni: Sağlık Kontrolü\'nde "Artık veriler": silinen kayıtlardan kalan bilgiler tek tuşla temizleniyor.'),
      tt('yeni: Telefonda "Bekleyen değişiklikler" ekranı: PC\'ye gitmeyi bekleyenleri ve gönderilemeyenleri görüp tekrar deneyebilir ya da silebilirsin. Sinema biletleri telefonda PC yokken de eklenebiliyor.'),
      tt('değişti: Genel Güncelleme artık arka planda sunucuda çalışıyor: başka sayfaya geçsen ya da pencereyi kapatsan da sürüyor, ARGUS kapanıp açılınca kaldığı yerden devam ediyor. TMDB güncellemeleri de daha hızlı.'),
      tt('değişti: Filtreliyken "X kayıttan Y gösteriliyor" ve "Filtreyi temizle" artık tablonun üstünde. Durum gibi seçim sütunları alfabeye göre değil, seçeneklerin kendi sırasına göre sıralanıyor.'),
      tt('değişti: Sütun menüsünde tek bir seçeneği silmek de onay istiyor; binlerce seçenekli sütunlarda (Oyuncular) menü donmuyor, arama kutusu çıkıyor.'),
      tt('değişti: Klavye ve ekran okuyucu: pencereler açılınca odak içine geçiyor ve kapanınca geri dönüyor, açılır listeler oklarla geziliyor. Bilgisayarında "animasyonları azalt" açıksa ARGUS da sakinleşiyor.'),
      tt('duz: TMDB bir kaydı doldururken başka kayıtta ya da sütunlarda yaptığın değişiklikler sessizce geri alınıyordu.'),
      tt('duz: Aramada "Interstellar", "Iron Man" gibi büyük I ile başlayan adlar küçük harfle yazınca bulunmuyordu.'),
      tt('duz: Bölüm işaretlemek artık bütün arşivi baştan yüklemiyor; tik atmak daha akıcı. Sütun türü değişince kayıtlar sırayla kaydediliyor, kaydedilemeyen olursa söyleniyor.'),
      tt('duz: Birden çok izleme tarihi olan bölümün tikini kaldırırken onay soruluyor. Tarih seçicide iki aynı tarihten birini silince ikisi birden gitmiyor.'),
      tt('duz: TMDB bir sezonu o an getiremezse o sezonun bölümleri silinmiyor. CSV aktarımında "03/12/2023" gibi tarihler sütunun geneline bakılarak doğru okunuyor.'),
      tt('duz: Telefonda: PC bağlantıyı geçici reddedince değişiklikler kaybolmuyor; eşitleme sırasında paket açma, oyun ödülü gibi işler "PC\'ye bağlı olmalısın" demiyor; eşitlerken yaptığın değişiklik bir an kaybolmuyor.'),
      tt('duz: Bir paket iki cihazda birden açılamıyor. Tarihi "?" ya da ileri bir tarih olan izlemeler paket kazandırmıyor; "Maratoncu" "?" gününü rekor saymıyor.'),
      tt('duz: Günün yapımı gün içinde başka yapıma dönmüyor; dört şıklı oyunlarda aynı adlı iki şık çıkmıyor; Zaman çizelgesi telefonda parmakla sürükleniyor; Oyuncu zinciri bağlantı bulamayınca takılmıyor.'),
      tt('duz: Vitrin ve mod satırı düzenlenen ya da silinen kayıtları eski haliyle göstermiyor; vitrin fragmanı ekran dışındayken oynamıyor.'),
      tt('duz: Sonsuza dek "yükleniyor" diyen yerler düzeldi (Aklımda, Abonelik, platform listesi). "Geçen yıla göre" kıyası adil sayıyor; istatistik grafikleri kasmıyor.'),
      tt('duz: Bir pencere açıkken "G + harf" kısayolları çalışmıyor. Aynı duyuru bildirimi tekrar gelmiyor. Sıralamada "Rocky 10", "Rocky 2"den sonra.'),
      tt('duz: ARGUS sunucusu kapanırsa pencere donuk kalmıyor: bir kez kendiliğinden yeniden başlıyor, olmazsa "Yeniden dene" çıkıyor.'),
    ],
    visuals: [
      { caption: tt('1 kayıtlı görünümler · 2 gruplama · 3 alt özet satırı · 4 silince Geri al'), Visual: TabloYenilikVisual },
      { caption: tt('1 Takvim\'de ayı paylaş · 2 İstatistik\'te tarih aralığı ve yıl kıyası'), Visual: AyPaylasVisual },
      { caption: tt('1 detayda kiminle izlediğin · 2 seriyi tamamlayınca Set tamam'), Visual: KiminleSetVisual },
      { caption: tt('1 çok seçenekli sütunda arama kutusu · 2 tek seçeneği silerken de onay'), Visual: SecenekAramaVisual },
    ],
  },
  {
    version: 'v1.24',
    date: tt('14 Kasım 2026'),
    title: tt('Sezon Finali ve Final, arşiv kontrolü, daha dolu bilgiler'),
    items: [
      tt('yeni: Durumlara Sezon Finali ve Final geldi. Bir dizinin çıkmış bütün bölümlerini izleyince dizi sürüyorsa Sezon Finali, bittiyse Final oluyor. İzlendi, Sezon Finali ve Final üçü de izlendi sayılıyor: istatistikler, ödüller, Aklımda, Ne İzlesem, Evrenler ve Nook hepsini tanıyor.'),
      tt('yeni: Sezon Finali\'ndeki bir dizi bittiğinde (TMDB\'de bitti ya da iptal edildi olunca) kendiliğinden Final oluyor. Yeni bölüm çıkınca eskisi gibi İzleniyor\'a geçiyor.'),
      tt('yeni: Sağlık Kontrolü\'nde "İzlendi olan diziler" listesi: eski dizilerini tek tuşla Sezon Finali ya da Final\'e geçirebilirsin (hangisine geçeceği yanında yazıyor).'),
      tt('yeni: Sağlık Kontrolü\'nde "Eşleşmesi şüpheli kayıtlar". Her kaydın Türkçe adı, orjinal adı, yılı ve film/dizi bilgisi bağlı olduğu TMDB yapımıyla karşılaştırılıyor; aktarımda yanlış çekilmişleri buluyor. "Yeniden eşleştir" ile doğrusunu seçebilir, "TMDB\'deki adları yaz" ile adları düzeltebilir ya da "Doğru" diyebilirsin.'),
      tt('değişti: "İzlenmiş ama bölümleri tarihsiz diziler" listesinde her dizinin altında kendi izleme tarihi yazıyor, böylece yılını görüp yazabilirsin. İzlenecek ama izleme tarihi olan diziler de bu listede; üstteki düğmelerle izleme tarihi olanları, olmayanları ya da İzlenecek olanları ayrı görebilirsin.'),
      tt('değişti: "İzlenecek ama izleme tarihi var" listesinde girilmiş tarihler, "İzlendi ama izleme tarihi yok" listesinde film mi dizi mi olduğu yazıyor.'),
      tt('yeni: Dizilerde de Süre doluyor: bir bölümün ortalama süresi. Arşiv tablosunda "45 dk/bölüm" diye görünüyor. Toplam izleme süresine sadece filmler giriyor.'),
      tt('duz: Sinopsis TMDB\'de Türkçe yazılmamışsa boş kalıyordu. Artık sırayla TMDB\'nin başka çevirilerine, Türkçe Vikipedi\'ye, TMDB\'nin İngilizcesine ve (dizilerde) TVmaze\'e bakılıyor; Türkçesi bulunamayıp başka dilde bulunan sinopsis Türkçeye çevrilip yazılıyor.'),
    ],
    visuals: [
      { caption: tt('1 dizi sürüyorsa Sezon Finali · 2 bittiyse Final · 3 üçü de izlendi sayılır'), Visual: SezonFinaliVisual },
      { caption: tt('1 arşivdeki adlar bağlı yapımla karşılaştırılır · 2 yeniden eşleştir, adları yaz ya da doğru de'), Visual: ArsivDogrulaVisual },
      { caption: tt('1 sinopsis için TMDB dışında da bakılır · 2 dizide Süre bölüm başına'), Visual: KaynaklarVisual },
    ],
  },
  {
    version: 'v1.23.14',
    date: tt('13 Kasım 2026'),
    title: tt('Sağlık Kontrolü: eksikleri toplu düzelt'),
    items: [
      tt('yeni: Sağlık Kontrolü\'nde "Eksik bilgisi olan kayıtlar" için iki toplu düğme var. "TMDB\'de yeniden bak" eksik kayıtları sırayla, daha önce eşleştikleri yapımla yeniden dolduruyor; TMDB\'de gerçekten olmayanlar eksik listesinden çıkıp "TMDB\'de olmayan bilgiler"e geçiyor. İstersen yarıda durdurabilirsin.'),
      tt('yeni: "Hepsini yok say" listedeki bütün kayıtların eksik alanlarını tek seferde "bir daha sorma" yapıyor; "Sorulmayanlar"dan geri açabilirsin.'),
    ],
    visuals: [{ caption: tt('1 tarihsiz bölümü olan dizileri ve sezonları seç · 2 ne zaman izlediğini ver · 3 TMDB\'de olmayanlar ayrı durur'), Visual: SaglikTarihsizVisual }],
  },
  {
    version: 'v1.23.13',
    date: tt('13 Kasım 2026'),
    title: tt('Ödüller, yeni Sağlık Kontrolü ve aboneliklerin'),
    items: [
      tt('yeni: İzledikçe kart paketi kazanıyorsun. Her 4 bölümde Bronz, her bitirdiğin filmde Gümüş, sinemada izleyince (ve her 10 filmde, 40 bölümde) Altın paket. Sadece özelliği açtığın günden sonra izlediklerin sayılıyor. Ayarlar › Profil\'den "Ödüller" ile açılıyor, varsayılan kapalı.'),
      tt('yeni: Koleksiyon\'da Ödüller sekmesi. Paketin üst kenarını fareyle soldan sağa sürükleyerek yırtıyorsun (ya da pakete tıkla, kendisi yırtılsın). İçinden 5 kart çıkıp yelpaze gibi açılıyor, tek tek çeviriyorsun. Nadir kartların arkası çevirmeden önce parlıyor, efsanevi olan havaya kalkıp titriyor.'),
      tt('yeni: Kartlardan izlediğin yapımların film kartları çıkıyor; nadirliği o yapıma verdiğin puandan geliyor (7+ nadir, 8.5+ epik, 9.5+ efsanevi). Bazıları parlak çıkıyor. Topladıkların albümde duruyor, tıklayınca büyüyor.'),
      tt('yeni: Paketten avatar çerçeveleri (taktığın sağ üstteki avatarında görünür), kart arkaları ve yeni bir bilet tasarımı (Neon) da çıkıyor.'),
      tt('yeni: Elindeki bir ödül tekrar çıkarsa makaraya dönüyor; makarayla paket alabiliyorsun. 10 paket üst üste epik çıkmazsa bir sonrakinde epik garanti. Yeni paket kazanınca küçük bir bildirim geliyor.'),
      tt('yeni: Sağlık Kontrolü\'nde "İzlendi ama bölümleri tarihsiz diziler" listesi. Dizileri tek tek ya da hepsini seçebilir, istersen sadece bazı sezonlarını işaretleyebilirsin; sonra bir gün, bir yıl, "Kaydın izleme tarihinden" (tarih aralığıysa bölümler o günlere sırayla dağıtılır) ya da "Hatırlamıyorum" dersin. Bu sırada dizinin durumu ve izleme tarihi değişmez, yeni izleme tarihi eklenmez.'),
      tt('değişti: Sağlık Kontrolü\'nde TMDB\'de gerçekten olmayan bilgiler (ör. yönetmeni yok) artık eksik diye görünmüyor; ayrı bir "TMDB\'de olmayan bilgiler" listesinde duruyor. Toplu ya da tek güncellemede yeniden bakılıyor, TMDB\'ye eklenirse kendiliğinden doluyor.'),
      tt('değişti: Sağlık Kontrolü\'ndeki listeler alfabetik sırada.'),
      tt('yeni: Abonelik sayfasında abone olduğun platformları işaretleyebiliyorsun. Aboneliklerinle kaç yapımı izleyebileceğin yazıyor; öneri, aboneliklerinde olmayanlar için en çok işine yarayacak platform oluyor.'),
      tt('değişti: Arşiv tablosundaki "Cilalı" görünüm (✦ düğmesi) kaldırıldı; tablo hep sade görünümde.'),
      tt('duz: Arşiv tablosunda seçtiğin sıralama (ör. başlığa göre) başka sayfaya gidip dönünce sıfırlanıyordu; artık hatırlanıyor.'),
      tt('duz: Sezonu izlendi yaparken açılan "Ne zaman izledin?" menüsünün arka planı yoktu, arkadaki yazılarla karışıyordu.'),
      tt('duz: Mükerrer kayıt kontrolü vizyon yılına bakmıyordu; aynı adlı yeniden çekimler (ör. Dune 1984 ve 2021) mükerrer sanılabiliyordu.'),
      tt('duz: Arşive yeni bir yapım ekleyip adını küçük harflerle yazınca ilk "Güncelle" adı TMDB\'deki yazımla düzeltiyor; sonra adı kendin değiştirirsen "Güncelle" artık ona dokunmuyor.'),
    ],
    visuals: [
      { caption: tt('1 paketi yırt · 2 kartlar yelpaze gibi açılır · 3 film kartı albümü · 4 avatar çerçeveleri'), Visual: OdulPaketVisual },
      { caption: tt('1 ilk Güncelle adı düzeltir · 2 sonra senin yazdığın ad kalır'), Visual: AdDuzeltVisual },
      { caption: tt('1 tarihsiz bölümü olan dizileri ve sezonları seç · 2 ne zaman izlediğini ver · 3 TMDB\'de olmayanlar ayrı durur'), Visual: SaglikTarihsizVisual },
    ],
  },
  {
    version: 'v1.23.12',
    date: tt('13 Kasım 2026'),
    title: tt('Biletlerim: yeni tasarımlar, görselini sen seç'),
    items: [
      tt('yeni: Biletin görselini sen seçiyorsun. Düzenle\'de yapımın TMDB\'deki sahneleri ve afişleri listeleniyor; birine tıklayınca bilete o geliyor. Seçtiğin görsel bilgisayara indiriliyor, internet olmadan da görünüyor.'),
      tt('yeni: Önizlemedeki görseli fareyle sürükleyerek konumlayabilir, alttaki çubukla yakınlaştırabilirsin (ör. karakterin yüzü kesik kalmasın). Sıfırla eski haline döndürür.'),
      tt('yeni: Üç bilet tasarımı var: Sinema (yapımın görseli ve beyaz koçan), Klasik (krem kağıt, bordo mürekkep, çerçeveli afiş ve damga) ve Altın (siyah zemin, altın varak yazılar ve çerçeve). Her bilet için ayrı seçilir.'),
      tt('yeni: Sinema ve Altın biletlerin koçanında yanardöner bir hologram mühür var; büyütüp fareyle oynatınca renkleri dönüyor. Altın yazılar da ışıkla parlıyor.'),
      tt('değişti: Biletlerim duvarı yenilendi: yıllar dikey etiketle yan yana diziliyor, az biletli yıllar boşluk bırakmıyor. Biletin altında koleksiyon numarası, tarihi ve sineması yazıyor; üstüne gelince düzelip parlıyor. Üstteki kartta son üç biletin yelpaze gibi duruyor.'),
      tt('değişti: Büyütülen biletin arkasında kendi renginde hafif bir ışık var, üstünde numarası ve tarihi yazıyor. Fiyat yalnızca sayıysa yanına ₺ ekleniyor.'),
    ],
    visuals: [{ caption: tt('1 TMDB görselleri · 2 sürükleyerek konumla ve yakınlaştır · 3 Sinema / Klasik / Altın tasarımı'), Visual: BiletTasarimVisual }],
  },
  {
    version: 'v1.23.11',
    date: tt('13 Kasım 2026'),
    title: tt('Koleksiyon › Biletlerim: sinema biletlerin'),
    items: [
      tt('yeni: Koleksiyon\'da yeni bir bölüm var: Biletlerim. Sinemada izlediklerinin koleksiyonluk biletleri yıllara göre bir albüm gibi diziliyor; üstte kaç bilet biriktirdiğin, bu yıl kaç kez gittiğin, en sık gittiğin sinema ve en çok kiminle gittiğin yazıyor.'),
      tt('yeni: Bir bilete tıklayınca bulunduğu yerden ekranın ortasına büyüyor. Fareyle oynatınca hafifçe yatıyor ve üstünde ışık geziyor; tıklayınca ya da Boşluk ile çevrilip arkası görünüyor. ← → ile diğer biletlere geçebilirsin.'),
      tt('yeni: Ön yüzde yapımın görseli ve logosu, tarih, seans ve sinema; yırtılabilir koçanda salon, koltuk ve barkod. Arka yüzde bütün bilgiler, notun ve biletin koleksiyon numarası.'),
      tt('yeni: Bilet eklemek için yapımın detayındaki "Sinemada izledim" düğmesine bas ya da Biletlerim\'deki "Bilet ekle"yi kullan. Tarih, seans, sinema, salon, koltuk, format (IMAX, 3D…), kiminle gittiğin, fiyat ve kısa bir not yazabilirsin; istersen gerçek biletinin önünün ve arkasının fotoğrafını da yükleyebilirsin.'),
    ],
    visuals: [{ caption: tt('1 Koleksiyon\'da Biletlerim · 2 yıllara göre biletler · 3 büyüyüp çevrilen bilet · 4 detaydaki "Sinemada izledim"'), Visual: BiletlerimVisual }],
  },
  {
    version: 'v1.23.10',
    date: tt('13 Kasım 2026'),
    title: tt('Profil menüsünde Flashback hizalandı'),
    items: [tt('duz: Profil menüsünde Flashback satırı diğerlerinden biraz içeride ve daha büyük duruyordu; artık aynı hizada.')],
    visuals: [{ caption: tt('1 Flashback diğer satırlarla aynı hizada'), Visual: FlashbackHizaVisual }],
  },
  {
    version: 'v1.23.9',
    date: tt('13 Kasım 2026'),
    title: tt('Yeni paylaş kartı ve sade giriş animasyonları'),
    items: [
      tt('yeni: Paylaş kartı baştan yapıldı: Hikâye, Gönderi ve Yatay biçimleri; Afiş, Sahne, Bilet ve Sade temaları. Renkler yapımın afişinden geliyor, Sahne temasında yapımın kendi logosu kullanılıyor.'),
      tt('yeni: Kartta neyin görüneceğini sen seçiyorsun: puanın, yıl/süre/tür, izleme tarihin, profilin ve tek cümlen; üstte "öneriyor", "izledi" ya da hiçbir şey. Seçimlerin hatırlanıyor.'),
      tt('yeni: Kartı PNG olarak indirebilir ya da panoya kopyalayıp doğrudan bir sohbete yapıştırabilirsin.'),
      tt('iyi: Giriş animasyonları sadeleşti: projektör, geri sayım ve perde yerine kısa ve sakin üç açılış geldi: İmza, Işık ve Odak. Eskilerden birini seçtiysen İmza oynar.'),
      tt('iyi: Giriş sesi artık tek, yumuşak ve yankılı bir akor.'),
    ],
    visuals: [
      { caption: tt('1 dört tema · 2 biçim · 3 kartta görünecekler · 4 indir ya da kopyala'), Visual: PaylasKartVisual },
      { caption: tt('1 İmza · 2 Işık · 3 Odak'), Visual: GirisSadeVisual },
    ],
  },
  {
    version: 'v1.23.8',
    date: tt('13 Kasım 2026'),
    title: tt('Arşiv tablosu yine açılıyor'),
    items: [
      tt('duz: Arşiv tablosu açılırken sayfa boş kalıyordu (v1.23.4\'teki "Yeni ekle" kısayolu yüzünden). Düzeldi.'),
    ],
    visuals: [{ caption: tt('1 arşiv tablosu yine açılıyor'), Visual: TabloAcilisVisual }],
  },
  {
    version: 'v1.23.7',
    date: tt('13 Kasım 2026'),
    title: tt('İstatistikler\'deki ısı haritası takvimle aynı'),
    items: [
      tt('duz: İstatistikler\'deki yıl ısı haritası sadece İzleme Tarihi\'ne bakıyordu, dizinin yalnızca bitirdiğin günü sayılıyordu; takvimde dolu görünen günler haritada boş kalıyordu. Artık bölüm tikleri de sayılıyor, bir güne gelince "1 yapım · 6 bölüm" gibi yazıyor.'),
      tt('iyi: Isı haritasında tek bir çok yoğun gün (ör. bölüm maratonu) artık diğer bütün günleri soluk bırakmıyor; renkler günlerin çoğuna göre ayarlanıyor.'),
    ],
    visuals: [{ caption: tt('1 bölüm izlediğin günler artık dolu · 2 güne gelince yapım ve bölüm sayısı'), Visual: IsiHaritaBolumVisual }],
  },
  {
    version: 'v1.23.6',
    date: tt('13 Kasım 2026'),
    title: tt('Başarımlar: 29 rozet, süslü madalyalar ve ilgili yapımlar'),
    items: [
      tt('yeni: 15 yeni rozet: Uzun Soluklu, Arşivci, Gülme Krizi, Uzay Yolcusu, Çizgi Kalpli, Dedektif, Adrenalin, Romantik, Meraklı, Yerli Malı, Klasikçi, Vizyon Avcısı, Acımasız, Yılın İzleyicisi ve Ayın Yıldızı. Rozetler İzleme, Türler, Keşif, Puanlar ve Alışkanlıklar diye gruplandı.'),
      tt('iyi: Madalyalar seviyeyle süsleniyor: bronzda kurdele, gümüşte defne dalları, altında arkada dönen ışınlar ve tepede yıldız. Kilitli olanlarda kilit var.'),
      tt('yeni: Bir rozete tıklayınca penceresi açılıyor: ne için verildiği (ör. "En çok bölüm izlediğin gün: 04.09.2019, 67 bölüm"), üç seviyenin hedefleri ve kazanılma tarihleri, altında da o rozete sayılan yapımların afişleri. Afişe tıklayınca yapımın detayı açılıyor.'),
      tt('duz: Bitmiş rozetlerde ne için verildiği görünmüyordu; artık hedefi ve "Tamamlandı" yazıyor.'),
    ],
    visuals: [{ caption: tt('1 bronz, gümüş, altın madalyalar · 2 bitmiş rozetin açıklaması · 3 rozet penceresi ve seviyeler · 4 rozete sayılan yapımlar'), Visual: BasarimDetayVisual }],
  },
  {
    version: 'v1.23.5',
    date: tt('13 Kasım 2026'),
    title: tt('Ekstralar yerlerine taşındı, yeni açılış ve giriş animasyonları'),
    items: [
      tt('iyi: Ekstralar sekmesi kalktı, ayarlar ilgili yerlerine taşındı: Ne İzlesem ayarları Ana Sayfa Ayarları › Ne İzlesem\'de, profil fotoğrafı ve profil menüsündeki sayfalar Profil Ayarları\'nda, oyuncu takibi ve haftalık özet Uygulama Ayarları\'nda. Giriş animasyonu, açılış penceresi ve Kim izliyor geçişi için yeni Açılış sekmesi var.'),
      tt('yeni: Açılış penceresi yenilendi: arkada dolaşan ışıklar ve yıldız tozları, yaylanarak gelen logo ve yayılan halkalar, harf harf gelen ARGUS yazısı, logonun üstünden geçen ışık. ARGUS penceresi artık açılış penceresi kapanmadan gelmiyor: açılış penceresi logo büyüyüp parlarken soluyor, sonra uygulama açılıyor.'),
      tt('yeni: Giriş animasyonları baştan yapıldı: yeni ARGUS göz açılışı (karanlıkta bir çizgi, göz açılır, iris döner, göz kırpınca logo gelir), sinema projektörü (salona vuran ışık, toz zerreleri, perdede titreyen eski film), film geri sayımı (akan film şeridi, 3-2-1 ve bip, film yanığıyla logo) ve tiyatro perdesi (saçaklı kadife perde, spot ışığı). "Sırayla" seçersen her açılışta sıradaki oynar, "Rastgele" de var; Açılış sekmesinden hepsini hemen izleyebilirsin.'),
      tt('iyi: Profil seçince avatarın ekrana yayılması yenilendi: diğer profiller geri çekiliyor, avatar ortaya gelip kendi renginde parlıyor, "Hoş geldin" yazıyor, bir halka yayılıyor ve avatar bütün ekranı kaplayarak ana sayfaya dönüşüyor.'),
      tt('iyi: Yeni profil menüsü artık herkeste, ayrı bir seçenek değil.'),
      tt('iyi: Başarımlar yenilendi: emojiler yerine madalyalar, her rozetin bronz, gümüş ve altın seviyesi var; sıradaki seviyeye ilerleme halkası, "Yakında" listesi ve Açtıklarım / Devam edenler süzgeci. İki yeni rozet: Film Kurdu ve Bölüm Avcısı.'),
      tt('yeni: Sahneden bil artık gerçekten sahne gösteriyor: arşivindeki yapımların TMDB\'deki yazısız film kareleri geliyor. Kolay, Normal (yakından başlayıp uzaklaşır) ve Zor (bulanık, siyah beyaz) zorluk, "Başka sahne" düğmesi, arka arkaya bildikçe büyüyen çarpan ve tur sonunda bütün sahneler.'),
      tt('iyi: Detay penceresindeki paylaşım kartı düğmesi artık "Aklımda tut"un yanında, emojisiz bir "Paylaş" düğmesi.'),
      tt('iyi: Yıllık hedef ana sayfadan kalktı, İstatistikler\'in en üstünde; hedefi oradan koyup değiştirebilirsin.'),
      tt('iyi: Kaldırıldı: açılış penceresindeki "bugünün haberi", mevsimlik dokunuşlar ve gelişmiş arama.'),
    ],
    visuals: [
      { caption: tt('1 Sırayla seçeneği · 2 Şimdi izle · 3 ARGUS göz açılışı · 4 sinema projektörü'), Visual: GirisAnimVisual },
      { caption: tt('1 bronz, gümüş, altın madalyalar · 2 seviye çizgileri · 3 gerçek sahne · 4 dört şık'), Visual: BasarimSahneVisual },
      { caption: tt('1 Aklımda tut ve Paylaş yan yana · 2 yıllık hedef İstatistikler\'de'), Visual: PaylasHedefVisual },
    ],
  },
  {
    version: 'v1.23.4',
    date: tt('13 Kasım 2026'),
    title: tt('Ekstralar: isteğe bağlı 25 yenilik'),
    items: [
      tt('yeni: Ayarlar\'da yeni Ekstralar sekmesi: aşağıdaki yeniliklerin hepsi isteğe bağlı, hepsi kapalı başlıyor. İstediğini oradan aç.'),
      tt('yeni: Ne İzlesem\'e dört yeni seçim animasyonu: çark, slot makinesi, kart destesi ve film şeridi (ya da her seferinde farklısı).'),
      tt('yeni: Ne İzlesem\'de üç aday modu (istemediğini ✕ ile ele, son kalan seçilir) ve başlamadan önce "bu akşam" soruları: kiminle, ne kadar vaktin var, nasıl hissetmek istiyorsun.'),
      tt('yeni: Ne İzlesem sonucunda "şimdi başlarsan bitiş: 23:47" ve neden seçildiği; Boşluk tuşu tekrar getirir.'),
      tt('yeni: Açılışta seçilebilir giriş animasyonu (sinema, eski film geri sayımı, perde) ve isteğe bağlı giriş sesi. Açılış penceresinde logo çizilerek geliyor, arkada afişlerin akıyor ve beklerken bugünün haberi (yeni bölüm, geçen yıl bugün, evren turunda sıradaki) görünüyor.'),
      tt('yeni: "Kim izliyor?" ekranında seçtiğin avatar büyüyerek ana sayfaya dönüşüyor. Mevsimlik dokunuşlar: kışın kar, Cadılar Bayramı\'nda yarasalar, yılbaşında yıldızlar.'),
      tt('yeni: Yeni profil menüsü: bu ayın özeti ve üst üste izleme serin, Ne İzlesem / Bugün izledim / Yeni ekle / Takvim kısayolları, gruplu bağlantılar, klavye kısayolları (G sonra harf, Ctrl+virgül, Alt+1/2/3 ile profil) ve yeni bir şey olunca mavi nokta.'),
      tt('yeni: Gelişmiş arama: son aramalar, ">" ile sayfalar ve işler, arşivinde yoksa TMDB\'den tek tıkla ekleme, "korku 2010 8+" gibi akıllı arama, "sehir" yazınca "Şehir"i de bulma, ok tuşları ve Enter.'),
      tt('yeni: Profil fotoğrafı: son izlediğine ve puanına göre ifade değiştiren canlı duygu avatarı, Duygular / Kahramanlar sekmeleri ve sana uygun kahraman, fotoğrafı kırpıp yakınlaştırma, afişlerden ve oyunculardan avatar seçme, izledikçe kazanılan bronz / gümüş / altın / neon çerçeve.'),
      tt('yeni: Birlikte izle: başka bir profille ortak izlenecekleriniz, onun sevip senin izlemediklerin ve "İkimiz için seç". Zevk uyumu: puan uyumu yüzdesi, en çok anlaştığınız ve anlaşamadığınız yapımlar, "Bunu ona öner".'),
      tt('yeni: Başarımlar: 14 kalıcı rozet; yenisini kazanınca bildirim. Sahneden bil: arşivindeki görsellerle bulanık başlayan tahmin oyunu ve profil rekorları.'),
      tt('yeni: Yıllık hedef halkası (ana sayfada), oyuncu ve yönetmen takibi (yeni filmi duyurulunca bildirim), dizi bitirme planı (kalan bölümler günlere bölünür, takvimde görünür), Pazar akşamı haftalık özet ve paylaşmak için "Bunu izle!" kartı.'),
      tt('yeni: Profillere PIN kilidi ve çocuk profili (13+ ve üstü yaş sınırlı yapımlar görünmez): profil düzenleme penceresinde.'),
    ],
    visuals: [
      { caption: tt('1 Ayarlar › Ekstralar · 2 her yenilik ayrı açılıp kapanır'), Visual: EkstralarVisual },
      { caption: tt('1 çark · 2 slot makinesi · 3 üç aday'), Visual: NeIzlesemEkstraVisual },
      { caption: tt('1 bu ayın özeti · 2 hızlı işlemler · 3 Birlikte izle · 4 Başarımlar'), Visual: MenuEkstraVisual },
    ],
  },
  {
    version: 'v1.23.3',
    date: tt('13 Kasım 2026'),
    title: tt('Arayüz cilası: bütün sayfalar yenilendi'),
    items: [
      tt('iyi: Üst menüde seçili sayfa artık kutu içinde değil; altında sayfalar arasında kayan parlak bir çizgi var. Menü aşağı kayınca buzlu cam gibi oluyor. Arama her yerden Ctrl+K ile de açılıyor.'),
      tt('iyi: Durumlar her yerde aynı renkte: İzlendi yeşil, İzlenecek turuncu, Yarım mavi, İzleniyor sarı. Başlarındaki noktadan anlaşılıyor; İzleniyor\'un noktası nabız gibi atıyor.'),
      tt('yeni: Ana Sayfa Ayarları › Vitrin\'de "Vitrin süsleri" (isteğe bağlı): 3 satırlık özet, "Aklımda tut" düğmesi, yavaşça yakınlaşan görsel, dolan slayt çizgileri ve fragman durunca siyah kare yerine görsel. Sinema görünümünde satırlar vitrinin altına biraz biniyor.'),
      tt('yeni: "Kaldığın yerden" satırı (isteğe bağlı, Ana Sayfa Ayarları › Satırlar): İzleniyor ve Yarım olanlar geniş kartla, altında ne kadar ilerlediğini gösteren çizgiyle.'),
      tt('yeni: Ana sayfada afişin üstüne gelince büyüyen kartta tek tıkla "Aklımda tut" düğmesi.'),
      tt('iyi: Takvim: günde tek bir şey izlediysen görselli büyük kartla görünüyor; vizyona girenler tek küçük satırda ("4 vizyon"), tıklayınca açılıyor. Bugün üstten parlıyor, hafta sonları hafif tonlu. Ayın üstünde her günün ne kadar dolu olduğunu gösteren ısı şeridi var.'),
      tt('iyi: İstatistikler: sayı kartlarında ikon, renk ve son 12 ayın küçük çizgisi; geçen yılın aynı dönemiyle karşılaştırma. Aylık grafikte bu ay parlıyor, ortalama kesik çizgiyle görünüyor, sayılar üstüne gelince çıkıyor. Yeni: bütün yılın ısı haritası ve kategori halkası.'),
      tt('iyi: Aklımda: sınıra kadar boş yuvalar, her afişte "kaç gündür aklında" etiketi (30 günü geçince kırmızı), düğmeler afişin üstüne gelince çıkıyor.'),
      tt('iyi: Koleksiyon: sembolün çevresinde serinin kaçını izlediğini gösteren halka; raf sembolün renginde hafifçe parlıyor.'),
      tt('iyi: Evrenler: kartlar kendi renginde parlıyor, yüzdeli halka ve sıradaki yapımın afişi kartta. Evren detayında başlık kutusunun sağında sıradaki yapımın görseli, afişlerin üstünde yıllara yayılan zaman çizgisi.'),
      tt('yeni: Abonelik: "Sırayla al" 3 aylık plan (her ay öncekilerde olmayanlara göre) ve bütün platformlar yan yana renkli çubuklarla.'),
      tt('iyi: Flashback\'te rakamlar sayarak geliyor, ekran süresi kartında ay ay grafik var.'),
      tt('yeni: Ayarlar\'da arama kutusu ("yedek" yaz, ilgili ayara git) ve son eklenen afişlerle, durum dağılımıyla dolu arşiv kartı.'),
      tt('iyi: Yardım Merkezi\'nde solda yapışkan içindekiler ve klavye kısayolları bölümü. Yama Notları dikey zaman çizgisinde; her madde Yeni, İyileştirme ya da Düzeltme etiketli ve süzülebiliyor.'),
      tt('yeni: Arşiv tablosunda isteğe bağlı "Cilalı" görünüm (araç çubuğundaki ✦ düğmesi): türler renkli nokta ve tam adla, puan kırmızıdan yeşile dönen renkte ve çubukla.'),
      tt('iyi: Yükleme iskeletlerinin üstünden ışık geçiyor; "Kim izliyor?" ekranında profil üstüne gelince yaylanıp resminin renginde parlıyor.'),
    ],
    visuals: [
      { caption: tt('1 kısa özet · 2 Aklımda tut · 3 dolan slayt çizgisi · 4 satırlar vitrine biniyor'), Visual: VitrinSusVisual },
      { caption: tt('1 ilerleme çizgisi · 2 üstüne gelince oynat'), Visual: KaldiginYerdenVisual },
      { caption: tt('1 ısı şeridi · 2 günün kahramanı · 3 vizyonlar tek satır · 4 bugün'), Visual: TakvimCilaVisual },
      { caption: tt('1 bu ay · 2 ortalama · 3 yıl ısı haritası · 4 kategori halkası'), Visual: IstatistikCilaVisual },
      { caption: tt('1 evren halkası · 2 sıradaki · 3 koleksiyon halkası · 4 zaman çizgisi'), Visual: EvrenCilaVisual },
      { caption: tt('1 Cilalı görünüm düğmesi · 2 renkli türler · 3 renkli puan çubuğu'), Visual: TabloCilaVisual },
    ],
  },
  {
    version: 'v1.23.2',
    date: tt('13 Kasım 2026'),
    title: tt('Evrenler: fazsız tek liste'),
    items: [
      tt('Çıkış sırasında yapımlar artık fazlara ve ayrı yan yapım bölümlerine ayrılmıyor: hepsi tarihine göre tek listede. Yan yapımlar ana yapımların arasına giriyor; afişlerindeki "yan" etiketinden, ana hikâyeye katkısı olmayanlar da "atlanabilir" yazısından anlaşılıyor.'),
    ],
    visuals: [{ caption: tt('1 hepsi tarihine göre tek listede · 2 yan yapımlar etiketli'), Visual: FazsizVisual }],
  },
  {
    version: 'v1.23.1',
    date: tt('12 Kasım 2026'),
    title: tt('Yarım kalan film: kaldığın yer ve başlangıç–bitiş tarihi'),
    items: [
      tt('Nook izlerken bir filmi yarıda bırakırsan kaldığın dakika detay penceresinin İzleme kartında görünüyor: kaçıncı dakikada kaldığın, filmin ne kadarını izlediğin ve hangi gün. Film bitince kendiliğinden siliniyor; istersen ✕ ile sen de silebilirsin.'),
      tt('Yarım kalan filme başka bir gün devam edince tekrar izleme sayılmıyor: aynı izleme başlangıç–bitiş tarihi oluyor (ör. 09.11 → 12.11).'),
    ],
    visuals: [{ caption: tt('1 detayda kaldığın yer · 2 iki günde izlenen film tek izleme'), Visual: KaldiginYerVisual }],
  },
  {
    version: 'v1.23',
    date: tt('12 Kasım 2026'),
    title: tt('Aklımda: "bunu izlesem mi?" dediklerini kaybetme'),
    items: [
      tt('Bir yapımın detay penceresinde "Aklımda tut" düğmesi var: tek tıkla not edersin, bir daha aklından çıkmaz. İzlediklerin, yarım kalanlar ve izleneceklerin hepsi eklenebilir.'),
      tt('Arşivinde olmayan yapımlar da eklenebiliyor: Benzer İçerikler, Ne İzlesem, oyuncu sayfası, Evrenler ve Takvim\'deki önizleme pencerelerinde de aynı düğme var. Sonradan arşive eklersen listede kalıyor.'),
      tt('Ana sayfada "Aklında kalanlar" satırı: en son eklediklerin. Boşsa görünmüyor; Ana Sayfa Ayarları\'ndan kapatılabilir ve sırası değiştirilebilir.'),
      tt('Profil menüsünde yeni Aklımda sayfası: hepsi bir arada, İzlenecek / Yarım kalan / İzlendi / Arşivinde yok diye süzülüyor. Arşivde olmayanı tek tıkla İzlenecek\'e alabilir ya da listeden çıkarabilirsin.'),
      tt('Aklımda\'nın bir sınırı var (başta 20 yapım): liste dolunca yenisini eklemek için önce birini çıkarman gerekiyor, böylece liste şişip unutulmuyor. Sınırı Aklımda sayfasından 10, 20, 30, 50 ya da sınırsız yapabilirsin; arşivden sildiğin yapımlar listeden de düşüyor.'),
      tt('Telefonda da çalışıyor, PC yokken eklediklerin bağlanınca bilgisayara geçiyor.'),
    ],
    visuals: [{ caption: tt('1 Aklımda tut · 2 ana sayfada Aklında kalanlar · 3 Aklımda sayfasında süzgeçler'), Visual: AklimdaVisual }],
  },
  {
    version: 'v1.22',
    date: tt('11 Kasım 2026'),
    title: tt('Evrenler kendiliğinden güncelleniyor: yeni filmler, yeni sezonlar, ertelenen tarihler'),
    items: [
      tt('Evrenler artık her hafta TMDB\'ye bakıyor ve evrene yeni bir film ya da dizi duyurulmuşsa sormadan ekliyor: Marvel ve yeni DC evreninde TMDB\'nin evren etiketiyle, Star Wars\'ta Lucasfilm yapımlarından, Orta Dünya ve Büyücülük Dünyası\'nda film serilerinden. Belgeseller, kamera arkası, LEGO ve kısa filmler eklenmiyor; eski DC evreni kapandığı için ona bir şey eklenmiyor.'),
      tt('Listedeki dizilerin yeni sezonları da kendiliğinden ekleniyor (ör. Your Friendly Neighborhood Spider-Man 2. sezon); önceki sezonun yan yapım ve atlanabilir işaretini alıyor.'),
      tt('Henüz çıkmamış yapımların tarihi ertelenir ya da öne alınırsa güncelleniyor; "Untitled X-Men Film" gibi geçici adlar gerçek adı açıklanınca değişiyor.'),
      tt('Eklenen her yapım için zile bildirim düşüyor; basınca Evrenler\'de kartına gidiyor. Yeni yapım hikâye sırasında tarihine göre yerleşiyor.'),
      tt('Evrenler sayfasında son kontrol tarihi ve "Şimdi kontrol et" düğmesi var. Yanlış eklenen bir yapımı kartın ok menüsündeki "Listeden çıkar" ile kaldırabilirsin. İlk kontrolde Black Panther 3, Ghost Rider, yeni X-Men filmi, Your Friendly Neighborhood Spider-Man 2. sezon ve Star Wars: Starfighter eklendi.'),
    ],
    visuals: [{ caption: tt('1 her hafta kendiliğinden · 2 yeni yapım listede · 3 zile bildirim · 4 yanlışsa listeden çıkar'), Visual: EvrenOtoVisual }],
  },
  {
    version: 'v1.21.5',
    date: tt('10 Kasım 2026'),
    title: tt('Evrenler: Marvel\'a eski Spider-Man\'ler, X-Men ve Deadpool filmleri, One-Shot\'lar'),
    items: [
      tt('Marvel Sinematik Evreni\'ne MCU\'ya bağlanan diğer Marvel filmleri yan yapım olarak eklendi; her biri kendi başlığıyla ve hikâye sırasında yerinde:'),
      tt('Sony Spider-Man filmleri: Tobey Maguire\'lı 3 film ve Andrew Garfield\'lı 2 film Eve Dönüş Yok\'tan önce (o filmin "Bunu izlemeden önce" listesinde de varlar), Venom filmleri, Morbius, Madame Web ve Kraven.'),
      tt('Fox Marvel filmleri: bütün X-Men serisi, Deadpool 1–2, Logan, Blade üçlemesi, Elektra ve 2005–2007 Fantastik Dörtlü, Deadpool & Wolverine\'den önce (Deadpool 1–2 onun için şart).'),
      tt('Marvel One-Shot kısa filmleri (Danışman, Thor\'un Çekici, 47. Eşya, Ajan Carter, Yaşasın Kral) olayların geçtiği yerde.'),
      tt('Ana hikâyeye katkısı olmayanlar "atlanabilir" işaretli; eski Spider-Man\'ler, X-Men 1–3, Geçmiş Günler Gelecek, Deadpool 1–2 ve Logan işaretsiz.'),
    ],
    visuals: [{ caption: tt('1 Sony Spider-Man · 2 Fox X-Men, Deadpool, Blade · 3 One-Shot kısa filmleri (sarı çizgi: atlanabilir)'), Visual: MarvelFilmleriVisual }],
  },
  {
    version: 'v1.21.4',
    date: tt('10 Kasım 2026'),
    title: tt('Evrenler: atlanabilir yapımlar, yarıda kalan yapım sıradaki; detayda evren düğmesi ve tam çıkış tarihi'),
    items: [
      tt('Evrenler\'de ana hikâyeye katkısı olmayan yapımların kartında "atlanabilir" işareti var: atlarsan bir şey kaçırmazsın. Marvel\'da I Am Groot, What If...?, Werewolf by Night, Marvel Zombies, X-Men \'97, Netflix dizilerinden Jessica Jones, Luke Cage, Iron Fist, Defenders ve bütün Marvel Television dizileri (S.H.I.E.L.D. dahil); Star Wars\'ta Visions, Resistance ve Tales kısaları; Orta Dünya\'da Rohirrim\'in Savaşı. Daredevil ve Punisher, Born Again devam ettirdiği için işaretsiz.'),
      tt('İzleme turunda durumu İzleniyor ya da Yarım olan bir film artık bitmiş sayılmıyor: tarihi turdan sonra olsa da "Sıradaki" o kalıyor. Yarıda bıraktığın bir dizi sezonu da varsa sıradaki olarak önce o gösteriliyor.'),
      tt('Detay penceresinde bir evrene ait yapımın etiketlerinin yanında evrenin düğmesi var (ör. MCU): basınca Evrenler\'de o yapımın kartına gidip vurguluyor.'),
      tt('Detay penceresinde çıkış tarihi sadece yıl olarak değil, tam tarih olarak görünüyor (ör. 12 Haziran 2008).'),
    ],
    visuals: [{ caption: tt('1 yarıda kalan sıradaki · 2 atlanabilir işareti · 3 tam çıkış tarihi · 4 evrene git'), Visual: EvrenDetayVisual }],
  },
  {
    version: 'v1.21.3',
    date: tt('10 Kasım 2026'),
    title: tt('Evrenler: Marvel\'a S.H.I.E.L.D. Ajanları, Agent Carter ve diğer Marvel Television dizileri'),
    items: [
      tt('Marvel Sinematik Evreni\'ne Marvel Television dizileri eklendi: S.H.I.E.L.D. Ajanları (7 sezon), Agent Carter (2 sezon), Inhumans, Runaways (3 sezon), Pelerin & Hançer (2 sezon) ve Helstrom. Her sezon ayrı bir kart.'),
      tt('Hikâye sırasında filmlerin arasına yerleştiler: Agent Carter ilk Captain America\'dan sonra, S.H.I.E.L.D.\'ın 1. sezonu Kış Askeri\'nden sonra, 2. sezonu Ultron\'dan önce, 3. sezonu İç Savaş\'tan önce, 5. sezonu Sonsuzluk Savaşı\'ndan hemen önce. Son iki sezonu filmlerden ayrıldığı için Endgame\'den sonra.'),
      tt('Marvel bu dizileri ana hikâyeden saymadığı için Netflix dizileri gibi "Yan yapımlar" altında, kendi başlıklarıyla duruyorlar; "Bunu izlemeden önce" penceresi de hangi sezondan önce neyin izlenmesi gerektiğini biliyor.'),
    ],
    visuals: [{ caption: tt('1 hikâye sırasında filmlerin arasında · 2 "Yan yapımlar" altında'), Visual: MarvelTvVisual }],
  },
  {
    version: 'v1.21.2',
    date: tt('10 Kasım 2026'),
    title: tt('Oynatılamayan fragman yerine başka fragman'),
    items: [
      tt('Bazı fragmanlar YouTube\'da başka sitelerde oynatılmaya kapalı ya da ülkemizde engelli olduğu için vitrinde, detay penceresinde ve kartların üzerinde "Video kullanılamıyor" yazıyordu. Artık o ekran hiç görünmüyor: ARGUS aynı yapımın sıradaki fragmanını (yoksa tanıtımını) buluyor ve onu oynatıyor.'),
      tt('Oynayabilecek başka fragman yoksa video hiç açılmıyor, kapak görseli kalıyor. Oynamayan fragman hatırlanıyor, bir dahakine doğrudan yedeği açılıyor.'),
    ],
    visuals: [{ caption: tt('1 bozuk fragman yerine sıradaki · 2 hiç yoksa kapak görseli'), Visual: FragmanYedekVisual }],
  },
  {
    version: 'v1.21.1',
    date: tt('10 Kasım 2026'),
    title: tt('Kendi ikonlarımız, yeni yazı tipi, açık temada düzeltmeler, ince kaydırma çubuğu, sayfa geçişleri'),
    items: [
      tt('Uygulamadaki emojilerin yerine ARGUS\'un kendi dolgulu ikonları geldi: puan yıldızları, oynat / durdur / ses düğmeleri, bildirim simgeleri, düzenle kalemleri, "Kim izliyor?" ekranındaki etiketler, takvimdeki vizyon ve seri simgeleri. Emojiler her bilgisayarda ve telefonda farklı görünüyordu; ikonlar her yerde aynı ve uygulamanın renklerine uyuyor.'),
      tt('Flashback hikâyesinin paylaşılan görselindeki puan yıldızları da aynı ikonla çiziliyor.'),
      tt('Profil fotoğrafına basınca açılan menünün ikonları (Arşiv Tablosu, Ayarlar, İstatistikler, Takvim, Koleksiyon, Evrenler, Abonelik, Flashback, Yardım Merkezi, Yama Notları ve Koyu / Açık tema), üst çubuktaki arama, Ne İzlesem ve bildirim zili, telefondaki alt menü (Ana Sayfa, Arşiv, Takvim, Ne İzlesem, Diğer) de dolgulu oldu. Menüde bir satırın üzerine gelince ikonu maviye dönüyor.'),
      tt('ARGUS\'un artık kendi yazı tipi var: Inter. Uygulamanın içinde duruyor; internet olmadan da her bilgisayarda ve telefonda aynı görünüyor. Paylaşılan görsellerde (Flashback, Koleksiyon, afiş duvarı) de bu yazı tipi kullanılıyor.'),
      tt('Açık temada detay penceresinde ve TMDB önizlemesinde görselin altında kalan koyu bant düzeldi; Evrenler, Koleksiyon ve Abonelik sayfalarının üstündeki büyük kutular da artık temanın renginde.'),
      tt('Sağdaki kalın gri kaydırma çubuğu yerine ince, temaya uyan bir çubuk var; üzerine gelince belirginleşiyor.'),
      tt('Sayfalar arasında geçerken içerik kısa bir belirmeyle geliyor.'),
      tt('Düğmelerin köşeleri tek tip: hap biçimli olanlar dışında hepsi aynı yuvarlaklıkta (özellikle Evrenler\'deki düğmeler).'),
      tt('Ayarlar panellerinde, Geçmiş penceresinde ve TMDB bilgilerinde de "Yükleniyor..." yerine gri taslak satırlar görünüyor.'),
      tt('Klavyeyle (Tab) gezerken hangi düğmede olduğun ince mavi bir çerçeveyle görünüyor; fareyle tıklayınca çıkmıyor.'),
    ],
    visuals: [
      { caption: tt('1 emojiler yerine tek tip, dolgulu ikonlar'), Visual: IkonlarVisual },
      { caption: tt('1 yeni yazı tipi · 2 klavye çerçevesi · 3 tek tip düğmeler · 4 yüklenirken taslak · 5 ince kaydırma çubuğu'), Visual: ArayuzCilaVisual },
    ],
  },
  {
    version: 'v1.21',
    date: tt('10 Kasım 2026'),
    title: tt('Netflix gibi "Kim izliyor?" ve profil geçişi, yapımın renginde detay, yüklenirken taslak, boş sayfalar, klavye kısayolları'),
    items: [
      tt('Bilgisayarda açılıştaki "Kim izliyor?" ekranı telefondaki gibi yenilendi: arkada ekranı kaplayan, birkaç saniyede bir değişen arşivinden bir yapımın görseli, sol altta logosu ve neden çıktığı (vizyona girecek, izlemeye devam et, yüksek puan verdin…). Profiller ortada büyük kutular olarak duruyor, altta "Profil Yönetimi" düğmesi var.'),
      tt('Profil seçince seçtiğin kutu hafifçe büyüyor, ekran kararıyor ve ARGUS karanlıktan yavaşça açılıyor. Profil menüsünden profil değiştirince de aynı geçiş var.'),
      tt('Detay penceresinin arka planı yapımın görselinin rengine bürünüyor: Arcane lacivert, Stranger Things kırmızımsı… (açık temada düz kalıyor).'),
      tt('Sayfalar yüklenirken düz "Yükleniyor..." yazısı yerine sayfanın silik taslağı görünüyor (ana sayfa, arşiv tablosu, takvim, istatistikler, evrenler, Flashback). Yükleme çok kısa sürerse hiç görünmüyor.'),
      tt('Boş sayfalarda (henüz arşiv yok, arşivde kayıt yok, bildirim yok, evrende yapım yok…) küçük bir çizim, ne yapacağını anlatan bir cümle ve düğme var. Arşivi boş bir profilde ana sayfada "İlk yapımını ekle" düğmesi çıkıyor.'),
      tt('Klavye kısayolları: "?" tuşuna basınca kısayol listesi açılıyor. "Kim izliyor?" ekranında 1, 2, 3… tuşlarıyla profil seçebilirsin. Esc ile kapanmayan son üç pencere (profil düzenleme, TMDB önizlemesi, TMDB doldurma) artık Esc ile kapanıyor.'),
      tt('Bazı yapımların başlık logosu (ör. Stranger Things) kırık görsel olarak çıkıyordu: eskiden indirilmiş birkaç logo yanlış biçimde kaydedilmişti. Artık "Güncelle"ye basmana gerek kalmadan düzgün görünüyorlar.'),
    ],
    visuals: [
      { caption: tt('1 arşivinden değişen yapım görseli · 2 yapımın logosu · 3 profiller ve Profil Yönetimi'), Visual: KimIzliyorPcVisual },
      { caption: tt('1 üstte görselin rengi · 2 aşağı doğru normal arka plana geçiş'), Visual: DetayRenkVisual },
      { caption: tt('1 yüklenirken sayfanın taslağı · 2 boş sayfada çizim ve düğme'), Visual: IskeletBosVisual },
      { caption: tt('1 "?" ile açılan kısayol listesi'), Visual: KisayolVisual },
    ],
  },
  {
    version: 'v1.20.1',
    date: tt('9 Kasım 2026'),
    title: tt('Sezonu izlendi yaparken ne zaman izlediğin sorulur'),
    items: [
      tt('Detay penceresinde bir sezonu izlendi olarak işaretleyince artık ne zaman izlediğin soruluyor: bugün, bir gün, yalnızca yıl ya da "Ne zaman izlediğimi hatırlamıyorum". Hatırlamıyorum dersen bölümler izlendi olur ama takvimde hiçbir güne düşmez. Daha önce tarih verdiğin bölümlere dokunulmaz.'),
    ],
    visuals: [{ caption: tt('1 sezonu izlendi yap · 2 ne zaman izlediğini seç'), Visual: SezonNeZamanVisual }],
  },
  {
    version: 'v1.20',
    date: tt('9 Kasım 2026'),
    title: tt('Toplu "artık izlenebilir" bildirimi, tarih eklerken bugün, tüm sezonlar, dizide en son bölüm tarihi'),
    items: [
      tt('"Artık şu platformda izlenebilir" haberleri tek seferde, tek bir bildirim olarak geliyor. Zilde "5 içerik artık izlenebilir" diye tek satır; tıklayınca hangileri olduğu tek tek açılır, birine tıklayınca detayı açılır. Bu haberler artık Windows bildirimi olarak çıkmıyor.'),
      tt('Detay penceresinde "Tarih ekle" dediğinde takvim bugünün ayında açılıyor (önceden en son girdiğin tarihin ayında açılıyordu).'),
      tt('Takvimden diziye bölüm eklerken bütün sezonlar görünüyor; sezonlar sığmayınca alt satıra geçiyor (önceden 5. sezondan sonrasına ulaşılamıyordu).'),
      tt('Arşiv tablosunda dizilerin İzleme Tarihi, herhangi bir bölüme girdiğin en son tarihi gösteriyor; o sütuna göre sıralama da bu tarihe göre.'),
      tt('Detay penceresinin İzleme kartında dizilerde "Son izlediğin bölüm" yazıyor: hangi bölüm ve hangi gün (tablodaki tarihle aynı). Kayıtlı izleme tarihlerin altında duruyor.'),
    ],
    visuals: [
      { caption: tt('1 tek satırda toplanan haberler · 2 tıklayınca tek tek hangileri'), Visual: BildirimGrupVisual },
      { caption: tt('1 bütün sezonlar alt alta · 2 dizide en son bölüm tarihi'), Visual: SezonTarihVisual },
    ],
  },
  {
    version: 'v1.19.4',
    date: tt('6 Kasım 2026'),
    title: tt('Bunu izlemeden önce, Hangi aboneliği almalıyım?, Uzun ara verdin özeti, Evrenler\'de Atla'),
    items: [
      tt('Evrenler\'de "Bunu izlemeden önce…": bir yapım seç (ör. VisionQuest), onu anlamak için önce neleri izlemen gerektiği katman katman çıkar: doğrudan gerekenler, onları anlamak için gerekenler, daha geriye gidenler ve "izlersen iyi olur"lar. İzlediklerin işaretli gelir. "Bu listeyle tur başlat" ya da sadece doğrudan gerekenlerle "Kısa tur" diyebilirsin; istersen izlediklerini de tekrar izleme listesine katarsın.'),
      tt('Kısa turda sayfada sadece turdaki yapımlar görünür ("Bütün evreni göster" ile hepsi). Biten tur "Önceki turlar"da "VisionQuest öncesi" diye adıyla kaydedilir.'),
      tt('Evrenler\'de "Atla": sıradaki yapımı izlemeden geçebilirsin, sayaca girmez ve sıradakine geçilir. Kartta "Atlandı · geri al" ile geri alırsın. Kartların okundaki menüde de var.'),
      tt('Yeni sayfa: Hangi aboneliği almalıyım? (profil menüsünde, Evrenler\'in altında). İzlenecekler listendeki ya da bir evrende izlemediklerindeki yapımların hangi platformda olduğuna bakar: "Bu ay Netflix al: 102 yapım, ~639 saat", en iyi ikili ve her platformda neler olduğu. Evren turunda "Kalanlar hangi platformda?" bağlantısı da buraya götürür.'),
      tt('Uzun ara verdin: bir dizinin son bölümünü 3 haftadan uzun süre önce izlediysen ve sırada çıkmış bölüm varsa, detay penceresinde kaldığın yer yazar; "Neler olmuştu?" ile son izlediğin üç bölümün özetini okursun (sadece izlediklerin, ilerisi söylenmez).'),
    ],
    visuals: [
      { caption: tt('1 seçtiğin yapım · 2 katman katman gerekenler · 3 bu listeyle tur'), Visual: OnceVisual },
      { caption: tt('1 önerilen platform · 2 en iyi ikili · 3 platform platform yapımlar'), Visual: AbonelikVisual },
      { caption: tt('1 kaldığın yer · 2 son izlediğin bölümlerin özeti'), Visual: AraVisual },
    ],
  },
  {
    version: 'v1.19.3',
    date: tt('6 Kasım 2026'),
    title: tt('Evrenler: turun hedef tarihi, kapak altındaki düğmeler, ayrı yapım ekleme penceresi'),
    items: [
      tt('Tura hedef bitiş tarihi koyabilirsin ("Turu düzenle"), sonradan değiştirebilir ya da kaldırabilirsin. Hazır seçenekler: 1 ay, 3 ay, 6 ay ve evrende sıradaki çıkacak yapım (ör. "Avengers: Doomsday çıkana kadar"). Başlangıç tarihini de buradan düzeltebilirsin.'),
      tt('Üstte turun kaçıncı günü olduğu, hedefe kaç gün kaldığı, hedefe yetişmek için günde ne kadar izlemen gerektiği ve şimdiki hızınla ne zaman bitireceğin yazıyor (hedefin önünde ya da gerisinde olduğunla birlikte).'),
      tt('Turu bitirince "Önceki turlar"a kaydediliyor: tarihleri, kaç yapım izlediğin ve kaç gün sürdüğü. Bütün yapımları izleyince "Turu bitirdin!" çıkıyor.'),
      tt('İzledim, Arşive ekle, Bölümler gibi düğmeler artık kapağın üstünde değil, altında; kapaklar açık görünüyor. Kapakta sadece sıra numarası ve izlediklerinde küçük bir ✓ var.'),
      tt('Kendi evrenlerinde yapım ekleme ayrı ve geniş bir pencere oldu ("+ Yapım ekle / sırala"): solda arama sonuçları kapak ızgarası olarak, sağda evrenin sırası. Dizilerde sezonları S1, S2… diye tek tıkla seçersin. Ad ve renk ayrı bir küçük pencerede ("Ad ve renk").'),
    ],
    visuals: [
      { caption: tt('1 turun günü ve hedefe kalan gün · 2 günlük süre ve tahmini bitiş · 3 hedef için hazır seçenekler'), Visual: EvrenHedefVisual },
      { caption: tt('1 düğmeler kapağın altında · 2 yapım ekleme penceresi: solda arama, sağda sıra'), Visual: EvrenEkleVisual },
    ],
  },
  {
    version: 'v1.19.2',
    date: tt('6 Kasım 2026'),
    title: tt('Evrenler: "Eskiden izledim", tur butonu, evrenin kendi renkleri'),
    items: [
      tt('"Arşivinde olmayanları ekle" artık önce bir liste açıyor: her yapım için "İzlenecek" ya da "Eskiden izledim" seçersin, istersen yılını yazarsın. Eskiden izlediklerin İzlendi olarak eklenir, takvimde bugüne düşmez, tura sayılmaz. Bir dizinin sezonları listede tek satır.'),
      tt('Tek tek de olur: arşivinde olmayan bir yapımın okundaki menüde "Eskiden izledim" (yıl ya da hatırlamıyorum) var, dizilerde de.'),
      tt('Baştan izleme turu kutusu kalktı: yerinde "Baştan izleme turu başlat" düğmesi var, basınca küçük bir pencerede "Bugün başlat" ya da başladığın günü seçersin.'),
      tt('Evren sayfasındaki düğmeler, etiketler ve çerçeveler evrenin kendi renginde (Marvel kırmızı, Star Wars sarı…), mavi değil.'),
    ],
    visuals: [{ caption: tt('1 her yapım için İzlenecek ya da Eskiden izledim · 2 yılı ya da boş · 3 hepsini ekle'), Visual: EvrenEskiVisual }],
  },
  {
    version: 'v1.19.1',
    date: tt('6 Kasım 2026'),
    title: tt('Evrenler: izleme turu, diziler bölüm bölüm'),
    items: [
      tt('Evrenler artık bir izleme turu üzerine kurulu: "Turu bugün başlat" (ya da çoktan başladıysan "Bu tarihten başlat") dediğin andan sonra izlediklerin sayılır. Üstte kaç yapımın kaçını izlediğin, yüzde kaçı ve kalan süre görünür. Daha önce izlediklerin "Önceden: 2019" diye durur, sayaca girmez.'),
      tt('Dizilerde "İzledim" deyince bütün bölümlere aynı tarih yazılmıyor artık. Dizinin "Bölümler" düğmesi bölüm listesini açar, her bölümü gerçek tarihiyle işaretlersin (Nook\'tan işaretlediklerin de sayılır). Kartta "3/9 bölüm" ve ince bir ilerleme çizgisi görünür; bütün bölümler bitince dizi bitti sayılır.'),
      tt('Arşivinde olmayan yapımlar kesik çerçeveli ve "arşivinde yok" yazılı. Dizilerde "+ Arşive ekle" İzlenecek olarak ekler ve bölümlerini açar. Filmlerde okun altındaki menüden "İzlemedim, İzlenecek olarak ekle" seçilebilir. "Arşivinde olmayanları ekle" hepsini birden ekler.'),
      tt('Sıradaki yapımın düğmesi türüne göre değişir: filmde "✓ İzledim", dizide "Bölümleri aç", arşivde yoksa "+ Arşive ekle".'),
    ],
    visuals: [{ caption: tt('1 izleme turu ve kalan süre · 2 dizide turda izlenen bölümler · 3 arşivinde olmayan, tek tıkla ekle'), Visual: EvrenTurVisual }],
  },
  {
    version: 'v1.19',
    date: tt('6 Kasım 2026'),
    title: tt('Evrenler: Marvel, DC, Star Wars ve daha fazlasını sırayla izle'),
    items: [
      tt("Yeni sayfa: Evrenler (profil menüsünde, Koleksiyon'un altında). Marvel Sinematik Evreni, DC Genişletilmiş Evreni, DC Evreni (yeni DCU), Star Wars, Orta Dünya ve Büyücülük Dünyası'nın bütün filmleri ve dizileri tek yerde."),
      tt("Her evren \"Çıkış sırası\" ya da \"Hikâye sırası\" ile dizilir. Sıralar resmî kaynaklardan derlendi (Marvel'ın Disney+ zaman çizelgesi, StarWars.com, Wikipedia). Marvel fazlara ayrılmış görünür, dizilerin her sezonu kendi yerinde durur."),
      tt('Daha önce izlediklerin kendiliğinden işaretli gelir, altında izlediğin tarih yazar. Kaçını izlediğin, kalan süre ve sıradaki yapım üstte görünür.'),
      tt("\"✓ İzledim\" ile işaretlediğin yapım izlendi olarak arşivine, takvimine ve istatistiklerine düşer. Arşivinde yoksa TMDB'den eklenir. Dizide o sezonun çıkmış bütün bölümlerine tarih yazılır. Yanlışlıkla bastıysan çıkan bildirimden \"Geri al\" diyebilirsin."),
      tt('Tarih seçmek için oka bas: bugün, dün, bir gün, sadece yıl ya da "hatırlamıyorum". İzlediğin bir yapıma tekrar basınca tekrar izleme tarihi eklenir, eski tarihleri görüp kaldırabilirsin.'),
      tt('"Baştan izliyorum": tekrar izleyeceksen bir maraton başlat. O günden sonra işaretlediklerin sayılır, eskiden izlediklerin tarihleriyle görünmeye devam eder.'),
      tt("Netflix'in Marvel dizileri, kısa animasyonlar gibi ana hikâyeye şart olmayanlar \"Yan yapımlar\" düğmesiyle açılıp kapanır."),
      tt('Kendi evrenini oluştur: ad ve renk ver, film ya da dizi (istersen tek tek sezonlar) ara ve ekle, oklarla sırala ya da "Çıkış tarihine göre sırala" de. Hazır bir evreni de "Kopyala ve düzenle" ile kendine göre değiştirebilirsin.'),
    ],
    visuals: [
      { caption: tt('1 evrenler ve ilerlemen · 2 kendi evrenini oluştur'), Visual: EvrenlerListeVisual },
      { caption: tt('1 çıkış / hikâye sırası, maraton · 2 izlediklerin tarihiyle · 3 tarih seç, tekrar izle · 4 arşivine ve takvimine düşer'), Visual: EvrenIsaretVisual },
    ],
  },
  {
    version: 'v1.18',
    date: tt('4 Kasım 2026'),
    title: tt("ARGUS artık telefonda: Android uygulaması, PC ile eşitleme"),
    items: [
      tt("ARGUS'un Android uygulaması geldi. Ayarlar › Uygulama Ayarları › Telefon'daki QR kodu telefonun kamerasıyla okut (telefon bilgisayarla aynı Wi-Fi'da olmalı), inen dosyayı açıp kur. Ya da \"APK'yı indir\" ile dosyayı telefona gönder."),
      tt("İlk açılışta telefon aynı Wi-Fi'daki bilgisayarı kendisi bulur; PC'de \"Kod al\" deyip çıkan 6 haneli kodu telefonda yazınca arşivin telefona gelir."),
      tt("PC yokken de kullanabilirsin: bölüm işaretleme, puan, durum, yeni kayıt, izleme tarihi… hepsi telefonda saklanır, PC ile aynı Wi-Fi'a girince kendiliğinden PC'ye gider. Üstte \"Çevrimdışı · 3 değişiklik bekliyor\" yazısı görünür."),
      tt("Aynı şeyi hem PC'de hem telefonda değiştirdiysen son yaptığın geçerli olur; iki tarafta işaretlenen bölümler birleşir, PC'de sildiğin bir kayıt telefondan geri gelmez."),
      tt("Telefona özel ekranlar: alttaki menü (Ana Sayfa, Arşiv, Takvim, Ne İzlesem, Diğer), afiş ızgarası ya da liste olarak arşiv, ay takvimi ve günlere göre liste, tam ekran arama ve bildirimler, Netflix'teki gibi \"Kim izliyor\" ekranı."),
      tt("Afişler telefona indirilir, PC kapalıyken de görünür; diğer görseller açtıkça kaydedilir."),
      tt("Telefondaki ARGUS kendini günceller: PC'deki ARGUS güncellenince telefonu PC'ye bağladığında üstte \"Yeni sürüm hazır · Güncelle\" çıkar, dokununca kurulur."),
      tt("Ne İzlesem'in sonuç ekranında özetin tamamını okumak için üstüne dokun."),
      tt("Açık temada okunmayan açık renkli yazılar (mavi, sarı, yeşil) koyulaştırıldı."),
      tt("Güvenlik: ARGUS'a ağdaki başka bir cihaz yalnızca eşleştirdiğin telefonla bağlanabilir; bağlı telefonları Ayarlar › Telefon'dan görüp kaldırabilirsin."),
    ],
    visuals: [
      { caption: tt('1 alttaki menü · 2 afiş ızgarası · 3 Kim izliyor'), Visual: TelefonUygulamaVisual },
      { caption: tt("1 PC yokken bekleyen değişiklikler · 2 aynı Wi-Fi'da eşitlenir"), Visual: TelefonEsitlemeVisual },
      { caption: tt('1 QR kodu okut, kur · 2 sonraki sürümler telefonda "Güncelle"'), Visual: TelefonKurulumVisual },
    ],
  },
  {
    version: 'v1.17',
    date: tt('3 Kasım 2026'),
    title: tt('Ne İzlesem\'e filtreler ve seriler, takvime vizyondakiler, platform bildirimleri, daha hızlı açılış'),
    items: [
      tt('ARGUS daha hızlı açılıyor: değişen bir şey yoksa her açılışta paketler kontrol edilmiyor ve arayüz yeniden hazırlanmıyor (yalnızca güncelleme gelince).'),
      tt('ARGUS açıkken simgesine yeniden basınca "ARGUS zaten açık" penceresi çıkmıyor, açık pencere doğrudan öne geliyor.'),
      tt('Ne İzlesem\'in sonuç ekranında "Filtreler" düğmesi: nereden seçileceğini, türleri ve sıralamayı Ayarlar\'a gitmeden değiştirip "Bu filtreyle getir" diyebilirsin.'),
      tt('Ne İzlesem\'e yıl filtresi: başlangıç ve bitiş yılı yazabilir ya da "90\'lar", "Son 5 yıl" gibi hazır aralıklardan seçebilirsin. Arşivden seçerken de TMDB\'den seçerken de geçerli.'),
      tt('TMDB\'den seçerken yeni sıralamalar: "Gizli kalmışlar" (az bilinen ama çok beğenilenler), "Yeni çıkanlar" ve "Her şeyden" (popülerlik sırasının çok daha derinlerinden). Son gösterilen 60 içerik bir süre yeniden gelmiyor.'),
      tt('Seri bir film çıkınca serinin kaçıncı filmi olduğu yazıyor, altında serinin diğer filmleri görünüyor. Serinin daha önceki bir filmini izlemediysen önce izlemediğin ilk film geliyor.'),
      tt('Ne İzlesem\'de "İzledim", "Zaten izledim" ve "Bitirdim" artık ayrıntılı: izleme tarihi ve arşivindeki puan kriterlerinin (Senaryo, Oyunculuk…) her biri ayrı ayrı; ortalama canlı görünüyor.'),
      tt('Takvimin üstündeki özetlere (film, bölüm, dizi bitirdin, yaklaşan…) tıklayınca o ayın ilgili içerikleri listeleniyor; birine tıklayınca detayı açılıyor.'),
      tt('Takvimde "🎬 Vizyondakiler": o ay vizyona girecek popüler filmler (arşivinde olmayanlar) günlerinde sarı kesik çizgiyle görünüyor; tıklayınca fragmanı ve ekleme seçenekleri açılıyor.'),
      tt('Vizyon tarihi ileride olan bir içerik eklenince durumu boşsa kendiliğinden İzlenecek oluyor.'),
      tt('Platforma geldi bildirimi: henüz izlemediğin bir içerik bir platforma (Netflix, Disney+…) gelince zile ve Windows bildirimlerine düşüyor. "Platformlarım"ı seçtiysen sadece o platformlar için haber geliyor.'),
      tt('Vizyon tarihleri kendiliğinden güncelleniyor: ileri tarihli bir içeriğin tarihi ertelenir ya da öne alınırsa kayıt düzeltiliyor ve haber veriliyor; "Güncelle"ye basmana gerek yok.'),
      tt('Arşivindeki bir film serisine yeni bir film eklenince haber geliyor; bildirime tıklayınca serinin filmleri açılıyor, yeni filmi tek tıkla İzlenecek\'e ekleyebilirsin.'),
      tt('Bu kontroller ARGUS açıkken arkada günde bir kez yapılıyor (seriler haftada bir). İlk turda sadece mevcut durum kaydediliyor, sonradan değişenler bildiriliyor.'),
      tt('Ne İzlesem\'e süre ve platform filtresi: "90 dk\'ya kadar", "2 saate kadar" gibi süre seçebilir, "Sadece platformlarımda izlenebilenler"i açıp abone olduğun platformları seçebilirsin.'),
      tt('Ana sayfada "Unuttukların" satırı: İzleniyor\'da olup 2 aydır izlemediklerin ("Devam" ya da "Bırak") ve İzlenecek listende 6 aydan uzun bekleyenler. Hatırlatılacak bir şey yoksa görünmüyor; Ana Sayfa Ayarları\'ndan kapatılabiliyor.'),
      tt('İstatistikler\'de "Puan zevkin": hangi kritere en cömert, hangisine en sert puan verdiğin, en sevdiğin tür ve türlere göre öne çıkan kriterlerin.'),
    ],
    visuals: [
      { caption: tt('1 Ne İzlesem\'de Filtreler · 2 yıl aralığı'), Visual: NeIzlesemFiltreVisual },
      { caption: tt('1 yeni sıralamalar · 2 son gelenler bir süre yine gelmez'), Visual: NeIzlesemSiralamaVisual },
      { caption: tt('1 serinin kaçıncı filmi · 2 serinin diğer filmleri'), Visual: SeriFilmVisual },
      { caption: tt('1 her kritere ayrı puan'), Visual: DetayliPuanVisual },
      { caption: tt('1 özete tıkla · 2 o ayın içerikleri, tıklayınca detay'), Visual: TakvimOzetVisual },
      { caption: tt('1 Vizyondakiler · 2 vizyona giren filmler günlerinde'), Visual: VizyonTakvimVisual },
      { caption: tt('1 platforma geldi · 2 vizyon tarihi değişti · 3 seriye yeni film'), Visual: TakipBildirimVisual },
      { caption: tt('1 ne kadar vaktin var · 2 platformlarım'), Visual: SurePlatformVisual },
      { caption: tt('1 yarıda kalıp unuttukların · 2 listende uzun bekleyenler'), Visual: UnuttuklarinVisual },
      { caption: tt('1 kriter ortalamaların · 2 öne çıkanlar'), Visual: PuanZevkiVisual },
    ],
  },
  {
    version: 'v1.16',
    date: tt('22 Ekim 2026'),
    title: tt('Düzeltme: baştan sayılan bölüm numaraları'),
    items: [
      tt('Düzeltme: bazı diziler bölümleri baştan sayıyor (YouTube ya da tabii\'de "87. Bölüm" gibi). Nook böyle bir bölümü işaretleyince olmayan bir bölüme ("4. sezon 87. bölüm") yazılıyordu; takvimde görünüyor ama detay penceresinde tarih çıkmıyordu. Artık doğru sezon ve bölüme (4. sezon 4. bölüm) yazılıyor.'),
    ],
    visuals: [{ caption: tt('1 başlıkta baştan sayılmış numara · 2 ARGUS doğru sezon ve bölüme yazıyor'), Visual: BolumNumarasiVisual }],
  },
  {
    version: 'v1.15',
    date: tt('12 Ekim 2026'),
    title: tt('Bölüm işaretleyince durum İzleniyor oluyor'),
    items: [
      tt('Bir dizinin bölümüne izleme tarihi girince (ARGUS\'ta ya da Nook\'ta) durumu boşsa, İzlenecek ya da Yarım ise kendiliğinden İzleniyor oluyor. Önceden durum olduğu gibi kalıyordu.'),
      tt('Sadece yakın zamanlı tarihler (son 2 hafta) durumu değiştirir — eski bir bölüme geçmişe dönük tarih yazınca durum değişmez.'),
    ],
    visuals: [{ caption: tt('1 bir bölüme izleme tarihi girildi · 2 durum kendiliğinden İzleniyor oldu'), Visual: OtomatikIzleniyorVisual }],
  },
  {
    version: 'v1.14.4',
    date: tt('10 Ekim 2026'),
    title: tt('Düzeltme: başlık logoları ve tarihler'),
    items: [
      tt('Düzeltme: bazı içeriklerin Kapak Adı logosu kırık görünüyordu (TMDB bazı logoları farklı bir biçimde veriyor, özellikle İngilizcede). Artık doğru biçimdeki logo seçiliyor; kırık logolu kayıtlar "Güncelle" ile düzeliyor.'),
      tt('İngilizcede detay penceresindeki "Nerede İzlenir" başlığı bölgen ne olursa olsun "Türkiye" yazıyordu; artık ayarlı bölgen yazıyor.'),
      tt('İngilizcede tarihler (bölüm yayın tarihleri, izleme tarihleri, tablodaki tarih sütunları, koleksiyondaki çıkış tarihleri) artık "Jul 15, 2016" biçiminde.'),
    ],
  },
  {
    version: 'v1.14.3',
    date: tt('10 Ekim 2026'),
    title: tt('Düzeltme: TMDB\'den güncelleme'),
    items: [
      tt('Düzeltme: v1.14.2\'de "Güncelle", "Genel Güncelleme" ve Keşfet\'ten ekleme, yeni bir oyuncu eklenirken yarıda kalıp hata veriyordu. Artık eskisi gibi bütün bilgiler (oyuncuların doğum tarihleri dahil) geliyor.'),
      tt('İngilizcede kalan birkaç Türkçe yazı (toplam süre, Genel Güncelleme\'nin kalan süresi, onyıllar, raf ve sembol sayıları) da çevrildi.'),
    ],
  },
  {
    version: 'v1.14.2',
    date: tt('10 Ekim 2026'),
    title: tt('ARGUS artık İngilizce de: Dil · Language seçimi'),
    items: [
      tt('Ayarlar › Uygulama Ayarları\'nın en üstünde yeni "Dil · Language" seçimi: Türkçe ya da English. Seçince ARGUS yeniden yüklenir ve bütün arayüz o dilde açılır — menüler, pencereler, bildirimler, Yardım Merkezi, Yama Notları ve içlerindeki çizimler dahil.'),
      tt('İngilizcede TMDB\'den gelen yeni bilgiler (özet, türler, başlıklar, ülke adları) de İngilizce gelir; tarihler "March 12, 2026", bölümler "S1E5" diye yazılır. Arşivindeki mevcut kayıtlar değişmez.'),
      tt('İngilizce yeni bir arşiv açınca sütunlar ve durumlar da İngilizce açılır (Status, Watched, Watchlist…). Dil değiştirsen de eski arşivin çalışmaya devam eder: ARGUS sütunları ve durumları iki dildeki adıyla da tanır.'),
      tt('İlk kez kurulan ARGUS bilgisayarın dilinde açılır; şu an kullananlar Türkçe\'de kalır. Tepsi menüsü, açılış penceresi ve kurulum betiği de seçilen (ilk kurulumda Windows\'un) dilde.'),
    ],
    visuals: [{ caption: tt('1 Ayarlar › Uygulama Ayarları › Dil · Language · 2 tarihler ve bölümler İngilizce biçimde · 3 bildirimler de seçilen dilde'), Visual: DilVisual }],
  },
  {
    version: 'v1.14.1',
    date: tt('10 Ekim 2026'),
    title: tt('Müzikleri elle de ekle'),
    items: [
      tt('Detay penceresindeki Müzikler\'de "+ Müzik ekle" var: dizide hangi bölümde çaldığını seç, dakikasını (ör. 12:34 ya da 1:02:03), şarkının adını ve sanatçısını yaz, Ekle\'ye bas. Dakikayı bilmiyorsan boş bırakabilirsin.'),
      tt('Form ekledikten sonra açık kalıyor, bölüm de seçili duruyor: aynı bölümün şarkılarını art arda ekleyebilirsin. Aynı şarkıyı aynı bölüme iki kez eklemen engelleniyor.'),
      tt('Müzikler bölümü artık hiç şarkısı olmayan dizi ve filmlerde de görünüyor (ekleyebilmen için).'),
    ],
    visuals: [
      { caption: tt('1 + Müzik ekle · 2 bölüm, dakika, şarkı adı, sanatçı · 3 dakikasıyla listede'), Visual: MuzikEkleVisual },
    ],
  },
  {
    version: 'v1.14',
    date: tt('10 Ekim 2026'),
    title: tt('İçerikteki müzikler: hangi dakikada hangi şarkı çaldı'),
    items: [
      tt('Detay penceresinde yeni "Müzikler" bölümü: dizide ya da filmde çalan şarkılar, hangi dakikada çaldıklarıyla birlikte burada. Dizilerde bölüm bölüm ayrılıyor (ör. 1. Sezon 3. Bölüm), her bölümün içinde dakikaya göre sıralı.'),
      tt('Şarkıları Nook buluyor: Nook\'ta Ayarlar > Argus\'taki "İzlerken içindeki müzikleri bul (Hum)" açıksa, ARGUS\'taki bir diziyi ya da filmi izlerken Nook arkada dinliyor ve çalan şarkıyı kendiliğinden buraya yazıyor. ARGUS kapalıyken de yazılıyor.'),
      tt('Şarkının üzerine gelince Spotify\'da ya da YouTube\'da arayabilirsin. Yanlış bulunan bir şarkıyı × ile silebilirsin.'),
      tt('Oynatıcı dakikayı söylemiyorsa (bazı siteler) dakika izlediğin süreden tahmin ediliyor; bu durumda başında "~" var (ör. ~49:10).'),
      tt('Pencere açıkken Nook yeni bir şarkı bulursa liste kendiliğinden yenileniyor. Hiç şarkı yoksa bölüm görünmüyor.'),
    ],
    visuals: [
      { caption: tt('1 bölüm bölüm, dakikasıyla şarkılar · 2 üstüne gelince Spotify / YouTube, × ile sil · 3 Nook izlerken dinleyip yazıyor'), Visual: MuziklerVisual },
    ],
  },
  {
    version: 'v1.13.1',
    date: tt('1 Ekim 2026'),
    title: tt('Tarihini hatırlamadığın izlemeler, Sağlık Kontrolü\'nde durum/tarih uyumsuzlukları ve önemli düzeltmeler'),
    items: [
      tt('İzleme Tarihi seçicisinde "Sadece yıl" var: gününü hatırlamıyorsan sadece yılını yaz (ör. 2019). Tabloda "2019 yılında" diye görünür; İstatistikler\'de ve Flashback\'te o yılın sayılarına girer, Takvim\'de ise bir güne konmaz. Sonradan günü hatırlarsan kutucuğa tıklayıp güne tıklaman yeterli.'),
      tt('Yılını da hatırlamıyorsan "Hatırlamıyorum": kayıt İzlendi olarak kalır, tabloda "Tarih bilinmiyor" yazar, bir daha "tarihi yok" diye sorulmaz. Takvim\'e ve yıllık sayımlara girmez.'),
      tt('Sağlık Kontrolü\'nde iki yeni bölüm: "İzlendi ama izleme tarihi yok" (bunlar Takvim, İstatistikler ve Flashback\'te görünmüyordu — kayda tıklayıp tarih ya da yıl yazabilir, ya da tek tıkla "Hatırlamıyorum" diyebilirsin) ve "İzlenecek ama izleme tarihi var" (tek tıkla ya da hepsini birden İzlendi yap).'),
      tt('Düzeltme: Gece 00:00 ile 03:00 arası "Bugün izledim" / "Bugün" dünün tarihini yazıyordu (bölüm işaretlerinde, detay penceresinde, Ne İzlesem\'de, Keşfet\'te). Artık bilgisayarının saatine göre doğru gün yazılıyor.'),
      tt('Düzeltme: Genel Güncelleme sürerken tabloda bir hücreyi değiştirince, o satıra TMDB\'den az önce gelen bilgiler (afiş, oyuncular, süre…) silinebiliyordu. Artık sadece değiştirdiğin hücre kaydediliyor, gerisine dokunulmuyor.'),
      tt('Verilerin daha güvende: bir dosya o an okunamazsa (ör. başka bir program kilitlediyse) ARGUS onu boş sanıp üstüne yazmıyor, "kaydedilmedi" diyor — arşivin silinmesi gibi bir şey olamıyor. ARGUS\'a da artık sadece bu bilgisayardaki ARGUS ulaşabiliyor (tarayıcıda açık başka siteler ya da ağdaki başka cihazlar değil).'),
    ],
    visuals: [
      { caption: tt('1 tarih seçicide Sadece yıl / Hatırlamıyorum · 2 yılı yazıp Ekle · 3 tabloda "2019 yılında" ve "Tarih bilinmiyor"'), Visual: TarihBilinmiyorVisual },
      { caption: tt('Sağlık Kontrolü: 1 İzlendi ama tarihi yok — tek tek ya da hepsine Hatırlamıyorum · 2 İzlenecek ama tarihi var — İzlendi yap'), Visual: SaglikTarihVisual },
    ],
  },
  {
    version: 'v1.13',
    date: tt('1 Ekim 2026'),
    title: tt('Güncellemeyi sadece seçtiklerine ya da filtredekilere yap; sadece bölümleri yenile'),
    items: [
      tt('Arşiv tablosunda satırları seçince üstteki çubukta "Seçilenleri Güncelle" var: sadece seçtiğin kayıtlar TMDB\'den güncellenir (boş alanlar dolar, yazdıkların ezilmez, dizilerin bölümleri de yenilenir).'),
      tt('Aynı çubukta "Bölümlerini Yenile": seçtiğin dizilerin sadece sezon/bölüm listesi yenilenir, yeni çıkan bölümler gelir.'),
      tt('Genel Güncelleme düğmesine basınca artık küçük bir menü açılıyor. Önce ne yapılacağını seçiyorsun: "Eksik bilgileri doldur" (eskisi gibi) ya da "Sadece bölümleri yenile". Bölüm yenilemede filmler atlanıyor; afiş, sinopsis, oyuncular gibi başka hiçbir şey değişmiyor, dişli menüsündeki ayarların da olduğu gibi kalıyor.'),
      tt('Aynı menüde "Hangi kayıtlar?" da var: yukarıdaki hazır filtrelerden birini (ör. İzleniyor) seçtiysen, filtre ya da arama yaptıysan "Görünen kayıtlar" kendiliğinden seçili geliyor; satır seçtiysen "Seçili kayıtlar". İstersen yine "Bütün arşiv" diyebilirsin. Örneğin İzleniyor\'a basıp "Sadece bölümleri yenile" dersen sadece izlediğin dizilerin yeni bölümleri gelir.'),
      tt('Düzeltme: Takvim\'de sayfayı aşağı kaydırınca üstteki "Takvim" kutusu en üstteki menünün üzerine çıkıyor, menüye (arama, bildirimler, profil…) tıklanamıyordu. Artık menü hep üstte kalıyor; Filtre menüsü yine takvimin üstünde açılıyor.'),
    ],
    visuals: [
      { caption: tt('1 seçince çıkan çubukta Seçilenleri Güncelle / Bölümlerini Yenile · 2 Genel Güncelleme menüsünde sadece bölümler · 3 bütün arşiv, görünenler ya da seçililer'), Visual: SecimliGuncellemeVisual },
    ],
  },
  {
    version: 'v1.12.1',
    date: tt('30 Eylül 2026'),
    title: tt('Notion\'dan (ve başka yerlerden) içe aktarma çok daha akıllı; TMDB eşleşmeleri daha doğru; başlığı Türkçe adla değiştirme artık bir seçenek'),
    items: [
      tt('İçe aktarmada tarihler tanınıyor: Notion\'un "March 12, 2023", "12 Mart 2023", "12/03/2023" gibi biçimleri ve "… → …" aralıkları gerçek tarih oluyor; Takvim, İstatistikler ve Flashback bunları görüyor. Sadece yıl yazılmışsa ("1994") TMDB güncellemesinde gerçek çıkış tarihiyle tamamlanıyor.'),
      tt('Puanlar aktarılıyor: ⭐⭐⭐⭐ gibi yıldızlar, "8/10", "4/5" ya da 5 üzerinden sayılar 10 üzerinden puana çevriliyor (önceden Puan alanına hiç gelmiyordu).'),
      tt('Durumların ne anlama geldiği soruluyor: Notion\'daki "Bitti", "Listemde", "İzliyorum", "Bıraktım" gibi değerlerin karşısında İzlendi / İzlenecek / İzleniyor / Yarım seçilebiliyor (tahminle hazır geliyor). Böylece İstatistikler, Ne İzlesem ve Koleksiyon neyi izlediğini doğru biliyor.'),
      tt('Sütunlar hem adına hem içeriğine bakılarak eşleniyor: türler (Dram, Aksiyon…) "Tür"e, Film / Dizi gibi değerler "Kategori"ye gidiyor; yanlış yere eşlenirse uyarı çıkıyor. Her alanın yanında ne işe yaradığı ve her sütunun altında örnek değerleri yazıyor. "Oluşturulma zamanı" gibi gereksiz sütunlar kendiliğinden aktarılmıyor; Evet/Hayır (Yes/No) sütunları onay kutusu oluyor.'),
      tt('"Medya Arşivi şablonuyla eşleştir" artık baştan açık ve şablonun bütün sütunlarını (Poster, Banner, Sinopsis…) gerçekten oluşturuyor — Genel Güncelleme ilk seferde bütün kayıtları dolduruyor, ana sayfa kartlarının görseli de hazır geliyor. Arşiv adındaki Notion\'un karmaşık eki ("… 3f2a9c1e") siliniyor.'),
      tt('Bir sütunun tipini değiştirince (ör. Metin → Tarih) içindeki değerler de yeni tipe çevriliyor; önceden yazı olarak kalıp boş görünüyordu. Adı izleme tarihine benzeyen bir sütun tarihe çevrilince Takvim onu kendiliğinden kullanıyor, Takvim\'in uyarısı da ne yapılacağını doğru söylüyor.'),
      tt('TMDB: Kategori\'si "Anime", "Belgesel" gibi film de dizi de olabilen kayıtlar yanlışlıkla sadece filmlerde aranıyordu (ör. bir anime dizisi aynı adlı bir müzikal filmle eşleşiyordu) — artık ikisine de bakılıyor, yılı da kullanılıyor. "Hangisi?" penceresinde başka bir yapım seçince eski (yanlış) yapımdan kalan afiş, yönetmen, tarih ve oyuncular da yenisiyle değişiyor.'),
      tt('Güncelle\'nin başlığa yazılan İngilizce / orijinal adı Türkçe adla değiştirmesi artık bir seçenek: tablodaki dişli (TMDB\'den neler gelsin) menüsünde "Başlığı Türkçe adla değiştir". Kapatırsan "Pulp Fiction" gibi bilerek yazdığın adlar olduğu gibi kalır.'),
      tt('Genel Güncelleme, TMDB API anahtarı yoksa bunu baştan bir kez söylüyor (önceden her kayıt için ayrı hata veriyordu). API sayfasında TMDB\'nin anahtar isterken doldurttuğu kısa formun nasıl doldurulacağı da yazıyor.'),
      tt('Düzeltme: İzlendi olan ama izleme tarihi ve bölüm işareti olmayan diziler (ör. başka yerden aktarılmış), yıllar önce yayınlanmış son bölümleri "yeni bölüm" sanılıp kendiliğinden İzleniyor\'a alınıyordu. Artık sadece izlediğin tarihten (o da yoksa arşive eklediğin günden) sonra çıkan bölümler yeni sayılıyor.'),
      tt('Güncelle\'nin başlığı Türkçe adla değiştirmesi yeni arşivlerde kapalı başlıyor (açmak istersen dişli menüsünde). Aynı anda birden çok bildirim gelirse sağ altta tek bir özet kart çıkıyor, kartlar üst üste yığılmıyor.'),
      tt('Tablonun "Rahat" görünümünde her hücre en fazla 3 satır gösteriyor; sığmayan etiketler "+N" oluyor (üzerine gelince hepsi yazar), uzun yazılar (ör. Sinopsis) 3 satırda kesiliyor — bir satır bütün ekranı kaplamıyor.'),
      tt('Tablodan açılan detay penceresinde durum düğmeleri (İzlendi / İzlenecek / Yarım / İzleniyor), "Puan ver" ve "Bugün izledim" (daha önce izlediysen tekrar izleme olarak ekler) var. Tek bir puanla aktarılmış ya da Keşfet\'ten "İzledim" diye eklenmiş kayıtlarda puan artık 5 kritere yazılmış gibi gösterilmiyor, "tek puan" olarak görünüyor.'),
      tt('Esc artık neredeyse bütün pencereleri ve açılır menüleri kapatıyor (sütun menüsü, TMDB alanları, Bildirimler, Sırala, Filtrele, tablo rehberi, detay penceresi…); üst üste açıksa sadece en üstteki kapanıyor. Hücre düzenlerken Esc "vazgeç" demek.'),
      tt('Keşfet\'te "En yüksek puanlı" artık az oylu yeni yapımları değil, gerçekten çok beğenilenleri getiriyor (henüz çıkmamışlar da gelmiyor). Tabloda sıralamada boş değerler (puansız, tarihsiz) hep en altta. Yaş sınırları tek biçimde yazılıyor (13+, 18+, Genel İzleyici…). Üst menüde bulunduğun sayfanın adı (Arşiv Tablosu, Takvim…) görünüyor. Oyuncu / yönetmen sayfasından eklediğin yapım hemen "Arşivinde" listesine geçiyor. "2026\'te" yerine "2026\'da" gibi ekler doğru yazılıyor.'),
      tt('Takvim\'in yıl görünümünde de "Bugün" düğmesi var (başka bir yıldayken bu yıla döndürür). Alttaki açıklama her işaretin ne anlama geldiğini doğru anlatıyor: "Başladın / Bitirdin" hem filmde hem dizide var — bir şeyi birkaç günde izleyip izleme tarihine "başladım → bitirdim" aralığı girdiysen başladığın ve bitirdiğin günü gösterir.'),
      tt('Tarihlerde yıl artık tam yazıyor: "23.09.94" yerine "23.09.1994" — tabloda, detay penceresinde, bölüm listesinde, Takvim\'de ve İstatistikler\'in aylık grafiğinde.'),
      tt('Profil menüsünde "Arşiv Tablosu" var — tabloya artık Ayarlar › Veritabanı › Arşivler yolundan gitmen gerekmiyor. Kapak görseli seçilmemiş arşivlerde TMDB\'nin getirdiği Banner kendiliğinden kapak oluyor, detay penceresinde görsel dosya yolları yazı olarak görünmüyor.'),
    ],
  },
  {
    version: 'v1.12',
    date: tt('30 Eylül 2026'),
    title: tt('Koleksiyon: kendi rafların, rafa yapım ekleme, koleksiyonun PNG görseli; ana sayfa satırlarının tek sırası; tabloda rahat görünümde bütün bilgiler'),
    visuals: [
      {
        caption: tt('1 "+ Yeni raf" ile kendi rafını (serini) aç · 2 her rafın sonundaki "Yapım ekle" ile içine istediğin yapımları koy · 3 "Görsel oluştur" ile koleksiyonunu PNG olarak indir'),
        Visual: KoleksiyonRafVisual,
      },
    ],
    items: [
      tt('Yeni: Koleksiyon\'da "+ Yeni raf" ile kendi rafını açabilirsin — bir seri ya da kendi grubun (Marvel, Ghibli, Noel filmleri…). Açınca hemen içine koyacağın yapımları seçiyorsun.'),
      tt('Her rafın sonunda "Yapım ekle" var: koleksiyondaki bütün yapımlar aranabilir bir listede çıkıyor. Kendi açtığın raflara eklediklerin kendi yerlerinde de durmaya devam ediyor — ör. Narnia filmlerini "Çocukluğum" rafına koyarsan Narnia rafında da görünürler. Kendiliğinden oluşan seri raflarında ise işaretlediğin o seriye taşınıyor — ARGUS\'un bir seriye koymadığı bir filmi elle ekleyebilirsin. İşaretini kaldırdığın o raftan çıkıyor.'),
      tt('Kendi açtığın bir rafı, rafın büyük sembolüne tıklayıp "Rafı kaldır" ile silebilirsin; içindekiler kendi raflarına döner.'),
      tt('Yeni: "Görsel oluştur" koleksiyonunun PNG görselini hazırlıyor — rafların sembolleri, adları ve yapımlarıyla, Koleksiyon sayfası gibi koyu bir vitrin; istersen tek başına olanlar da ekleniyor. Sayfada Film/Dizi, "Sadece sembolü olanlar" ya da arama seçiliyse görsel de ona göre çıkıyor.'),
      tt('Ana Sayfa Ayarları › Görünüm\'de yeni "Satırların sırası" listesi: vitrinin altındaki bütün satırlar (Tümü, sayfaların, Yeni Bölümler, Geçmiş yıllarda bugün, En İyi 10, mod satırı) tek listede, yukarıdan aşağı ana sayfadaki sırayla. Oklarla ya da tutup sürükleyerek istediğini birinci sıraya alabilirsin. Önceden her satırın ayrı bir "kaçıncı satırda" numarası vardı; iki satıra aynı numara verilince hangisinin önce geleceği belli değildi — o numaralar kalktı. Şu anki sıran aynen korunuyor.'),
      tt('Arşiv tablosunun "Rahat" görünümünde artık "+2" gibi kısaltmalar yok: Tür, Oyuncular, İzleme Tarihi gibi çoklu değerlerin hepsi görünüyor, uzun adlar ve yazılar kesilmeden alt satıra geçiyor; satır içeriği kadar uzuyor (uzun metinler — ör. Sinopsis — en fazla 4 satır). "Sıkı" görünüm eskisi gibi tek satır.'),
      tt('Arşiv tablosunda aşağı kaydırınca araç çubuğu (ara, filtrele, sırala, Genel Güncelleme, Sağlık Kontrolü, Yeni Ekle…) kaybolmuyor: en üstteki menünün ortasına yukarıdan kayarak geliyor, yukarı çıkınca yumuşakça yerine dönüyor. Açık arama da onunla gidiyor. Üstteki (Ne İzlesem\'in yanındaki) arama açıkken ve menüde çok sayfa bağlantısı olduğu ya da pencere dar olduğu için sığmıyorsa orada görünmüyor.'),
      tt('Arşiv sayfasının sol altındaki en üste / en alta düğmelerinin üstünde "Sayfayı yenile" düğmesi var — arşivi baştan yükler (ör. başka bir yerde yaptığın değişiklikler gelsin), kaldığın yerde kalırsın.'),
      tt('Takvim\'in yıl görünümünde yılın yazdığı yere tıklayıp elle yıl yazabilirsin (ör. 2019 yazıp Enter) — tek tek oklarla gitmene gerek yok.'),
      tt('Düzeltme: Bir yapımın sembol penceresinde "Hangi rafta?" listesi açılınca seçenekler pencerenin arkasında kalıyordu; artık önde açılıyor (başka pencerelerdeki açılır listeler de).'),    ],
  },
  {
    version: 'v1.11.8',
    date: tt('29 Eylül 2026'),
    title: tt('Yeni güncelleme sorusu kaçmıyor'),
    items: [
      tt('ARGUS açıkken yeni sürüm artık 5 dakikada bir kontrol ediliyor (önceden yarım saatte bir), yeni bir sürüm çıkınca çok daha çabuk haberin oluyor.'),
      tt('"Yeni bir ARGUS güncellemesi hazır" sorusu artık 12 saniye sonra kendiliğinden kaybolmuyor; cevap verene kadar sağ altta duruyor — ekrana bakmıyorken ya da ARGUS tepsideyken çıksa bile döndüğünde görüyorsun. "Sonra" dersen 2 saat sonra yine soruyor (önceden ARGUS kapanıp açılana kadar bir daha sormuyordu).'),
    ],
  },
  {
    version: 'v1.11.7',
    date: tt('29 Eylül 2026'),
    title: tt('Güncelle, TMDB\'de birden fazla yapım çıkınca hangisi olduğunu soruyor'),
    visuals: [{ caption: tt('1 aynı adlı birden fazla yapım çıkınca liste açılır · 2 adı yazdığınla birebir tutanlar üstte · 3 doğrusuna tıkla, bilgiler ondan gelsin'), Visual: HangisiVisual }],
    items: [
      tt('Tabloda ya da detay penceresinde Güncelle\'ye basınca TMDB\'de adı tutan birden fazla yapım çıkarsa (ör. "Joker" 2019 filmi, 2012 filmi, 2021 dizisi…) artık kendisi birini seçmiyor: "Hangisi?" penceresi açılıyor, afişi, yılı, Film/Dizi olduğu ve kısa özetiyle listeliyor, sen doğrusunu seçiyorsun. Adı yazdığınla birebir tutanlar üstte ve "adı tutuyor" etiketli.'),
      tt('Tek bir kesin eşleşme varsa sormadan dolduruyor. Kategori\'si (Film/Dizi) ya da vizyon yılı dolu kayıtlarda aday ona göre daraltılıyor, çoğu zaman sormaya gerek kalmıyor. Daha önce bir yapıma bağlanmış kayıtlar da sormadan aynı yapımdan güncelleniyor.'),
      tt('Pencerede vazgeçersen hiçbir şey değişmiyor. Genel Güncelleme (bütün arşiv) yine sormadan kendisi seçiyor, yoksa yüzlerce kez sorardı.'),
    ],
  },
  {
    version: 'v1.11.6',
    date: tt('29 Eylül 2026'),
    title: tt('Seçili satırların hepsini birden değiştirme, güncellenen satırda ışık hüzmesi, Güncelle adın yazımını düzeltiyor'),
    visuals: [{ caption: tt('1 Güncelle\'ye basınca o satırın üstünden mavi bir ışık hüzmesi geçiyor · 2 bitince satır bir an maviye parlıyor'), Visual: SatirGuncelleVisual }],
    items: [
      tt('Yeni: Tabloda birden fazla satır seçiliyken seçili satırlardan birinde bir hücreyi değiştirirsen değişiklik seçili hepsine uygulanıyor — ör. birkaç içeriği seçip birinin Durum\'unu İzlendi yapınca hepsi İzlendi oluyor. Tür, Oyuncular, İzleme Tarihi gibi çoklu değerlerde her kayda sadece eklediğin eklenip çıkardığın çıkarılıyor, diğer değerleri silinmiyor. Ad sütunu hariç. Seçim çubuğunda da bu yazıyor.'),
      tt('Tabloda altı noktadan Güncelle\'ye basınca artık o satırda işlem yapıldığı görünüyor: TMDB\'den bilgiler gelene kadar satırın üstünden soldan sağa mavi bir ışık hüzmesi geçiyor, bitince satır bir an maviye parlayıp sönüyor (bir hata olduysa kırmızıya). Birkaç satırı aynı anda güncelleyebilirsin, her biri ayrı ayrı gösteriliyor.'),
      tt('Düzeltme: Türkçe Adı\'na adı küçük harflerle (ya da Türkçe harf kullanmadan) yazıp Güncelle\'ye basınca film bulunuyordu ama ad öyle kalıyordu. Artık TMDB\'deki doğru yazımı geliyor: "esaretin bedeli" → "Esaretin Bedeli", "dunya varmis" → "Dünya Varmış". Kendi verdiğin farklı bir ad varsa yine dokunulmuyor.'),
    ],
  },
  {
    version: 'v1.11.5',
    date: tt('29 Eylül 2026'),
    title: tt('Satırları sürükleyerek taşıma, satır düğmeleri en üste/en alta düğmelerinin altında kalmıyor'),
    visuals: [{ caption: tt('1 altı noktadan tutup sürükle · 2 mavi çizginin olduğu yere bırakınca satır oraya taşınır'), Visual: SatirTasiVisual }],
    items: [
      tt('Yeni: Arşiv tablosunda bir satırı altı noktadan tutup sürükleyerek yerini değiştirebiliyorsun. Sürüklerken bırakacağın yerde mavi bir çizgi çıkıyor; aşağı taşırken bıraktığın satırın altına, yukarı taşırken üstüne yerleşiyor. Altı noktaya tıklayınca menü eskisi gibi açılıyor.'),
      tt('Taşımak, kaydın "Eklendi" tarihini değiştirmiyor. Sıralama ya da arama açıkken satır taşınamıyor (o sırada tablo başka bir düzende gösteriliyor), önce onları kapatman gerekiyor.'),
      tt('Düzeltme: Sol alttaki en üste / en alta düğmeleri satırların seçim kutusunu, altı noktayı ve göz düğmesini kapatıyordu. Bu düğmeler ve "+ Yeni Ekle" biraz sağa alındı.'),
    ],
  },
  {
    version: 'v1.11.4',
    date: tt('29 Eylül 2026'),
    title: tt('Tabloda mükerrer işareti ve en üste/en alta düğmeleri, Ne İzlesem yayınlanmamışları seçmiyor, bildirimler daha uzun kalıyor'),
    visuals: [
      {
        caption: tt('1 mükerrer olabilecek kayıtların solunda kırmızı nokta · 2 sol altta en üste çık / en alta in düğmeleri'),
        Visual: TabloMukerrerVisual,
      },
    ],
    items: [
      tt('Arşiv tablosunda mükerrer olabilecek kayıtların solunda (altı noktanın yerinde) küçük kırmızı bir nokta var. Üstüne gelince ne olduğu yazıyor; Sağlık Kontrolü\'nden birleştirebilirsin. Birleştirince ya da "Bunlar farklı" deyince nokta kayboluyor.'),
      tt('Arşiv sayfasının sol altında "En üste çık" ve "En alta in" düğmeleri var — uzun tabloda tek tıkla başa ya da sona gidiliyor.'),
      tt('Ne İzlesem? artık vizyon tarihi henüz gelmemiş (daha yayınlanmamış) yapımları seçmiyor; çıktıkları gün yine seçilebilir hale geliyorlar.'),
      tt('Bildirimler daha uzun kalıyor: en az 7 saniye, uzun mesajlarda okuma süresine göre daha da uzun. Farenle bildirimin üstüne gelince hiç kapanmıyor, çekince birkaç saniye daha duruyor.'),
    ],
  },
  {
    version: 'v1.11.3',
    date: tt('29 Eylül 2026'),
    title: tt('Mükerrer kayıtlar Sağlık Kontrolü\'nde, İngilizce ad yazınca Türkçe adı gelmesi'),
    visuals: [
      {
        caption: tt('1 aynı içerik iki kez eklenmişse Sağlık Kontrolü\'nde gruplanır, en dolu olan kalır · 2 başlığa İngilizce ad yazıp Güncelle\'ye basınca Türkçe adı gelir · 3 zaten arşivde olan bir içeriği eklersen uyarır'),
        Visual: MukerrerVisual,
      },
    ],
    items: [
      tt('Yeni: Sağlık Kontrolü\'nde "Mükerrer kayıtlar" bölümü — aynı içerik birden fazla kez eklenmişse (aynı TMDB yapımına bağlı ya da Türkçe/orijinal adları aynı) gruplar halinde listeleniyor. Her kaydın yanında türü, yılı, durumu, izleme sayısı, puanı ve kaç alanının dolu olduğu yazıyor; en dolu olan "kalır" diye işaretli.'),
      tt('"Birleştir" ile bilgisi az olan kayıt siliniyor ama hiçbir şey kaybolmuyor: onda olup kalan kayıtta boş olan her şey (puan, izleme tarihleri, bölüm işaretleri, notlar...) kalan kayda aktarılıyor. Başka bir kaydın kalmasını istersen yanındaki "Bu kalsın". "Hepsini birleştir" tüm grupları tek seferde birleştiriyor.'),
      tt('Aynı adlı ama gerçekten farklı yapımlar (ör. aynı adlı film ile dizi, eski ve yeni çekim) yılı ya da Film/Dizi bilgisi farklıysa mükerrer sayılmıyor; yine de yanlışlıkla gelen olursa "Bunlar farklı" ile bir daha gösterilmiyor.'),
      tt('Mükerrer uyarısı güçlendi: Güncelle\'ye basınca bulunan yapım arşivde başka bir kayıtta zaten varsa "Bu içerik arşivde zaten var" uyarısı çıkıyor. Tabloda ad yazarken de artık Orjinal Adı sütunu da karşılaştırılıyor (birine Türkçe, diğerine İngilizce ad yazılmış olsa da yakalanıyor).'),
      tt('Türkçe Adı\'na İngilizce ya da orijinal adı yazıp Güncelle\'ye basınca artık TMDB\'deki Türkçe adı geliyor (ör. "The Shawshank Redemption" → "Esaretin Bedeli"), orijinal adı da Orjinal Adı\'na yazılıyor. Kendi verdiğin farklı bir ad varsa dokunulmuyor.'),
      tt('Sadece Orjinal Adı\'nı yazıp da arama yapabiliyorsun: Türkçe Adı boşken de Güncelle çıkıyor, Türkçe adı kendisi dolduruyor.'),
      tt('TMDB araması daha isabetli: İngilizce adla aranınca adı birebir tutan en bilinen yapım seçiliyor (ör. "Parasite" artık yanlışlıkla başka bir yapımı değil "Parazit"i buluyor).'),
    ],
  },
  {
    version: 'v1.11.2',
    date: tt('29 Eylül 2026'),
    title: tt('Uygulama Ayarları (açılış, tepsi, Windows bildirimleri, yazı boyutu, kısayol, güncelleme tercihi), kendi başlık çubuğu, görev çubuğuna sabitleme, fragman düzeltmesi'),
    visuals: [{ caption: tt('1 Ayarlar › Uygulama Ayarları · 2 bilgisayar açılınca başlat, istersen pencere açmadan tepside · 3 × ARGUS\'u kapatmak yerine tepsiye küçültsün'), Visual: UygulamaAyarVisual }],
    items: [
      tt('Yeni: Ayarlar › Uygulama Ayarları. "Bilgisayar açılınca ARGUS\'u da aç" ile Windows açılırken ARGUS da başlıyor; istersen "Pencereyi açmadan, tepside başlasın" ile pencere açılmadan saatin yanındaki simgelerde bekliyor.'),
      tt('"Kapatınca tepsiye küçült" açıksa × ARGUS\'u kapatmıyor, saatin yanındaki simgelere küçültüyor; ARGUS arkada çalışmaya devam ediyor (otomatik yedekleme, yeni bölüm kontrolleri pencere kapalıyken de sürüyor). Simgeye tıklayınca açılıyor, sağ tıklayıp "ARGUS\'u kapat" ile tamamen kapanıyor.'),
      tt('Uygulama Ayarları\'nda ayrıca: yeni bölüm ve sezon haberlerini Windows bildirimi olarak gösterme (ARGUS tepsideyken bile; tıklayınca o dizinin detayı açılıyor), yazı ve arayüz boyutu (%90 / %100 / %110 / %125 — Ctrl + / Ctrl − ile de, kalıcı), hep büyütülmüş pencereyle açılma, Ctrl + Alt + A ile ARGUS\'u her yerden öne getirme ve güncellemeler için "Kendiliğinden güncelle" ya da "Önce sor" (açılışta "Güncelle / Şimdilik atla" diye sorar).'),
      tt('Tepsideki ARGUS simgesine sağ tıklayınca "Ne İzlesem?", "Takvim" ve "Bugün izlediğimi ekle" kısayolları var.'),
      tt('Düzeltme: ARGUS penceresi büyütülünce (tam ekran yapılınca) oynayan fragman eski boyutunda kalıyor, arkasından yatay görsel görünüyordu; artık fragman da pencereyle birlikte büyüyüp küçülüyor.'),
      tt('Görev çubuğuna sabitlerken artık "Electron" değil ARGUS sabitleniyor (ARGUS adı ve logosuyla; tıklayınca ARGUS açılıyor). Daha önce Electron diye sabitlediysen onu kaldırıp ARGUS açıkken yeniden sabitle. ARGUS artık Başlat menüsünde de var — "ARGUS" diye aratabilirsin.'),
      tt('ARGUS penceresinin en üstündeki çubuk artık ARGUS\'un kendisi: biraz daha kalın, solda logo ve sadece "ARGUS" yazıyor ("ARGUS — Medya Arşivi" gibi sayfa adları yazmıyor), ARGUS\'un koyu renginde. Tutup sürükleyerek taşıyabilir, çift tıklayıp büyütebilirsin; küçült / büyüt / kapat düğmeleri yine sağda.'),
    ],
  },
  {
    version: 'v1.11.1',
    date: tt('29 Eylül 2026'),
    title: tt('ARGUS artık kendi uygulaması, terminal yerine açılış penceresi'),
    visuals: [{ caption: tt('1 masaüstündeki ARGUS simgesine basınca siyah terminal yerine logolu açılış penceresi · 2 o an ne yaptığını yazar, hazır olunca ARGUS kendi penceresinde açılır'), Visual: AcilisVisual }],
    items: [
      tt('ARGUS artık tarayıcıda değil, kendi penceresinde açılan bir uygulama (Discord, Spotify gibi): kendi simgesi, sekme ve adres çubuğu yok. Pencereyi kapatınca ARGUS da tamamen kapanıyor. Pencerenin boyutunu ve yerini hatırlıyor.'),
      tt('Klasörde artık bir ARGUS.exe var; masaüstündeki ARGUS simgesi de onu açıyor. Açarken hiç terminal penceresi görünmüyor; onun yerine logolu küçük bir açılış penceresi çıkıyor ve o an ne yaptığını yazıyor ("Güncellemeler kontrol ediliyor…", "Arayüz hazırlanıyor…"). Hazır olunca ARGUS penceresi açılıyor. "Şimdi Güncelle"den sonra da aynısı.'),
      tt('ARGUS açıkken simgeye tekrar basarsan ikinci bir pencere açılmıyor, açık olan öne geliyor.'),
      tt('Fragmanlar uygulamada da oynuyor; YouTube, TMDB gibi dış bağlantılar normal tarayıcında açılıyor. İndirdiğin görseller (Flashback kartları vb.) doğrudan İndirilenler klasörüne kaydediliyor. Kısayollar: F5 yenile, Ctrl + / Ctrl − yakınlaştır, Alt+← geri.'),
      tt('Kapattığın sütunlar, tablo sıklığı, tema gibi tercihler artık ARGUS\'ta da saklanıyor; uygulamanın ilk açılışında tarayıcıdaki tercihlerin bir kez aktarılıyor (bu sırada tarayıcında kısa bir "ayarların aktarıldı" sekmesi açılır, kapatabilirsin).'),
      tt('ARGUS klasörü sadeleşti: "ARGUS Durdur" kalktı (pencereyi kapatmak ARGUS\'u kapatıyor), güncelleme ve kurulumu arkada yapan dosyalar gizlendi — klasörde ARGUS.exe ile kendi dosyaların duruyor.'),
      tt('Uygulama motoru bu güncellemeden sonraki ilk açılışta bir kereye mahsus indiriliyor (~100 MB), o açılış biraz uzun sürer. O ilk açılışta terminal de son bir kez görünür; masaüstündeki ARGUS kısayolu kendiliğinden ARGUS.exe\'ye geçer.'),
      tt('Bir sorun olursa (ör. ilk kurulumda internet kesilirse) okuyabilmen için terminal eskisi gibi görünür hale geliyor.'),
    ],
  },
  {
    version: 'v1.11',
    date: tt('29 Eylül 2026'),
    visuals: [{ caption: tt('1 "Bitiş tarihi" anahtarı · 2 ay/yıl gezmek bir şey seçmez · 3 başlangıç → bitiş arası vurgulanır'), Visual: TarihSeciciVisual }],
    title: tt('Yeni tarih seçici, sezonu bitmemiş dizi kendiliğinden İzlendi olmuyor, "Geçmiş yıllarda bugün"den doğru güne gitme'),
    items: [
      tt('İzleme tarihi (ve bölüm tarihleri) artık ARGUS\'un kendi küçük takvimiyle seçiliyor. Önceden geçmiş bir aya gidince o aydaki aynı gün kendiliğinden ekleniyordu; artık ay/yıl gezmek hiçbir şey seçmez, sadece güne tıklayınca eklenir. Ay adına tıklayınca yıl ve ay seçimi açılır (eski yıllara hızlı gitmek için); "Bugün" ve "Dün" kısayolları var.'),
      tt('Başladığın ve bitirdiğin gün farklıysa "Bitiş tarihi" anahtarını aç: önce başladığın, sonra bitirdiğin güne tıkla, arası vurgulanır. Anahtar kapalıyken tek tıkla tek gün eklenir. Var olan bir tarihe tıklayınca takvim o tarihe gider; yeni güne tıklarsan değişir, "Vazgeç" dersen eskisi kalır.'),
      tt('Ana sayfadaki "Geçmiş yıllarda bugün" satırında "Takvimde gör" bu yılın ayını açıyordu; artık o yılın o gününe gidiyor ve günün paneli açık geliyor (ör. "3 yıl önce" → 29 Eylül 2023). Her kartın altında da kendi yılına giden "takvimde gör" var.'),
      tt('Bir dizinin çıkmış bütün bölümlerini işaretleyince durumu kendiliğinden İzlendi oluyordu — sezonun ortasında bile (ör. 8 bölümlük sezonun 7. bölümünü izleyince, son bölüm daha çıkmadan İzlendi olup puan soruyordu). Artık izlediğin sezonda henüz yayınlanmamış bölüm varsa dizi İzleniyor\'da kalıyor; sezon finalini işaretleyince İzlendi oluyor. İleride yeni bir sezon açıklanmışsa eskisi gibi İzlendi olup yeni sezon haberini veriyor.'),
    ],
  },
  {
    version: 'v1.10.2',
    date: tt('28 Eylül 2026'),
    title: tt('Takvim: son girdiğin yapım hızlı seçimde'),
    items: [
      tt('Takvim\'de bir güne eklerken çıkan "Son izlediklerin — tek tıkla seç" listesi artık en son izleme verisi girdiğin yapımları gösteriyor. Önceden izleme tarihine göre sıralandığı için geçmiş bir tarih girdiğin yapım (ör. dün izlediğini bugün eklemek) listeye gelmiyordu; bölüm işaretlemeleri de artık sayılıyor.'),
    ],
  },
  {
    version: 'v1.10.1',
    date: tt('28 Eylül 2026'),
    title: tt('Koleksiyon açılırken ne yaptığını gösteriyor'),
    items: [
      tt('Koleksiyon ilk açılışta filmlerinin hangi seriden olduğunu TMDB\'den öğreniyor; artık bunu sayfanın üstünde ilerleme çubuğu ve kalan süreyle gösteriyor ("205/297 · yaklaşık 30 saniye kaldı"). Bu sırada raflar kendiliğinden tamamlanıyor, sayfayı kullanmaya devam edebilirsin.'),
      tt('Koleksiyon bir sebeple açılamazsa (ör. ARGUS yeni güncellenmiş ama kapatılıp açılmamış) sonsuza kadar "Yükleniyor" demiyor: ne olduğunu söylüyor ve "Tekrar dene" düğmesi çıkıyor.'),
    ],
    visuals: [{ caption: tt('1 ilk açılıştaki ilerleme ve kalan süre · 2 bu sırada raflar kullanılabilir'), Visual: IlerlemeVisual }],
  },
  {
    version: 'v1.10',
    date: tt('28 Eylül 2026'),
    title: tt('Koleksiyon, oyuncu sayfasından arşivdeki yapımlara geçiş'),
    items: [
      tt('Yeni: Koleksiyon (profil menüsünde, Takvim\'in altında). İzlediğin, izlemekte olduğun ya da yarım bıraktığın her yapım burada sergileniyor; aynı seriden olanlar kendi rafında toplanıyor (Star Trek dizileri ve filmleri, Harry Potter, Recep İvedik...). Raf adları Türkçe adlarından geliyor.'),
      tt('Bir yapıma tıklayıp ona kendi sembolünü koyabilirsin (ör. Star Trek dizilerinin göğüslerindeki deltalar): bilgisayarından sürükle-bırak, kopyaladığın bir görseli Ctrl+V ile yapıştır ya da internetteki görselin adresini gir. Görselin düz beyaz/siyah bir arka planı varsa ARGUS onu temizleyip sembolü kırpıyor.'),
      tt('Rafların büyük sembolüne tıklayınca rafın sembolünü ve adını değiştirebilirsin; bir yapımı başka bir rafa taşıyabilir ya da yeni bir raf açabilirsin. Bazı raflara (Star Trek, Harry Potter, Fantastik Canavarlar, Yüzüklerin Efendisi, TRON) hazır semboller kendiliğinden geliyor; aynı hazır sembolleri istediğin yapıma da koyabilirsin.'),
      tt('Oyuncu ya da yönetmen sayfasında "Arşivinde" kısmındaki bir yapıma tıklayınca artık onun detay penceresi açılıyor; oradan başka bir oyuncuya, onun yapımlarına geçmeye devam edebilirsin; her kapattığında bir önceki pencereye dönüyorsun. Film serisi kısmında arşivindeki filmlere tıklayınca da aynısı oluyor.'),
      tt('Oyuncu ya da yönetmen sayfasında "Devamını oku"ya basınca fotoğraf yazıyla birlikte aşağı doğru uzuyordu; artık fotoğraf yerinde ve boyunda kalıyor, sadece yazı uzuyor.'),
    ],
    visuals: [{ caption: tt('Koleksiyon — 1 rafın sembolü ve adı · 2 yapımların sembolleri (yoksa logosu) · 3 sembol ekleme penceresi'), Visual: KoleksiyonVisual }],
  },
  {
    version: 'v1.9.5',
    date: tt('27 Eylül 2026'),
    title: tt('Daha hızlı ARGUS, yedekleme, puan hatırlatması, film serileri, oyuncu ve yönetmen sayfası'),
    items: [
      tt('ARGUS artık daha hızlı: açılırken arayüz birkaç saniyede hazır hale getiriliyor ve sayfalar o hazır halden açılıyor. Arşiv tablosunun açılışındaki takılma yarıdan fazla azaldı, detay penceresi iki kat hızlı açılıyor. Tarayıcı da ARGUS hazır olunca açılıyor. Kayıtları kaydetmek de biraz hızlandı.'),
      tt('Yeni: Yedekleme (Ayarlar › Veritabanı › Yedekleme). Bir klasör seçiyorsun — OneDrive ya da Google Drive klasörünü seçersen yedeklerin kendiliğinden buluta da gider. "Şimdi yedek al" ile ya da her gün / her hafta kendiliğinden: önce arşivlerin, ayarların ve geçmişin (birkaç saniye), sonra görsellerin sadece yenileri kopyalanır; ilk yedek uzun sürer, sonrakiler kısa. İş arka planda sürer, bu arada ARGUS\'u kullanmaya devam edebilirsin. Aynı yerden bir yedeği geri yükleyebilirsin (şu anki verin silinmez, kenara alınır).'),
      tt('Bir şeyi İzlendi yaptığında (tablodan, takvimden, Ne İzlesem\'den ya da bir dizinin son bölümünü işaretleyince) puanı boşsa sağ altta küçük bir kart "Kaç puan verirsin?" diye soruyor. "Sonra" ya da "Bir daha sorma" diyebilirsin.'),
      tt('Film serileri: detay penceresinde film bir serinin parçasıysa (Harry Potter, Transformers...) serinin bütün filmleri sırasıyla çıkıyor — kaçını izlediğin, sıradaki hangisi; arşivinde olmayanları tek tıkla İzlenecek\'e ekleyebilirsin.'),
      tt('Oyuncu ve yönetmen sayfası: detay penceresinde bir oyuncuya ya da Bilgiler\'deki yönetmen adına tıklayınca hayatı, arşivindeki yapımları (izlediklerin işaretli) ve arşivinde olmayan en bilinen işleri geliyor; tek tıkla İzlenecek\'e ekleyebilir ya da önizlemesine bakabilirsin.'),
      tt('Arşiv tablosunda arama yapınca önce adı eşleşenler geliyor: "harry" yazınca en üstte Harry Potter filmleri, sonra adında değil de başka bir yerinde (oyuncu, özet...) geçenler.'),
      tt('TMDB eşleştirmesi iyileşti: aynı adlı eski bir yapım (ör. "Transformers" ararken 1986 çizgi filmi) yanlışlıkla seçilmiyor.'),
    ],
    visuals: [
      { caption: tt('Yedekleme — 1 klasör seç (OneDrive / Google Drive buluta gider) · 2 arka planda ilerleme · 3 yedekten geri yükle'), Visual: YedekVisual },
      { caption: tt('1 film serisi: kaçını izledin, eksikleri ekle · 2 oyuncu / yönetmen sayfası · 3 izledikten sonra puan kartı'), Visual: SeriKisiVisual },
    ],
  },
  {
    version: 'v1.9.4',
    date: tt('27 Eylül 2026'),
    title: tt('Detay penceresinde oyuncular'),
    items: [
      tt('Detay penceresinde aşağı kaydırmışken bir oyuncuya tıklayınca açılan pencere sayfanın en üstünde açılıyordu, fark edilmiyordu — artık ekranın ortasında açılıyor. Aynı sorun "Benzer İçerikler"den açılan önizlemede de düzeltildi.'),
      tt('Detay penceresindeki oyuncu fotoğrafları artık yuvarlak değil, dikey (afiş gibi) kartlar; hepsi aynı hizada ve yüzler üstten hizalı.'),
      tt('Oyuncu penceresinde doğum yerinin başında "us" gibi harfler görünüyordu (bayrak işareti), temizlendi.'),
    ],
    visuals: [{ caption: tt('1 dikey oyuncu kartları · 2 oyuncu penceresi, nerede olursan ol ekranın ortasında'), Visual: OyuncuPencereVisual }],
  },
  {
    version: 'v1.9.3',
    date: tt('27 Eylül 2026'),
    title: tt('İzleme tarihinde başlangıç → bitiş'),
    items: [
      tt('İzleme Tarihi\'ne artık bitiş günü de eklenebiliyor (Notion\'daki "end date" gibi): dün başlayıp bugün bitirdiysen tarihin yanındaki → ile bitişini seç, "09.08.24 → 12.08.24" olarak görünür. Tabloda, detay penceresinde, sıralamada ve İstatistikler\'de bitiş günü esas alınıyor.'),
      tt('Takvimde aralıklı izlemeler başladığın gün "Başladın", bitirdiğin gün "Bitirdin" olarak görünüyor. Takvimden bir film eklerken son 30 gün içinde başlayıp bitirmediğin bir izlemesi varsa "Bu gün bitirdim" ya da "Yeni bir izleme" diye soruyor; bir diziyi "bu gün bitirdim" diye eklerken de tarih ilk izlediğin bölümün gününden başlıyor.'),
      tt('Bir dizinin bütün bölümlerini işaretleyince yazılan İzleme Tarihi artık sadece son günü değil, ilk bölümü izlediğin günden son bölümü izlediğin güne kadar olan aralığı gösteriyor.'),
      tt('Notion\'dan aktarılan ve "başlangıç → bitiş" olan izleme tarihleri iki ayrı tarihe bölünmüştü (takvim bunları "tekrar izledin" sanıyordu); tek aralık olarak düzeltildi. Notion\'dan yeni içe aktarmalarda da aralıklar doğru geliyor.'),
    ],
    visuals: [{ caption: tt('1 tarihin yanındaki → ile bitiş günü · 2 takvimde Başladın / Bitirdin · 3 dizi bitince ilk → son bölüm günü'), Visual: TarihAraligiVisual }],
  },
  {
    version: 'v1.9.2',
    date: tt('27 Eylül 2026'),
    title: tt('Bildirimler, bitince kendiliğinden İzlendi, yeni sezon haberleri'),
    items: [
      tt('Üst menüde yeni bir zil var: bildirimler burada birikiyor, okunmamış sayısı zilin üstünde yazıyor. Bir bildirime tıklayınca o kaydın detayı açılıyor; "Hepsini okundu say" ve "Temizle" de var. Uygulama açıkken yeni bir bildirim gelirse köşede kısa bir kart olarak da görünüyor.'),
      tt('Bir dizinin çıkmış bütün bölümlerini işaretleyince durumu kendiliğinden İzlendi oluyor ve son izlediğin bölümün tarihi İzleme Tarihi\'ne ekleniyor. Bildirimde dizinin bitip bitmediği de yazıyor ("Dizi bitti" ya da "Yeni sezon çıkınca haber vereceğim"). Tersi de var: bitmiş bir dizide bir bölümün işaretini kaldırırsan durum İzleniyor\'a geri dönüyor.'),
      tt('İzlendi dizilerine yeni bölüm çıkınca durum kendiliğinden İzleniyor\'a geçiyor ve bildirim geliyor. Yeni sezonun tarihi açıklanınca da bir kez haber veriliyor ("4. sezon 12 Mart\'ta başlıyor").'),
      tt('Detay penceresinde dizilerin yanında TMDB\'ye göre durumu yazıyor: "Dizi bitti", "Dizi iptal edildi", "Yeni sezon bekleniyor" ya da tarih belliyse "4. sezon: 12 Mart". Final mi sezon finali mi diye düşünmene gerek kalmıyor.'),
      tt('Telefonda üst menü biraz sıkılaştırıldı, sayfa adları daha rahat sığıyor.'),
    ],
    visuals: [{ caption: tt('1 zil ve okunmamış sayısı · 2 bildirim listesi · 3 detayda dizinin durumu (bitti / yeni sezon)'), Visual: BildirimVisual }],
  },
  {
    version: 'v1.9.1',
    date: tt('27 Eylül 2026'),
    title: tt('Arşiv geçmişi, kaydın ne zaman eklendiği; Ne İzlesem sonuç ekranı düzeltmeleri'),
    items: [
      tt('Yeni: Arşiv geçmişi. ARGUS artık arşivindeki her eklemeyi, değişikliği ve silmeyi kendiliğinden kaydediyor. Tablodaki yeni "Geçmiş" (saat) düğmesinden gün gün ne değiştiğini görürsün: "3 eklendi · 5 değişti · 1 silindi", değişenlerde hangi alanın neyden neye döndüğü (ör. Durum: İzlenecek → İzlendi). Her birini tek tıkla geri alabilirsin — yanlışlıkla sildiğin bir kaydı "Geri getir"le geri getirirsin. Arşivin her günün başındaki hali de saklanıyor; "Arşivi bu hale döndür" ile bütün arşivi o güne döndürebilirsin (dönmeden önceki hal de saklanır, fikrini değiştirirsen geri gelirsin).'),
      tt('Geçmiş için 5 GB yer ayrıldı. Dolarsa sana soruluyor: alanı 5 GB daha artırayım mı, yoksa en eski geçmişten başlayarak sileyim mi? Cevap vermezsen hiçbir şey silinmez. Geçmiş penceresindeki "⚙ Alan ayarları"ndan ne kadar yer kullanıldığını görür, sınırı değiştirir (1–50 GB ya da istediğin bir değer) ya da istediğin an en eskilerden silip yer açarsın.'),
      tt('Tablodaki satırların altı nokta menüsünün altında artık o kaydın ne zaman eklendiği, en son ne zaman değiştiği ve son değişiklikleri yazıyor; "Tüm geçmişi" ile sadece o kaydın geçmişini açarsın. (Notion\'dan aktardıklarında eklenme tarihi olarak aktarıldıkları gün görünür — Notion o bilgiyi vermiyor.)'),
      tt('Ne İzlesem\'in sonuç ekranında "Fragman · Nerede izlenir"e ya da "Detayı aç"a basınca bulunan sonuç kayboluyordu — artık pencere sonucun üstünde açılıyor, kapatınca aynı sonuca geri dönüyorsun.'),
      tt('"↻ Tekrar getir" artık sağ üstte, "Kapat"ın solunda: mavi çerçeveli, üzerine gelince mavi doluyor. "Kapat" da kırmızı çerçeveli, üzerine gelince kırmızı doluyor. Alttaki ikinci "Kapat" kaldırıldı.'),
    ],
    visuals: [
      { caption: tt('Arşiv geçmişi — 1 altı nokta menüsünde eklenme ve değişiklik tarihleri · 2 her değişiklik geri alınabilir · 3 kullanılan alan; ⚙ Alan ayarları ile sınırı değiştir'), Visual: GecmisVisual },
      { caption: tt('1 sağ üstte Tekrar getir (mavi) ve Kapat (kırmızı) · 2 fragman penceresi sonucun üstünde açılır, kapatınca sonuç yerinde'), Visual: NeIzlesemPencereVisual },
    ],
  },
  {
    version: 'v1.9',
    date: tt('27 Eylül 2026'),
    title: tt('Yeni: Takvim · her yerde çoklu ve ters filtre, yeni Ne İzlesem sonuç ekranı, durdurup devam ettirilebilen Genel Güncelleme'),
    items: [
      tt('Yeni Takvim sayfası (profil menüsü › Takvim): ay ay hangi gün ne izlediğini posterleriyle görürsün. Bir günde birden fazla şey varsa hepsi alt alta sıralanır, o günün kutusu uzar. Dizilerde bölüm bölüm görünür (ör. "8 bölüm · S1 · B1–B8"), diziyi bitirdiğin gün "bitirdin", tekrar izlediğin film "↻" ile işaretli. Üstte ayın özeti var: kaç film, kaç bölüm, kaç saat, kaç gün.'),
      tt('Takvim ileriye de bakıyor: izlediğin dizilerin çıkacak bölümleri ve izleneceklerindeki filmlerin vizyon tarihleri kesik çizgiyle görünüyor.'),
      tt('Takvimde bir günün numarasına tıklayınca yanda o gün açılıyor; oradan "Bu gün şunu izledim" diye arşivinde arayıp tarihi o güne ekleyebilirsin. Dizi seçersen sezon sezon hangi bölümleri izlediğini işaretliyorsun ("Bu sezonun hepsini seç" de var), istersen "diziyi bu gün bitirdim" diyorsun. Yanlış eklediğini ya da o güne ait bir kaydı yanındaki × ile o günden kaldırabilirsin — kaydın kendisi silinmez.'),
      tt('Takvimde ekleme kutusunda yazmadan önce en son izlediğin 4 içerik "Son izlediklerin" olarak hazır duruyor, tek tıkla seçiliyor. Her içeriğin altında daha önce ne zaman izlediğin yazıyor (filmde kaç kez ve en son ne zaman, dizide en son hangi bölüm); bölüm listesinde de daha önce izlediğin bölümlerin yanında tarihi çıkıyor. Yine de eklenebiliyor — bir şeyi birkaç günde izlediysen her gün için ayrı ayrı ekleyebilirsin.'),
      tt('Takvimden açılan detay penceresinde de tablodaki gibi bölüm işaretleyip tekrar izleme tarihi ekleyebiliyorsun; pencereyi kapatınca takvim hemen güncelleniyor.'),
      tt('Takvimin Yıl görünümü: yılın bütün günleri renkli kutucuklarla (ne kadar koyu, o gün o kadar çok izleme), izleme yaptığın gün sayısı, en uzun serin, şu anki serin ve en yoğun ayın. Filtre de var (ör. sadece diziler ya da ✕ Animasyon). İstatistikler\'deki aylık grafikte bir aya tıklayınca takvim o ayda açılıyor.'),
      tt('Ana sayfada yeni "Geçmiş yıllarda bugün" satırı: önceki yıllarda bugün ne izlediğini gösteriyor ("1 yıl önce"). O gün için bir şey yoksa görünmüyor; Ana Sayfa Ayarları\'ndan kapatılabilir ve kaçıncı satırda olacağı seçilebilir.'),
      tt('Ne İzlesem\'in sonuç ekranı yenilendi: animasyon bitince mavi ışıklı ekranda seçilen içeriğin posteri (ya da yatay görseli), yanında logosu, bilgileri, türleri ve kısa özeti çıkıyor; altta "↻ Tekrar getir". TMDB\'den geldiyse "+ İzleneceklere ekle", "İzledim", "Bir daha gösterme"; arşivinden geldiyse durumuna göre soruyor: izlenecekse "Başlıyorum", izliyorsan "Bitirdim", izlediysen "Bugün yine izledim".'),
      tt('Genel Güncelleme\'yi durdurup sonra kaldığın yerden devam ettirebiliyorsun — sayfa yenilense ya da ARGUS kapanıp açılsa bile "▶ Devam et" düğmesi kalan kayıtlarla bekliyor.'),
      tt('Genel Güncelleme sürerken tablonun üstünde ayrıntı kutusu var: ilerleme çubuğu, şu an hangi kaydın doldurulduğu, kaç güncellendi / kaç bulunamadı, tahmini kalan süre ve her kayıtta nelerin eklendiği (ör. "Film · eklendi: Poster, Banner, Tür").'),
      tt('Dişli menüsü ("TMDB\'den neler gelsin?") daha anlaşılır: her alanın ARGUS\'ta ne işe yaradığı ve hangi sütununa yazacağı yazıyor. Sütunun adı farklıysa (ör. Sinopsis yerine "Özet") oradan o sütunu seçebilirsin; hiç yoksa aynı yerden yeni sütun eklersin. "Hepsini aç" düğmesi de var. Genel Güncelleme öncesi pencere de sütunu bulunamayan alan için "var olan şu sütuna mı yazayım, yeni mi açayım?" diye soruyor.'),
      tt('Filtre olan her yerde artık birden fazla seçim ve "gelmesin" var: arşiv tablosu, vitrin, Ne İzlesem, Sayfalar ve Modlar. Bir sütunu açıp değere bir kez tıklarsan ✓ gelsin, iki kez tıklarsan ✕ gelmesin. Birden fazla sütunda seçim yapabilirsin (ör. Tür: ✓ Korku ✕ Komedi, Ülke: ✕ ABD) — hepsi birlikte uygulanır.'),
      tt('Keşfet\'te ve Ne İzlesem\'in TMDB modunda da türler için ✓ gelsin / ✕ gelmesin seçilebiliyor.'),
      tt('Sağlık Kontrolü\'nde yeni "Sorulmayanlar" listesi: "bir daha sorma" dediğin alanları kayıt kayıt görüp ↺ ile tek tek ya da bir alanın hepsini birden yine sorulur yapabilirsin.'),
      tt('Genel Güncelleme\'den önce, tablonda bazı sütunlar yoksa (ör. Kapak Adı) ya da dişli menüsünden bazı alanları kapattıysan küçük bir pencere çıkıyor: hepsinin gelmesini öneriyor ve eksik sütunlar da gelsin mi diye soruyor. "Gelmesin" dediğin alan için tabloya boş sütun eklenmiyor. İçe aktarma bitince de bu öneri yazıyor.'),
      tt('Genel Güncelleme sürerken "yeni güncelleme var" sorusu artık çıkmıyor, iş bitince soruluyor — önceden "Şimdi Güncelle"ye basılırsa sayfa yenilenip güncelleme yarıda kalıyordu. Kayıtlar da artık daha güvenli yazılıyor: yazma anında ARGUS kapanırsa dosya yarım kalmıyor.'),
    ],
    visuals: [
      { caption: tt('Takvim — 1 bir günde ne varsa alt alta, kutu uzar · 2 kesik çizgili: yaklaşan bölüm / vizyon'), Visual: TakvimAyVisual },
      { caption: tt('Gün paneli — 1 × ile o günden kaldır · 2 son izlediklerin, tek tık · 3 bölüm seç; ✓ olanları daha önce izlemişsin'), Visual: TakvimGunVisual },
      { caption: tt('Takvim, Yıl görünümü — 1 izleme günü, en uzun seri, şu anki seri, en yoğun ay'), Visual: TakvimYilVisual },
      { caption: tt('Çoklu ve ters filtre — 1 seçtiklerin üstte · 2 bir tık ✓, iki tık ✕ · 3 filtre olan her yerde'), Visual: CokluFiltreVisual },
      { caption: tt('Ne İzlesem sonucu — 1 poster ve mavi ışık · 2 logo, bilgiler, özet · 3 ekle / izledim; altta Tekrar getir'), Visual: NeIzlesemSonucVisual },
      { caption: tt('Genel Güncelleme — 1 o an ne yaptığı · 2 her alan hangi sütuna yazacak · 3 durdur, sonra devam et'), Visual: GenelGuncellemeVisual },
    ],
  },
  {
    version: 'v1.8.2',
    date: tt('26 Eylül 2026'),
    title: tt('Otomatik satırlara gelsin / gelmesin filtresi, ülke etiketleri düzeldi'),
    items: [
      tt('Ana Sayfa Ayarları → "En altta otomatik doldur" açıkken artık hangi satırların gelip hangilerinin gelmeyeceğini seçebiliyorsun: bir sütunu (Tür, Ülke...) açıp değerlere tıkla — bir kez tıklayınca ✓ gelsin, bir daha tıklayınca ✕ gelmesin. İkisinden de istediğin kadar seçebilirsin; bir sütunun tamamını da "Hiç gelmesin" ile kapatabilirsin.'),
      tt('TMDB\'den doldururken yeni eklenen ülke etiketlerinin başında bayrak işareti (bazı yerlerde "HR", "CH" gibi harf olarak görünüyordu) ve İngilizce ad ("Croatia") çıkıyordu. Artık diğer ülkeler gibi sade Türkçe ad yazılıyor; arşivindeki bu şekilde eklenmiş 6 ülke de düzeltildi (Hırvatistan, Porto Riko, İsviçre, Kenya, Yunanistan, Romanya).'),
    ],
    visuals: [
      { caption: tt('1 ✓ gelsin / ✕ gelmesin · 2 bir sütunun tamamını kapat · 3 ülke adları Türkçe ve bayraksız'), Visual: OtomatikFiltreVisual },
    ],
  },
  {
    version: 'v1.8.1',
    date: tt('26 Eylül 2026'),
    title: tt('Yenilenen arşiv tablosu, detay penceresi, menü ve arama; vitrin görünümleri, En İyi 10, İstatistikler, Ayarlar ve Yardım Merkezi'),
    items: [
      tt('Ayarlar\'ın iç sekmeleri yenileniyor: API anahtarı artık gizli görünüyor (göster düğmesiyle) ve bağlantı durumu yazıyor; İçe Aktar\'da dosyayı sürükleyip bırakabiliyorsun; Şablonlar, Sayfalar, Modlar ve Ne İzlesem düzenlendi. Keşfet ve Sağlık Kontrolü pencereleri yenilendi; Sağlık Kontrolü\'nde arşivin yüzde kaçının sağlıklı olduğu yazıyor. Tablo rehberi yeni araç çubuğuna göre güncellendi. Arama açıkken sağda çıkan ikinci kaydırma çubuğu kaldırıldı.'),

      tt('Üst menü ve profil menüsü yenilendi: profil resmin yuvarlak, menüde profilin en üstte, diğer profillere tek tıkla geçiş, ikonlu satırlar ve Koyu/Açık tema düğmesi. Telefonda sayfa bağlantıları artık iki satıra kaymıyor.'),
      tt('Arama yenilendi: klavyeden "/" ile açılıyor; aradığın isim bir oyuncuya, türe ya da ülkeye uyuyorsa onlar fotoğraflı olarak en üstte çıkıyor; sonuçlar "Adında geçenler" ve "Diğer eşleşmeler" diye ayrılıyor.'),
      tt('Ne İzlesem animasyonunda hangi aşamada olduğu daha belirgin yazıyor; yarıda kesmek için "Vazgeç" düğmesi ve Esc tuşu var.'),
      tt('Kayıt detayı penceresi baştan yenilendi: poster, Kapak Adı logosu ve renkli etiketler (puan, durum, kategori, yıl, süre) büyük görselin üzerine biniyor; altında solda özet, bölümler, yuvarlak fotoğraflı oyuncular (ızgara halinde, "Tümünü göster" ile hepsi) ve benzer içerikler, sağda kaydırırken yanında kalan bir bilgi sütunu: kriter kriter "Puanın", izleme tarihlerin ve kaç bölüm izlediğin, bilgiler ve Nerede İzlenir. Fragman düğmeleri artık üstte, Kapat\'ın yanında.'),
      tt('Sezon düğmelerinde o sezondan kaç bölüm izlediğin yazıyor (7/10), sezonun hepsi izlendiyse ✓.'),
      tt('Arşiv tablosu yenilendi: üstte tek tıkla durum filtresi (Hepsi · İzlendi · İzlenecek · Yarım · İzleniyor, sayılarıyla), kaydın adının yanında küçük afiş, sağa kaydırınca solda sabit kalan ad sütunu, hücreye sığmayan etiket ve tarihler için "+2" gibi sayılar.'),
      tt('Tabloda yeni "Rahat" görünüm (daha büyük satır ve afiş) — üç çizgili simgeyle Sıkı/Rahat arasında geçiliyor. Araç çubuğu gruplara ayrıldı, simgelerin üzerine gelince ne işe yaradıkları yazıyor; başlıkta kaç kayıt olduğu, filtre açıkken altta kaç tanesinin gösterildiği görünüyor.'),
      tt('İstatistikler yenilendi: yeni özet kutucukları (izlenecek sayısı, bu yıl izlediklerin, izlenen oranı), yeni grafikler (son 12 ayda aylara göre izlediklerin, puan dağılımı), oyuncular fotoğraflı kartlarla; grafiklerin üzerine gelince tam sayılar çıkıyor ve açık temada da renkler düzgün.'),
      tt('Vitrin için üç görünüm (Ana Sayfa Ayarları › Görünüm › Vitrin): Klasik (eskisi gibi), Sinema (ekranı kenardan kenara kaplar, menünün arkasına kadar uzanır) ve Slayt (fragman yok; birkaç içerik 8 saniyede bir sırayla değişir, alttaki noktalardan seçilir, fareyle üstüne gelince durur).'),
      tt('Yeni satır: "Arşivindeki En İyi 10" — en yüksek puan verdiğin 10 içerik, yanlarında büyük sıra numaralarıyla. Ayarlar\'dan açılıp kapanıyor.'),
      tt('"Yeni Bölümler" ve "En İyi 10" satırlarının ana sayfada kaçıncı sırada görüneceğini seçebiliyorsun.'),
      tt('Satır başlıklarının büyüklüğü artık ayarlanabiliyor: Küçük, Orta, Büyük.'),
      tt('Ana sayfa ayarlarının bazı durumlarda (sayfa yenilenirken ya da profil değiştirirken) boş ayarlarla üzerine yazılıp menü sayfalarının ve bölümlerin kaybolması düzeltildi.'),
      tt('Yardım Merkezi yenilendi ve güncellendi: konular gruplara ayrıldı (Başlarken, Ana Sayfa, Arşiv, Keşfet ve İzle, Diğer), her konuda nereden ulaşılacağı ve kısa ipuçları var, üstte konu arama kutusu, en altta sık sorulan sorular. Keşfet, Sağlık Kontrolü, TMDB ile doldurma, Yeni Bölümler, En İyi 10, Nerede İzlenir, İstatistikler ve tema gibi eksik anlatılan her şey eklendi.'),
      tt('Ayarlar ekranı yenilendi: soldaki menüde her bölümün ikonu ve kısa açıklaması var, içerik düzenli bir kartın içinde; telefonda menü üstte yatay duruyor. Hangi sekmede kaldığını da hatırlıyor.'),
      tt('Ana Sayfa Ayarları › Görünüm artık Genel, Vitrin ve Satırlar diye başlıklı kartlara ayrılmış; alt sekmeler de daha kolay seçilen düğmeler oldu.'),
      tt('Veritabanı\'ndaki arşiv kartları yenilendi; ana sayfada gösterilen arşivin yanında "Ana sayfada" yazıyor.'),
      tt('Yama Notları ekranı yenilendi: üstte kurulu sürüm ve son güncelleme, altında tek tıkla istediğin sürüme atlayabildiğin bir şerit, güncellemeler de güne göre gruplu.'),
      tt('En yeni sürümler açık, eskiler katlı geliyor — başlığa tıklayınca açılıyor, istersen "Hepsini aç".'),
      tt('Çizimlere tıklayınca büyük hali açılıyor.'),
      tt('v1.7, v1.7.1 ve v1.8 notlarına da neyin değiştiğini gösteren çizimler eklendi.'),
    ],
    visuals: [{ caption: tt('Sinema vitrini ve Arşivindeki En İyi 10'), Visual: SinemaVisual }],
  },
  {
    version: 'v1.8',
    date: tt('25 Eylül 2026'),
    title: tt('Filtreden dönüş düzeltmesi, Güncelle'),
    items: [
      tt('Tablodan bir içeriğin detayına girip oyuncu filtresine geçince, "Filtreyi Kaldır ve Geri Dön" artık tablonun başına değil, tam kaldığın yere dönüyor.'),
      tt('Altı nokta menüsündeki ve detay penceresindeki TMDB düğmesi artık her kayıtta "Güncelle" yazıyor — önceden kayda göre bazen "TMDB\'den Doldur" bazen "Bölümleri Güncelle" yazıyordu ama hepsi aynı işi yapıyordu.'),
    ],
    visuals: [
      { caption: tt('Altı nokta menüsünde her kayıtta "Güncelle"'), Visual: GuncelleVisual },
    ],
  },
  {
    version: 'v1.7.1',
    date: tt('24 Eylül 2026'),
    title: tt('Onay soruları tıkladığın yerde'),
    items: [
      tt('"Silmek istediğine emin misin?" gibi sorular artık ekranın sağ alt köşesinde değil, tıkladığın düğmenin hemen yanında çıkıyor.'),
    ],
    visuals: [
      { caption: tt('Onay sorusu tıkladığın düğmenin yanında'), Visual: OnayYeriVisual },
    ],
  },
  {
    version: 'v1.7',
    date: tt('24 Eylül 2026'),
    title: tt('Gizli sütunlar, Kapat düğmesi, Benzer İçerikler, puan kaldırma'),
    items: [
      tt('Bazı sütunlar gizliyken başka bir sütunu sürükleyip yerini değiştirince gizli sütunlar tablodan kayboluyordu; TMDB araması da yerlerine boş yenilerini açıyordu. Artık gizli sütunlar olduğu yerde kalıyor.'),
      tt('Tablodaki bir hücreyi düzenlerken (puan, tür, tarih…) açılan kutuda artık "Kapat" düğmesi var — kapatmak için boş bir yere tıklamana gerek yok.'),
      tt('Detay penceresindeki "Benzer İçerikler"de bir afişe ya da ada tıklayınca o içeriğin detay penceresi açılıyor: görsel, fragman, özet, nerede izlenir ve ekleme düğmeleri.'),
      tt('Veritabanındaki detay penceresinden bir oyuncuya (ya da türe, ülkeye) tıklayıp filtreye geçtiysen, "Filtreyi Kaldır ve Geri Dön" seni artık ana sayfaya değil, kaldığın yere — tabloya ve açık olan detay penceresine — geri götürüyor.'),
      tt('Tablodaki puanı artık kaldırabiliyorsun: her kriterin yanındaki × ile tek tek, altta "Puanı kaldır" ile tamamen.'),
      tt('Tabloda bir kaydı TMDB\'den doldurunca (ya da Genel Güncelleme sırasında) sayfa artık en başa sıçramıyor, kaldığın yerde kalıyor.'),
    ],
    visuals: [
      { caption: tt('Gizli sütunlar sürüklemede kaybolmuyor'), Visual: GizliSutunVisual },
      { caption: tt('Puan kutusu: × ile kaldır, Kapat düğmesi'), Visual: KapatPuanVisual },
      { caption: tt('Benzer İçerikler\'den detay penceresi'), Visual: BenzerDetayVisual },
      { caption: tt('Filtreden kaldığın yere dönüş'), Visual: FiltreDonusVisual },
    ],
  },
  {
    version: 'v1.6.4',
    date: tt('23 Eylül 2026'),
    title: tt('Yama notlarında çizimler'),
    items: [tt('Yama notları artık neyin değiştiğini ya da eklendiğini küçük çizimlerle de gösteriyor.')],
  },
  {
    version: 'v1.6.3',
    date: tt('23 Eylül 2026'),
    title: tt('"Şimdi Güncelle" düzeltmesi'),
    items: [
      tt('"Şimdi Güncelle"ye basınca ARGUS artık gerçekten yeni sürümle yeniden başlıyor — önceden bazı yeni özellikler uygulamayı elle kapatıp açana kadar çalışmıyordu.'),
      tt('Güncellemeden sonra fazladan bir tarayıcı sekmesi açılmıyor; sayfa, yeni sürüm hazır olunca kendiliğinden yenileniyor.'),
    ],
  },
  {
    version: 'v1.6.2',
    date: tt('23 Eylül 2026'),
    title: tt('Ne İzlesem TMDB\'den de seçebiliyor'),
    items: [
      tt('Ne İzlesem artık arşivinde olmayan içeriklerden de seçebiliyor: Ana Sayfa Ayarları → Ne İzlesem\'de "Nereden seçilsin" kısmından TMDB\'yi seç; film, dizi ya da karışık, tür ve popüler/en yüksek puanlı seçilebiliyor.'),
      tt('Kazanan çıkınca arşivdeki detay penceresi gibi bir önizleme açılıyor: yatay görsel, Kapak Adı logosu, fragman, özet, türler ve Türkiye\'de nerede izlenebildiği; tek tıkla izleneceklere ekle, izlediysen tarih ve puanla kaydet ya da bir daha gösterme.'),
      tt('Ne İzlesem\'in animasyonu ve açtığı pencere artık sayfa aşağı kaydırılmışken kaybolmuyor, tablonun arkasında da kalmıyor.'),
      tt('Detay penceresindeki posterin boyu artık yanındaki yazının uzunluğuna göre değişmiyor, her kayıtta aynı boyda.'),
      tt('Benzer İçerikler ve Keşfet kartlarındaki düğmeler artık hepsi aynı hizada — ad kısa ya da uzun olsun kaymıyor.'),
      tt('Keşfet ve Ne İzlesem\'de "İzledim" derken izleme tarihi artık zorunlu değil — hatırlamıyorsan "Hatırlamıyorum" deyip tarihsiz ekleyebilirsin.'),
    ],
    visuals: [
      { caption: tt('Ne İzlesem: TMDB\'den seçim ve önizleme'), Visual: NeIzlesemTmdbVisual },
    ],
  },
  {
    version: 'v1.6.1',
    date: tt('23 Eylül 2026'),
    title: tt('Keşfet, Nerede İzlenir, Yeni Bölümler'),
    items: [
      tt('Keşfet: arşiv tablosunun sağ üstündeki pusula. Film ya da dizi, tür, sayı ve sıralama seçip arşivinde olmayan içerikleri getiriyor; beğendiğini "İzlenecek" olarak ekliyorsun, izlediysen tarih ve puanla "İzledim" diyorsun, istemediğini gizliyorsun.'),
      tt('Detay penceresinde "Nerede İzlenir": Türkiye\'de hangi platformda abonelikle, kiralık ya da satın alınarak izlenebildiği — her açılışta güncel bilgi.'),
      tt('Detay penceresinde "Benzer İçerikler": tek tıkla izlenecekler listene ekleyebiliyorsun.'),
      tt('Ana sayfada "Yeni Bölümler": izlemekte olduğun dizilerin yeni çıkan ve bu hafta çıkacak bölümleri en üstte. Ana Sayfa Ayarları\'ndan kapatılabilir.'),
      tt('Sütunların artık bir "Görevi" var (Poster, Durum, Tür…): sütun adlarını istediğin gibi değiştirebilirsin, poster, istatistikler ya da TMDB doldurma bozulmaz.'),
      tt('Sağlık Kontrolü\'nde gerçekten olmayan bir şey (ör. hiç fragmanı olmayan film) için "bir daha sorma" diyebiliyorsun.'),
      tt('Ayarlarda yaptığın değişiklikler artık sayfayı yenilemeden her yerde hemen geçerli.'),
      tt('Sütun menüsündeki açılır listelerden seçim yaparken menünün kapanması düzeltildi.'),
      tt('Bir oyuncuya ya da etikete tıklayınca açılan listede bazen üstte vitrin de çıkması düzeltildi.'),
      tt('Tablonun en altındaki satırlarda altı nokta menüsü artık ekrana sığmıyorsa yukarı doğru açılıyor, tüm seçenekler görünüyor.'),
    ],
    visuals: [
      { caption: tt('Keşfet: tablonun sağ üstündeki pusula'), Visual: KesfetVisual },
      { caption: tt('Detay penceresi: Nerede İzlenir ve Benzer İçerikler'), Visual: DetayEkleriVisual },
      { caption: tt('Ana sayfada Yeni Bölümler'), Visual: YeniBolumlerVisual },
      { caption: tt('Sütunların "Görevi"'), Visual: GorevVisual },
    ],
  },
  {
    version: 'v1.6',
    date: tt('23 Eylül 2026'),
    title: tt('Ne İzlesem görsel seçimi, Sağlık Kontrolü, arama iyileştirmeleri'),
    items: [
      tt('"Ne İzlesem?" ayarlarına görsel seçimi eklendi: Dikey (poster), Yatay (banner) ya da Otomatik (önce dikey, yoksa yatay). Kartlar seçilen görselin şekline göre dağılıyor.'),
      tt('"Ne İzlesem?" artık ayarlarda yaptığın değişiklikleri sayfayı yenilemeden hemen kullanıyor.'),
      tt('Açık temada vitrindeki bilgi satırı ve özet yazısı artık okunaklı (siyaha dönmüyor).'),
      tt('Yeni Sağlık Kontrolü paneli: kapak görseli olmayan, eksik bilgili ya da görseli silinmiş kayıtları tek listede gösteriyor.'),
      tt('Sağlık Kontrolü artık her kaydın yanında tam olarak neyinin eksik olduğunu yazıyor, "Yönetmen yok" gibi düğmelerle süzülebiliyor ve "Tümünü göster" ile listenin tamamı açılabiliyor.'),
      tt('Aynı isimde bir kayıt zaten varsa başlığı yazarken uyarı çıkıyor.'),
      tt('Arşiv içindeki arama artık Tür, Ülke, Oyuncular gibi etiketlerde de arıyor.'),
      tt('TMDB güncellemesi, arşivde olmayan sütunları artık kendisi oluşturuyor.'),
      tt('Arşiv tablosunun sağ üstüne "i" (rehber) butonu eklendi — tablonun nasıl kullanıldığını, hangi sütun tipinin ne için seçileceğini ve oyuncu eklemeyi çizimlerle anlatıyor.'),
      tt('Sütun adları düzenlendi: "video", "sinopsis" ve "KAPAK ADI" artık "Video", "Sinopsis" ve "Kapak Adı" — hepsi aynı yazım düzeninde.'),
    ],
    visuals: [
      { caption: tt('Ne İzlesem: dikey / yatay görsel'), Visual: GorselSekliVisual },
      { caption: tt('Sağlık Kontrolü: neyin eksik olduğu'), Visual: SaglikVisual },
      { caption: tt('Tablo rehberi (i butonu)'), Visual: RehberVisual },
    ],
  },
  {
    version: 'v1.5',
    date: tt('22 Eylül 2026'),
    title: tt('Versiyon numarası, tek tıkla güncelleme'),
    items: [
      tt('Artık her sürümün bir numarası var (pp menüsünde görünür) — güncellendiğini anlamak kolaylaştı.'),
      tt('Sağ altta "yeni güncelleme var" bildirimi çıkınca artık orada bekleyip uygulamayı yeniden açmana gerek yok, "Şimdi Güncelle"ye basman yeterli.'),
    ],
  },
  {
    version: 'v1.4',
    date: tt('22 Eylül 2026'),
    title: tt('Toplu işlemler, açık tema, güvenlik'),
    items: [
      tt('Açık (beyaz) tema eklendi — sağ üstteki profil menüsünden değiştirilebiliyor.'),
      tt('"Ne İzlesem?" — arama kutusunun yanındaki butona tıklayınca arşivinden rastgele bir kayıt seçip detayını açıyor.'),
      tt('Seçim/Çoklu Seçim sütunlarında toplu seçenek silme, herhangi bir sütunun değerini tüm kayıtlarda tek seferde temizleme.'),
      tt('Var olan bir arşive sonradan toplu görsel ekleme (dosya adı kaydın başlığıyla eşleşince otomatik yükleniyor).'),
      tt('TMDB güncellemesi artık "dolu alanların da üzerine yazılsın mı" diye sorabiliyor, hata mesajları daha açıklayıcı.'),
      tt('Vitrindeki ve kart üzerine gelince açılan videoların oynatması artık birbirini engellemiyor, aşağı kaydırınca duruyor.'),
      tt('Güvenlik: koda gömülü olan bir API anahtarı kaldırıldı.'),
    ],
  },
  {
    version: 'v1.3',
    date: tt('20-21 Eylül 2026'),
    title: tt('Mod satırı, bölüm/sezon takibi'),
    items: [
      tt('"Bunları da İzle" mod satırı — ruh haline göre öneri, 10 hazır mod ve görselleriyle geliyor, kendi modlarını da ekleyebiliyorsun.'),
      tt('Dizilerde bölüm bazlı izleme takibi ve tekrar izleme tarihleri.'),
      tt('Ana Sayfa Ayarları yeniden düzenlendi — görünüm tarzı (Yatay/Dikey), kart boyutu, vitrin, sayfalar hepsi tek yerde.'),
    ],
  },
  {
    version: 'v1.2',
    date: tt('14-15 Eylül 2026'),
    title: tt('TMDB entegrasyonu, puanlama'),
    items: [
      tt('TMDB\'den otomatik doldurma (poster, oyuncular, tür, sinopsis, fragman, yaş sınırı) — kendi ücretsiz API anahtarınla.'),
      tt('Kriter bazlı puanlama sistemi (Senaryo, Oyunculuk gibi kendi kriterlerini tanımlayabiliyorsun).'),
      tt('Notion\'dan CSV ile içe aktarma.'),
    ],
  },
  {
    version: 'v1.1',
    date: tt('11 Eylül 2026'),
    title: tt('Bulutsuz, tamamen yerel'),
    items: [
      tt('ARGUS tamamen bu bilgisayarda çalışacak şekilde yeniden kuruldu — internete ya da bir hesaba ihtiyaç yok, tüm veriler bu klasörde gerçek dosyalar olarak duruyor.'),
      tt('Birden fazla profil desteği ("Kim izliyor?" ekranı) — her profilin kendi arşivleri/ayarları.'),
    ],
  },
  {
    version: 'v1.0',
    date: tt('Başlangıç'),
    title: tt('ARGUS\'un temelleri'),
    items: [
      tt('Notion\'daki gibi kendi arşivlerini oluşturup istediğin sütunları ekleyebildiğin, Galeri/Tablo görünümlü bir uygulama.'),
    ],
  },
]

// Kullanıcı "yama notları ekranı daha güzel olabilir" dedi. Düzen: üstte kurulu sürüm + kısa
// istatistikler, altında tek tıkla bir sürüme atlanan şerit, sonra GÜNE göre gruplanmış bir zaman
// çizelgesi (aynı güne birden çok sürüm düşebiliyor — bkz. numara kuralı). En yeni sürüm öne
// çıkarılıyor; liste uzadığı için sadece ilk birkaç sürüm açık başlıyor, gerisi başlığa tıklayınca
// açılıyor. Çizimlere tıklayınca büyük hali açılıyor.
const OPEN_BY_DEFAULT = 3

type Visual = NonNullable<PatchEntry['visuals']>[number]

function groupByDate(entries: PatchEntry[]) {
  const groups: { date: string; entries: PatchEntry[] }[] = []
  for (const e of entries) {
    const last = groups[groups.length - 1]
    if (last && last.date === e.date) last.entries.push(e)
    else groups.push({ date: e.date, entries: [e] })
  }
  return groups
}

// "24 Eylül 2026" → gün "24", geri kalanı "Eylül 2026"; "Başlangıç" gibi tarih olmayanlar olduğu gibi.
function splitDate(date: string) {
  const m = date.match(/^([\d–-]+)\s+(.+)$/)
  return m ? { day: m[1], rest: m[2] } : { day: '', rest: date }
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

function ZoomIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  )
}

function StatTile({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 px-3 sm:px-4 py-2.5 sm:py-3 text-left min-w-0">
      <p className="text-[10px] sm:text-[11px] uppercase tracking-wide text-neutral-500 truncate">{label}</p>
      <p className="text-base sm:text-lg font-semibold mt-0.5 truncate" style={accent ? { color: BRAND_TEXT } : undefined}>
        <span className={accent ? undefined : 'text-neutral-100'}>{value}</span>
      </p>
    </div>
  )
}

function VisualZoom({ visual, onClose }: { visual: Visual; onClose: () => void }) {
  useEscape(true, onClose)
  const { Visual: V, caption } = visual
  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" onClick={onClose}>
      <figure className="w-full max-w-3xl rounded-2xl border border-neutral-800 bg-neutral-950 p-4" onClick={(e) => e.stopPropagation()}>
        <V />
        <figcaption className="flex items-center justify-between gap-3 mt-3">
          <span className="text-sm text-neutral-300">{caption}</span>
          <button onClick={onClose} className="text-sm text-neutral-500 hover:text-neutral-50 transition">
            {tt('Kapat')}
          </button>
        </figcaption>
      </figure>
    </div>
  )
}

function EntryCard({
  entry,
  latest,
  open,
  onToggle,
  onZoom,
  kindFilter,
  query = '',
  fresh = false,
}: {
  entry: PatchEntry
  latest: boolean
  open: boolean
  onToggle: () => void
  onZoom: (v: Visual) => void
  kindFilter: ItemKind | null
  // O10: arama (searchFold'dan geçmiş) — başlık eşleşmiyorsa sadece eşleşen maddeler görünür
  query?: string
  // Son ziyaretinden beri gelen sürüm
  fresh?: boolean
}) {
  const titleHit = Boolean(query) && searchFold(entry.title).includes(query)
  const visuals = entry.visuals ?? []
  const summary = [tt('{0} değişiklik', entry.items.length), visuals.length ? tt('{0} çizim', visuals.length) : ''].filter(Boolean).join(' · ')
  return (
    <article
      id={`surum-${entry.version}`}
      className={`scroll-mt-24 relative overflow-hidden rounded-2xl border transition ${
        latest ? 'border-[#00c0fa]/40 bg-[#00c0fa]/[0.05]' : 'border-neutral-800 bg-neutral-900/50 hover:border-neutral-700'
      }`}
    >
      {latest && <div className="absolute inset-x-0 top-0 h-0.5" style={{ background: BRAND_GRADIENT }} />}
      {fresh && <div aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: BRAND_GRADIENT }} />}
      <button onClick={onToggle} className="w-full text-left px-5 py-4 flex items-start gap-3">
        <span
          className={`text-xs font-semibold px-2.5 py-1 rounded-lg shrink-0 ${latest ? 'text-white' : 'bg-neutral-800 text-neutral-300'}`}
          style={latest ? { background: BRAND_GRADIENT } : undefined}
        >
          {entry.version}
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-2 flex-wrap">
            <span className="text-[15px] font-semibold text-neutral-50">{entry.title}</span>
            {(latest || fresh) && (
              <span
                className="text-[10px] font-bold tracking-wide text-emerald-400 bg-emerald-400/10 border border-emerald-400/25 rounded-full px-2 py-0.5"
                title={fresh ? tt('Son ziyaretinden beri geldi') : undefined}
              >
                {tt('YENİ')}
              </span>
            )}
          </span>
          {!open && <span className="block text-xs text-neutral-500 mt-1">{summary}</span>}
        </span>
        <span className="text-neutral-500 mt-1 shrink-0">
          <ChevronIcon open={open} />
        </span>
      </button>

      {open && (
        <div className="px-5 pb-5 -mt-1">
          <ul className="space-y-2">
            {entry.items
              .map((item) => itemKind(item))
              .filter((it) => (!kindFilter || it.kind === kindFilter) && (!query || titleHit || searchFold(it.text).includes(query)))
              .map((it, j) => (
                <li key={j} className="flex gap-3 text-sm text-neutral-300 leading-relaxed">
                  <span className={`shrink-0 mt-0.5 h-fit w-[82px] text-center rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${KIND_STYLE[it.kind]}`}>{KIND_LABEL[it.kind]}</span>
                  <span>{it.text}</span>
                </li>
              ))}
          </ul>
          {visuals.length > 0 && (
            <div className="grid gap-3 mt-5 sm:grid-cols-2">
              {visuals.map((v) => (
                <button
                  key={v.caption}
                  onClick={() => onZoom(v)}
                  className="group text-left rounded-xl border border-neutral-800 bg-neutral-950 p-2.5 hover:border-[#00c0fa]/40 transition"
                >
                  <v.Visual />
                  <span className="flex items-center justify-between gap-2 mt-2 px-0.5">
                    <span className="text-xs text-neutral-400">{v.caption}</span>
                    <span className="text-neutral-600 group-hover:text-[#00c0fa] transition shrink-0">
                      <ZoomIcon />
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  )
}

// "v1.26.3" > "v1.26" > "v1.25.10" gibi sürüm karşılaştırması
function versionCmp(a: string, b: string) {
  const pa = a.replace(/^v/, '').split('.').map(Number)
  const pb = b.replace(/^v/, '').split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

export default function YamaNotlari() {
  const [openSet, setOpenSet] = useState<Set<string>>(() => new Set(ENTRIES.slice(0, OPEN_BY_DEFAULT).map((e) => e.version)))
  const [zoom, setZoom] = useState<Visual | null>(null)
  const groups = useMemo(() => groupByDate(ENTRIES), [])
  const allOpen = openSet.size === ENTRIES.length
  const latest = ENTRIES[0]
  const [kindFilter, setKindFilter] = useState<ItemKind | null>(null)
  // O10 (v1.27): metin araması (başlık ve maddeler, Türkçe harf farkı önemsiz); eşleşmeyen sürümler gizlenir
  const [search, setSearch] = useState('')
  const query = searchFold(search.trim())
  const shownGroups =
    kindFilter || query
      ? groups
          .map((g) => ({
            ...g,
            entries: g.entries.filter((e) => {
              const titleHit = Boolean(query) && searchFold(e.title).includes(query)
              return e.items.some((i) => {
                const it = itemKind(i)
                return (!kindFilter || it.kind === kindFilter) && (!query || titleHit || searchFold(it.text).includes(query))
              })
            }),
          }))
          .filter((g) => g.entries.length)
      : groups
  const shownCount = shownGroups.reduce((n, g) => n + g.entries.length, 0)
  // Son ziyaretten beri gelen sürümler: Navbar sayfa açılınca "görüldü" yazmadan önce eski değeri bu oturum için
  // sessionStorage'a koyuyor (argus_yama_onceki). Hiç görülmemişse (ilk kez) işaret konmaz.
  const [prevSeen] = useState<string | null>(() => {
    try {
      const s = sessionStorage.getItem('argus_yama_onceki')
      if (s !== null) return s
      const l = localStorage.getItem(YAMA_SEEN_KEY)
      return l && l !== APP_VERSION ? l : null
    } catch {
      return null
    }
  })
  const freshSet = useMemo(() => {
    if (!prevSeen) return new Set<string>()
    const at = ENTRIES.findIndex((e) => e.version === prevSeen)
    return new Set((at >= 0 ? ENTRIES.slice(0, at) : ENTRIES.filter((e) => versionCmp(e.version, prevSeen) > 0)).map((e) => e.version))
  }, [prevSeen])
  // Yeni gelenler açık başlasın
  useEffect(() => {
    if (freshSet.size) setOpenSet((prev) => new Set([...prev, ...freshSet]))
  }, [freshSet])
  // Arama yapılınca eşleşen sürümler açılsın
  useEffect(() => {
    if (!query) return
    setOpenSet((prev) => new Set([...prev, ...shownGroups.flatMap((g) => g.entries.map((e) => e.version))]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  function toggle(version: string) {
    setOpenSet((prev) => {
      const next = new Set(prev)
      if (next.has(version)) next.delete(version)
      else next.add(version)
      return next
    })
  }

  function jumpTo(version: string) {
    setOpenSet((prev) => new Set(prev).add(version))
    requestAnimationFrame(() => document.getElementById(`surum-${version}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      {/* Üst kısım */}
      <section className="relative overflow-hidden rounded-3xl border border-neutral-800 bg-neutral-900/60 px-6 pt-10 pb-6 mb-6">
        <div
          className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 h-64 w-[40rem] max-w-[140%] rounded-full blur-3xl opacity-20"
          style={{ background: BRAND_GRADIENT }}
        />
        <div className="relative flex flex-col items-center text-center">
          <img src="/logoblue.png" alt={tt('ARGUS')} className="h-14 w-14 mb-4 drop-shadow-[0_0_24px_rgba(0,192,250,0.35)]" />
          <h1 className="text-3xl md:text-4xl font-bold text-neutral-50 tracking-tight">{tt('Yama Notları')}</h1>
          <p className="text-neutral-400 text-sm mt-2 max-w-md">{tt('ARGUS\'ta zaman içinde neler değişti, neler eklendi — hepsi burada.')}</p>
        </div>
        <div className="relative grid grid-cols-3 gap-2 sm:gap-3 mt-8">
          <StatTile label={tt('Sürüm')} value={APP_VERSION} accent />
          <StatTile label={tt('Güncelleme')} value={String(ENTRIES.length)} />
          <StatTile label={tt('En son')} value={splitDate(latest.date).day ? `${splitDate(latest.date).day} ${splitDate(latest.date).rest.split(' ')[0]}` : latest.date} />
        </div>
      </section>

      {/* Sürüme atla */}
      <div className="sticky top-16 z-10 -mx-4 px-4 py-2 mb-6 bg-neutral-950/85 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 flex gap-1.5 overflow-x-auto no-scrollbar">
            {ENTRIES.map((e, i) => (
              <button
                key={e.version}
                onClick={() => jumpTo(e.version)}
                className={`shrink-0 text-xs font-medium rounded-full px-3 py-1.5 border transition ${
                  i === 0
                    ? 'border-[#00c0fa]/40 text-[#00c0fa] bg-[#00c0fa]/10'
                    : 'border-neutral-800 text-neutral-400 hover:text-neutral-50 hover:border-neutral-600'
                }`}
              >
                {e.version}
              </button>
            ))}
          </div>
          <button
            onClick={() => setOpenSet(allOpen ? new Set([latest.version]) : new Set(ENTRIES.map((e) => e.version)))}
            className="shrink-0 text-xs text-neutral-400 hover:text-neutral-50 border border-neutral-800 hover:border-neutral-600 rounded-full px-3 py-1.5 transition"
          >
            {allOpen ? tt('Hepsini kapat') : ttc('notlar', 'Hepsini aç')}
          </button>
        </div>
        {/* Arama ve tür süzgeci (telefonda da görünür) */}
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <div className="relative flex-1 min-w-[12rem]">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setSearch('')}
              placeholder={tt('Yama notlarında ara…')}
              aria-label={tt('Yama notlarında ara')}
              className="w-full rounded-full border border-neutral-800 bg-neutral-900 px-3.5 py-1.5 text-xs text-neutral-100 outline-none focus:border-[#00c0fa]"
            />
            {search && (
              <button onClick={() => setSearch('')} aria-label={tt('Aramayı temizle')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-100">
                ×
              </button>
            )}
          </div>
          <div className="flex shrink-0 gap-1">
            {(['yeni', 'iyi', 'duz'] as ItemKind[]).map((k) => (
              <button
                key={k}
                onClick={() => {
                  setKindFilter(kindFilter === k ? null : k)
                  if (kindFilter !== k) setOpenSet(new Set(ENTRIES.map((e) => e.version)))
                }}
                className={`text-xs rounded-full px-2.5 py-1.5 border transition ${kindFilter === k ? `${KIND_STYLE[k]} border-transparent font-semibold` : 'border-neutral-800 text-neutral-400 hover:text-neutral-50 hover:border-neutral-600'}`}
              >
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {freshSet.size > 0 && !query && !kindFilter && (
        <p className="mb-6 rounded-2xl border border-[#00c0fa]/30 bg-[#00c0fa]/[0.06] px-4 py-3 text-sm text-neutral-200">
          ✨ {freshSet.size > 1 ? tt('Son ziyaretinden beri {0} güncelleme geldi; "YENİ" yazanlar onlar.', freshSet.size) : tt('Son ziyaretinden beri 1 güncelleme geldi.')}
        </p>
      )}
      {query && (
        <p className="mb-4 text-xs text-neutral-500">{shownCount ? tt('"{0}" için {1} sürüm bulundu.', search.trim(), shownCount) : ''}</p>
      )}
      {(query || kindFilter) && shownCount === 0 && (
        <div className="rounded-2xl border border-dashed border-neutral-800 px-6 py-12 text-center">
          <p className="text-neutral-200 font-semibold">{tt('Bu aramaya uyan bir not yok')}</p>
          <p className="text-sm text-neutral-500 mt-1">{tt('Başka bir kelime dene ya da süzgeci kaldır.')}</p>
        </div>
      )}

      {/* Güne göre zaman çizelgesi: günler dikey bir çizgiyle birbirine bağlı, en yenisi parlıyor */}
      <div className="relative space-y-10">
        <div
          aria-hidden
          className="hidden md:block absolute left-[123px] top-2 bottom-2 w-[2px] rounded-full"
          style={{ background: 'linear-gradient(180deg, #00c0fa, var(--color-neutral-800) 25%, var(--color-neutral-800))' }}
        />
        {shownGroups.map((g, gi) => {
          const { day, rest } = splitDate(g.date)
          return (
            <section key={g.date} className="md:grid md:grid-cols-[112px_1fr] md:gap-6">
              <div className="relative md:sticky md:top-32 self-start mb-3 md:mb-0 flex md:block items-baseline gap-2">
                <span
                  aria-hidden
                  className={`hidden md:block absolute -right-[19px] top-2 h-3.5 w-3.5 rounded-full border-2 ${gi === 0 && !kindFilter && !query ? 'border-[#00c0fa] bg-[#00c0fa]' : 'border-neutral-600 bg-neutral-950'}`}
                  style={gi === 0 && !kindFilter && !query ? { boxShadow: '0 0 0 4px rgba(0,192,250,.18), 0 0 14px rgba(0,192,250,.7)' } : undefined}
                />
                {day && <p className="text-2xl md:text-3xl font-bold text-neutral-100 leading-none">{day}</p>}
                <p className="text-xs text-neutral-500 md:mt-1">{rest}</p>
                <p className="text-[11px] text-neutral-600 md:mt-2">{g.entries.length > 1 ? tt('{0} güncelleme', g.entries.length) : ''}</p>
              </div>
              <div className="space-y-3">
                {g.entries.map((entry) => (
                  <EntryCard
                    key={entry.version}
                    entry={entry}
                    latest={entry === latest}
                    open={openSet.has(entry.version)}
                    onToggle={() => toggle(entry.version)}
                    onZoom={setZoom}
                    kindFilter={kindFilter}
                    query={query}
                    fresh={freshSet.has(entry.version)}
                  />
                ))}
              </div>
            </section>
          )
        })}
      </div>

      <div className="mt-12 text-center rounded-2xl border border-neutral-800 bg-neutral-900/40 px-6 py-8">
        <p className="text-sm text-neutral-400 max-w-md mx-auto">
          {tt('ARGUS şu an geliştirme aşamasında — değişiklikleri test edip bize geri bildirim verirseniz mutlu oluruz :)')}
        </p>
      </div>

      {zoom && <VisualZoom visual={zoom} onClose={() => setZoom(null)} />}
    </div>
  )
}
