# PostWeft

[English](README.md)

Küçük bir markanın Instagram, Threads, Facebook sayfası, YouTube Shorts, TikTok ve X hesaplarını bir yapay zekâ asistanıyla yönetmek için ücretsiz ve açık kaynak
(MIT) bir araç seti. **Claude Code, OpenAI Codex ve Google Antigravity / Gemini CLI** ile çalışır; aralarında
geçiş de yapabilirsin.

- **[Uyarlanabilir öğrenme](docs/adaptive.md).** Altı ölçümle yayın saatlerini ve açılışları karşılaştır. 48 saat ve 7 gün sonra güncel kaynaklarla sonuçları değerlendir. Manuel, onaylı veya otonom modu seçebilirsin.
- **[Sahne analizi](docs/scene-review.md).** İzleyici tutma eğrisini sahnelerle eşleştir, başlığı ve eski bölümlere yönlendirme önerilerini incele.
- **HTML'den video ve kaydırmalı gönderi.** Basit HTML şablonlarından (`starter`, `explainer`, `carousel`) dikey 1080x1920 video ve 1080x1350 kaydırmalı
  (carousel) ya da tek görselli gönderi üretilir. El çizimi SVG vurgular, kamera yakınlaştırma ve harita rotaları (`/_lib/story.js` + `/_lib/world-110m.json`),
  telifsiz müzik ve ses efekti üreticisi (`stamp`, `telex`, `marker`, `whoosh`, `pop`, `shutter`, `cut`),
  seslendirme (ElevenLabs, OpenAI, Gemini, Piper, Ahenk, Edge TTS ya da yerel program) ve kelime kelime altyazı içerir.
- **[Film stüdyosu](skill/postweft/references/promo-film.md).** Önce [anlatmaya değer bir fikir](skill/postweft/references/directing.md) arayan, storyboard'u yönetmen sorularıyla denetlenen, kare kare çizilip sahne gibi ışıklandırılan, kendi müziği olan tanıtım filmleri; birkaç farklı açılış, tarayıcıda canlı
  önizleme ve tempo, okunaklılık, ses-görüntü uyumu denetimleri. Fikir isterse 500 hazır geçiş, gerçek derinliği olan telefon, kutu ve harfler, düşen ve
  yere değdiği an sesi çıkan eşyalar, Lottie animasyonları, gerçek orkestra kayıtları ve kesme kâğıttan nakışa sekiz [hazır tarz](docs/looks.jpg).
  [Konuşan birinin kaydını](skill/postweft/references/recorded-person.md) da kurgular: sözlerine göre keser, istersen "ııı"ları atar,
  altyazı ekler, rengini ve sesini düzeltir, istersen kişiyi odasından ayırıp çizilmiş bir sahneye koyar. Kayıt bilgisayarından çıkmaz.
- **En iyi saatlerde paylaşım kuyruğu.** Her paylaşım küçük bir JSON dosyasıdır. Senin "en iyi saatler" tablondaki ilk
  boş zamana yerleşir, cron zamanı gelince yayınlar. Instagram (Deneme Reels dâhil), Threads, Facebook sayfan ve X'e doğrudan, YouTube Shorts'a YouTube'un kendi
  zamanlamasıyla gider; TikTok'ta video uygulamana taslak olarak düşer, açıklamayı yapıştırıp sen paylaşırsın (TikTok
  doğrudan paylaşıma sadece inceleme yaptığı uygulamalarda izin veriyor). Görsellere görmeyenler için açıklama metni eklenir;
  yapay ses ya da gerçek sanılabilecek yapay görsel içeren gönderiye platformların istediği "yapay zekâ bilgisi" etiketi konur.
- **Düşünerek cevap ve anahtar kelimeli özel DM.** Seçtiğin yapay zekâ (Claude, Codex, Gemini ya da herhangi bir komut) kendi gönderilerine
  gelen Instagram, Threads, Facebook sayfası ve YouTube yorumlarına ve Instagram DM'lerine cevap verir. İsteğe bağlı anahtar kelime kuralları resmî Instagram
  Özel Yanıt (Private Replies) API'siyle kişiye özel DM ve kısa yorum cevabı gönderir (kişi başı bekleme süreli). Şikâyet, iş
  teklifi ve emin olmadığı her şey telefonuna gelir; bildirimde önerilen cevap ve onu tek dokunuşla gönderen bir düğme bulunur (iOS ve
  Android, dışarıya açık bir sunucu gerekmez).
- **İstatistik ve öğrenme döngüsü.** En iyi gönderiler, türlere göre sonuçlar ve en iyi gün/saatlere ek olarak 72 saatlik
  sonuçlar ve gönderi türlerinin kıyası (soru, nasıl yapılır, fırsat...; ancak fark netse ders önerir), kullanıcı onaylı ortak öğrenme hafızası (`bin/memory.mjs`), resmî Business Discovery API ile
  niş sıra dışı Reels tarayıcı (`bin/scan-niche.mjs`), Instagram izin denetimi (`bin/refresh-tokens.mjs --permissions`) ve
  yayın öncesi iki adımlı metin doğrulama kapısı (`bin/verify-copy.mjs`) bulunur.
- **Her asistan için tek kılavuz.** `AGENTS.md` (Codex, Antigravity, Cursor...), `CLAUDE.md` ve `GEMINI.md` aynı
  çalışma düzenini yükler: planla, yaz, videoyu üret, sana göster, sadece sen "evet" deyince yayınla. Ortak
  `HANDOFF.md` devir notu sayesinde hafta ortasında asistan değiştirebilirsin (ör. birinin kotası bitince).

Paylaşım ve hesap yönetimi **resmî** sistemlerle çalışır: Instagram Graph API, Threads API, Facebook Pages API, YouTube Data API, TikTok Content Posting API ve X API v2. Tarayıcı otomasyonu, veri kazıma, otomatik takip ve
yabancıların gönderilerine yorum yoktur. Bunlar hesap kapattırır ve spam'dir.

> v0.1.0 ilk erken sürüm. Kod, gerçek bir markanın hesaplarını her gün yöneten bir düzenden çıkarıldı ve markadan bağımsız
> olacak şekilde yeniden yazıldı. Bir betiği cron'a koymadan önce ne yaptığını oku ve `--dry` (deneme) modlarıyla başla.

## PostWeft Studio

`video/templates/starter` veya `video/templates/carousel` klasörünü `work/draft` olarak kopyala.
`node bin/studio.mjs --browser work/draft` komutunu çalıştırıp özel bağlantıyı aynı bilgisayarda aç.
Metin, süre ve müziği düzenle. Son çıktıyı, açıklamayı ve saati kontrol edip her platform için ayrı onay ver.
[Codex ve diğer MCP istemcilerinde](docs/studio.md) `--auto`, gömülü paneli, yerel tarayıcıyı veya sohbet görsellerini seçer. Canlı panele telefondan SSH tüneli veya özel ağda HTTPS ile erişebilirsin. Linux, macOS ve Windows için
[Node.js video komutu](docs/build.md) kullanılabilir.

[Ücretli seslendirme](docs/paid.md) öncesinde tahmini kullanımı görüp onay vermen gerekir.
`GEMINI_API_KEY` ile [görsel, enstrümantal müzik ve kısa video](docs/media.md) üretebilirsin.
[İsteğe bağlı Gemini özellikleri](docs/gemini.md): Gemini 3.8 seslendirme ve tasarlanmış ses, marka adlarını tanıyan altyazı
zamanlaması, otomatik cevaptan önce ikinci kontrol, paylaşım öncesi video puanı ve Google'ın ajan becerileri
(Antigravity kullananlar için `gemini-frontend-design` dahil).
Yerleşik müzik ve stok medya seçenekleri de kullanılabilir.

## İlk videoyu üretip telefonda dene

Node bağımlılıkları, Playwright Chromium ve FFmpeg kuruluysa `bash video/demo.sh tr` komutu on saniyelik,
Türkçe sesli, müzikli ve altyazılı bir MP4 üretir. İngilizce için `tr` yerine `en` kullan. İlk çalıştırmada
Python 3 ve uv veya pip ile Piper ve seçilen ses indirilir. Sosyal medya hesabı gerekmez.
Telefonda onayı da denemek için `bash video/demo.sh tr --review ÖZEL_IP` çalıştır. `ÖZEL_IP` yerine
telefonun ev ağından veya VPN üzerinden erişebildiği sunucu adresini yaz. Bu örneğin ayrı bir deneme kuyruğu vardır.

Kendi gönderinde her platformun normal `queue-add` komutuna aynı `--review AD` seçeneğini ekle.
`node bin/review.mjs AD ÖZEL_IP` ile çıkan özel bağlantıyı telefonda aç. Videoyu dinle, platforma özel metni
ve saati kontrol et, istediğin platformun onay düğmesine dokun. Sunucu açıkken bağlantıyı bilen kişi onay verebilir.
Önizlemede yerel medya dosyalarını kullan. “Müziği biraz kıs” dediğinde asistan sesi değiştirip yeni sürümü
aynı adla hazırlar. Sayfayı yenileyerek dinleyebilirsin. Onaylanan medya veri dizinindeki `reviews/` altında saklanır.

`video/film/` ile yapılan filmler de aynı sayfada görünür: `node bin/review.mjs AD --film DOSYA`. İzlerken not yazarsın, not
yazmaya başladığın saniyeyle kaydedilir; **Nokta işaretle** düğmesiyle videonun üstünde tam bir yere dokunup `(x%, y%)`
koordinatını da ajana iletebilirsin. `--transcript words.json` eklediğinde sayfada kelimelere tıklayıp üstünü çizerek
kesim yapabilir, kesilmiş hâlini canlı izleyip kaydedebilir (`node bin/review.mjs AD --cuts`) ve ajana tek satırda iletebilirsin.
Asistan önce kendi bulduğu hataları yazıp düzeltmek zorundadır; her notunu cevaplamadan da yeni sürümü sayfaya koyamaz.
Bir filmin bütünü için söylediklerin kendi cümlelerinle saklanır (`node bin/taste.mjs`) ve sonraki fikirden önce okunur.

Ham kamera kayıtlarını hızlıca tek geçişte kurgulamak için (duraksama ve dolgu temizliği, numaralı cümle seçimi, `--focus auto`
otomatik yüz/konu takipli 9:16 kadraj, `--broll urun.mp4@4-8` B-roll bindirme, `--lut film.cube` sinema rengi, aktif kelime vurgulu altyazı, ses temizleme/LUFS ve
öncesi/sonrası görsel rapor) `node bin/quick-edit.mjs talk.mp4 --for reels --focus auto --no-pauses --clean -o out.mp4` kullanılır.
`node bin/pick-cover.mjs out.mp4` en net kapak karesini otomatik seçer; `node bin/interview.mjs split|switch` iki kişilik röportajları
9:16 bölünmüş ekrana veya konuşana göre otomatik kamera geçişine çevirir; `node bin/repurpose.mjs talk.words.json --lang tr --out-dir pack`
tek transkriptten Threads, Bluesky, X, LinkedIn, Instagram kaydırmalı ve YouTube bölüm paketi çıkarır. Uzun konuşma veya röportajlardan
en vurucu kısa klipleri otomatik çıkarmak için `node bin/highlights.mjs talk.mp4 --transcript words.json --lang tr --count 3 --render`
çalıştırılır. Birden çok çekim (take) varsa `node bin/takes.mjs scan KLASÖR` tekrar eden cümleleri yan yana gruplar; en iyi çekimleri
seçip (`plan --picks ...`) tek geçişte birleştirebilir (`render edl.json -o out.mp4`) ya da DaVinci Resolve / Premiere / Final Cut için
zaman çizelgesi olarak dışa aktarabilirsin (`export edl.json --format fcpxml|otio`).

Resmî API desteği artık **Bluesky** (AT Protocol, metin + en fazla 4 görsel) ve **LinkedIn** (Posts REST API, metin + görsel)
platformlarını da kapsar; `node bin/mcp.mjs` ise kuyruk, hızlı kurgu, çoklu çekim, klip bulma ve NLE dışa aktarım araçlarını MCP
üzerinden sunar (Antigravity `~/.gemini/config/mcp_config.json`, Claude Code/Desktop, Codex `~/.codex/config.toml`, Cursor ve VS Code ile uyumlu).

“Cuma ne paylaşacağız?”, “Videoyu cumartesi 11’e taşı” ve “Yalnızca X gönderisini iptal et” diyebilirsin.
Asistan hesap saat diliminde `node bin/queue.mjs list [YYYY-MM-DD]`, `move ID YYYY-MM-DDTHH:MM` ve `cancel ID`
komutlarını kullanır. Gönderi, gerçekten yayınlanana kadar taşınabilir ya da iptal edilebilir. Bağlantı kopup yanıt kaybolursa
aynı gönderi iki kez paylaşılmaz: önce platforma çıkıp çıkmadığı sorulur. Haftalık değerlendirme için `node bin/insights.mjs --weekly` aynı platform ve biçimdeki
gönderilerin ilk satırlarını karşılaştırır. Örnek sayısını verir ve yeterli veri varsa gelecek haftaya bir deneme
önerir. İsteğe bağlı haftalık telefon bildirimi `examples/crontab.txt` içinde bulunur.

## Kurulum

```bash
git clone https://github.com/mrtcdmr/postweft.git
cd postweft
npm install
npx playwright install chromium

mkdir -p ~/.config/postweft
cp config/config.example.json ~/.config/postweft/config.json
cp config/slots.example.json  ~/.config/postweft/slots.json
cp config/env.example         ~/.config/postweft/.env && chmod 600 ~/.config/postweft/.env
cp prompts/brand.example.md   ~/.config/postweft/brand.md
```

Mevcut kurulumların verileri yerinde kalabilir. PostWeft `SOCIAL_AUTOPILOT_HOME` ayarını ve mevcut
`~/.config/social-autopilot` klasörünü kullanabilir. Veri klasörünü açıkça seçmek için `POSTWEFT_HOME` ayarını kullan.

1. **config.json**: saat dilimi, marka dili (ör. `"Turkish"`), Instagram kullanıcı numarası, dosya barındırma, ntfy
   konusu ve cevap botunun yapay zekâsı `ai.provider`: `claude` (varsayılan), `codex`, `gemini` (`GEMINI_API_KEY`
   gerekir) ya da `command` (istemi alıp cevabı yazan herhangi bir program, ör. yerel bir model).
2. **.env**: uzun ömürlü anahtarların. Dosyayı kendin düzenle, anahtarları sohbete yapıştırma.
3. **brand.md**: cevap botunun kullanabileceği bilgiler. Burada olmayan soru tahmin edilmez, sana gelir.
4. **slots.json**: ne zaman paylaşılacağı. Örnek saatler sadece yer tutucudur, kendi hesap istatistiklerini kullan.
5. **Asistanın**: depo klasörünü Claude Code, Codex ya da Antigravity'de aç; `CLAUDE.md`, `AGENTS.md` ya da
   `GEMINI.md` dosyasını kendisi okur. Beceriyi (skill) her klasörden kullanılabilir yapmak için:
   ```bash
   # Claude Code
   mkdir -p ~/.claude/skills && cp -r skill/postweft ~/.claude/skills/
   # Antigravity / Gemini
   mkdir -p ~/.gemini/config/skills && cp -r skill/postweft ~/.gemini/config/skills/
   # Codex / .agents
   mkdir -p ~/.agents/skills && cp -r skill/postweft ~/.agents/skills/
   ```
   `node bin/setup-check.mjs` kopyalanan beceri depodan geride kalırsa uyarır; `node bin/setup-check.mjs --online` GitHub'daki
   yeni güncellemeleri de kontrol eder. Güncellemek için asistana *"PostWeft'i güncelle"* demen yeterli.
   Sonra *"gelecek haftayı planla"*, *"yeni ürünümüz için bir Reels yap"*, *"yarın ne paylaşılacak?"* gibi şeyler söyle.
6. **Cron**: `examples/crontab.txt` dosyasına bak.

Ya da asistana yaptır: `npm install` sonrası klasörü asistanında aç ve *"kurulumu yap"* de. Asistan dosyaları yazar
ve seçtiğin özellikler için eksik anahtarlarla ayarların tamamını tek listede ister. Anahtarları doğrudan `.env`
dosyasına gir. Asistan sonucu `node bin/setup-check.mjs` ile kontrol eder.

Gereken her şey, komutlar ve kendi şablonunu yapma: [README.md](README.md).

## Öğrenme döngüsü, anahtar kelimeli DM ve yayın öncesi kontrol

- **72 saatlik analiz ve ortak hafıza:** `node bin/analyze-posts.mjs [--dry] [--all]` 3–14 günlük gönderilerin sonucunu, hesabın aynı biçimdeki gönderilerinin ortancasıyla yan yana (fotoğraf fotoğrafla, Reels Reels'le) tek bildirimde yazar. Tek gönderiden ders çıkarmaz, çünkü izlenme şansla iki kat oynar. Yapay zekâ her gönderiye, sayıları görmeden bir tür verir (soru, çağrı, nasıl yapılır, duyuru...). En az 5 gönderisi olan bir tür, aynı biçimdeki diğer gönderilerden sıra testine göre net ayrılıyorsa `node bin/memory.mjs` üzerinden onayını bekleyen bir ders kaydeder.
- **Niş sıra dışı tarayıcı:** `$POSTWEFT_HOME/niche-accounts.json` içine eklediğin herkese açık profesyonel Instagram hesaplarını resmî Business Discovery API ile tarar (`node bin/scan-niche.mjs [--dry]`), ortancasının 3 katı üstüne çıkan Reels örneklerinden kopyalamadan özgün kanca kalıpları ve konu fikirleri çıkarır.
- **Instagram izin denetimi:** `node bin/refresh-tokens.mjs --permissions` mevcut anahtarın hangi izinlere sahip olduğunu; istatistik, niş tarama ve özel DM API'lerinin hazır olup olmadığını gösterir. DM konuşmaları için gerekirse `.env` içine ayrı `INSTAGRAM_DM_TOKEN` eklenebilir.
- **Yorumda anahtar kelimeye özel DM:** `$POSTWEFT_HOME/keyword-dm-rules.json` (örnek: `config/keyword-dm-rules.example.json`) tanımlandığında `bin/reply-comments.mjs` eşleşen yorumlara resmî Özel Yanıt API'siyle DM ve kısa yorum cevabı gönderir; aynı kişiye bekleme süresi (varsayılan 7 gün) boyunca tekrar DM atmaz.
- **Yayın öncesi metin ve reklam uygunluğu denetimi:** `node bin/verify-copy.mjs --platform instagram [--ad-safe] [--timeline klasör] [--ai] dosya.txt` platform karakter sınırlarını, `brand.allowedLinks` dışı bağlantıları ve `config.json` içindeki `brand.guardrails` kurallarını denetler. `--ad-safe` ile İngilizce/Türkçe reklama duyarlı ("sarı dolar" riskli) kelimeleri ses ve ekran önerileriyle yakalar; `--timeline` ile seslendirme metnini TTS'ten önce kontrol eder.

## X'te metin paylaşımı

Geliştirici uygulamanı kurduktan sonra `node bin/connect.mjs x` ile hesabı bağla.
`node bin/queue-add.mjs --platform x --caption-file x.txt --dry` metni, saati ve tahmini yayın ücretini gösterir.
Gönderiyi ve API ücretini açıkça onayladıktan sonra asistan, önizlemedeki saati `--at` ile verip `--dry`
seçeneğini kaldırarak gönderiyi kuyruğa alır. Yayın bağlantısı günlük özette görünür.
[Hesap bağlama adımları](skill/postweft/references/setup.md#5-accounts-and-tokens-the-user-does-this-you-guide) · [X fiyatları](https://docs.x.com/x-api/getting-started/pricing)

## Hesapsız dene

```bash
cp -r video/templates/starter work/demo
bash video/build.sh work/demo          # -> work/demo.mp4 ve kapak work/demo.jpg (sadece müzik, ~1 dakika)
```

Altyazı dili için: `CAPTION_LANG=tr bash video/build.sh work/demo`.

## Seslendirme

Asistan, ücretli bir seslendirme isteği dahil, ücret doğuran her API işleminden önce tahmini bedeli gösterir ve
açık onayını alır.

`config.json` içindeki `voice` bölümünü bir kez ayarla, her video `LINES` metinlerinden kendiliğinden seslendirilsin:

- `elevenlabs`: `voiceId` (ElevenLabs ses kütüphanendeki sesin numarası), `model`, `language`, `speed`, `stability`. Anahtar: `ELEVENLABS_API_KEY`.
- `openai`: `voice` (ör. `alloy`), `model`, `instructions` (ton, ör. "sıcak ve neşeli"), `speed`. Anahtar: `OPENAI_API_KEY`.
- `gemini`: `voice` (ör. `Kore`), `model`, `instructions`. Anahtar: `GEMINI_API_KEY`.
- `piper`: İnternetsiz ve ücretsiz seslendirme. Ayarları `model`, `speed` ve isteğe bağlı `piperBin`. API anahtarı gerekmez.
- `ahenk`: Kendi bilgisayarında konuşan ücretsiz Türkçe ses. Ayarları `style` (`neutral`, `calm`, `cheerful` ...), `speed` ve `seed`. API anahtarı gerekmez.
- `edge-tts`: İnternet üzerinden seslendirme. Ayarları `voice` ve `speed`. API anahtarı gerekmez.
- `command`: metni alıp `{out}` dosyasına ses yazan herhangi bir yerel program. Anahtar gerekmez.
- `none`: seslendirme yok (varsayılan).

Bir videoya özel ses ya da hız için o videonun `timeline.mjs` dosyasına `export const VOICE = { ... }` yaz. Metin ya da
ayar değişmedikçe aynı satır yeniden üretilmez; `voice/<i>.wav` olarak kendin koyduğun kayıtların üzerine yazılmaz.
Bir satır kendi süresine sığmazsa derleme seni uyarır. Önce sadece sesi dinlemek için: `node video/voice.mjs work/demo`.

Piper'ı Türkçe bir sesle kurmak için `bash video/install-piper.sh tr_TR-dfki-medium` çalıştır.
Kurulum için Python 3'ün `venv` ve pip desteği veya `uv` gerekir. Motor ve ses modeli `work/piper/` altında
kurulur. `config.json` içindeki `voice` bölümünü şöyle ayarla:

```json
{ "voice": { "provider": "piper", "model": "tr_TR-dfki-medium", "speed": 1.0 } }
```

Başka bir ses seçmek için kurulum komutuna o sesin adını ver. Türkçe DFKI sesinin model kartında kaynak
veri kümesi için ticari olmayan kullanım lisansı belirtiliyor. Kullanacağın modelin lisansını kontrol et.
[Türkçe DFKI model kartı](https://huggingface.co/rhasspy/piper-voices/blob/main/tr/tr_TR/dfki/medium/MODEL_CARD)

Kendi bilgisayarında konuşan ücretsiz bir Türkçe ses için `bash video/install-ahenk.sh` komutunu bir kez çalıştır.
[Ahenk Cep](https://github.com/ozguradmin/ahenk-turkish-tts) `work/ahenk/` altına kurulur (yaklaşık 150 MB, ekran kartı
gerekmez). Fiyatı, tarihi ve yüzdeyi konuşulduğu gibi okur. Her kelimenin kaçıncı saniyede duyulduğunu da bildirir,
altyazı için başka bir şey gerekmez.

```json
{ "voice": { "provider": "ahenk", "style": "neutral", "speed": 1.0 } }
```

İki dilde yayın yapan bir marka yalnızca Türkçede kullanabilir: `"voices": { "en": "en-US-AndrewNeural", "tr": { "provider": "ahenk" } }`.
Arada bir kelimeyi yuttuğu olur: her satırı dinle, başka bir okuyuş için `seed` sayısını değiştir. Bu ses gerçek bir
insana ait değildir, yapay olarak tasarlanmıştır. Lisansı (CC BY 4.0) kullandığın yerde kaynak göstermeni ister. Yazman
gereken satırı kurulum en sonda ekrana yazar. Üzerine kurulduğu modelin hangi kayıtlarla eğitildiği açıklanmamıştır.

Edge TTS için topluluk aracını `pipx install edge-tts` ile kur. Araç seslendirme metnini Microsoft Edge'in çevrimiçi
ses hizmetine gönderir. Video hazırlanırken kelime kelime altyazı üretilir. API anahtarı veya
ayrı altyazı kurulumu gerekmez. Türkçe için aşağıdaki ayarı kullan.

```json
{ "voice": { "provider": "edge-tts", "voice": "tr-TR-AhmetNeural", "speed": 1.0 } }
```

İngilizce için `en-US-AndrewNeural` seçebilirsin. [Edge TTS belgeleri](https://github.com/rany2/edge-tts)

**Seçmeden önce dinle.** `node video/compare-voices.mjs "Metnin" ahenk edge-tts:tr-TR-AhmetNeural "ElevenLabs=work/tanitim/voice/1.wav"`
kısa bir video çıkarır (`work/voices.mp4`). Bütün sesler aynı metni sırayla, aynı yükseklikte okur, ekranda sırası
gelenin adı yazar. Ücretsiz sesler o anda üretilir. Ücretli bir ses, hazır kaydıyla eklenir.

### Çok dilli üretim (`LANG` + `voice.voices`)

Birden çok dilde video üreten markalar için `config.json` içinde dil başına ses eşlemesi yapılabilir:

```json
{
  "voice": {
    "provider": "edge-tts",
    "voice": "en-US-AndrewNeural",
    "voices": { "en": "en-US-AndrewNeural", "tr": "tr-TR-AhmetNeural" },
    "speed": 1.0
  }
}
```

Videonun `timeline.mjs` dosyasına tek satır `export const LANG = "tr";` yazdığında hem `video/voice.mjs` doğru sesi/modeli seçer hem de `video/build.sh` altyazı dilini kendiliğinden ayarlar (`CAPTION_LANG` yine üzerine yazabilir).

## Şablonlar ve gerçek müzik

- **En boy oranı** için `timeline.mjs` içinde `export const ASPECT = "9:16"` (varsayılan dikey), `"16:9"` (yatay)
  veya `"1:1"` (kare) seç.
- **Stok arka plan** için `.env` dosyasına `PIXABAY_API_KEY` ekle ve
  `node bin/fetch-stock.mjs --dir work/demo --query "clouds" --type video` komutunu çalıştır. Araç resmî Pixabay
  API'sini kullanır. `timeline.mjs` içindeki `BACKGROUND_VIDEO` ayarına indirilen klibin `assets/` altındaki yolunu yaz.
- **Markaya özel şablonlar:** Açık kaynak depoyu kirletmemek için kendi şablonlarını `$POSTWEFT_HOME/templates/<ad>/` altında tutabilirsin. `video/capture.mjs` güvenlik gereği video klasörü dışına (`../`) erişmediğinden görselleri ve yerel `.woff2` yazı tiplerini şablonun kendi `assets/` klasöründe taşı.
- **Gerçek müzik dosyası:** Yerleşik müzik üretici yerine `$POSTWEFT_HOME/music/` klasörüne `.mp3`/`.wav` koyup `timeline.mjs` içinde `export const MUSIC_TRACK = "sakin.mp3"` (veya tam dosya yolu, ya da `config.json` → `video.musicTrack`) ile `MUSIC_OFFSET` (başlangıç saniyesi) belirtebilirsin. FFmpeg parçayı `DURATION` süresine göre döngüleyip keser, yumuşak giriş/çıkış ve ses seviyesi dengelemesi uygular; konuşma altındaki varsayılan müzik düzeyi `MUSIC_LEVEL = 0.26`'dır.
- **Görsel anlatım ve harita (`/_lib/story.js`, `video/templates/explainer`):** Belgesel tarzı yakınlaştırma (`cameraAt`), el çizimi daire/alt çizgi (`sketchEllipse`, `sketchUnderline`), CC0 Natural Earth harita ve rota çizimi (`renderMap`, `routeArc`) için `/_lib/story.js` kullanılabilir.
- **Ayrı SFX kanalı ve hızlı kısmi render:** `LINES` içine `{ at: 3.85, sfx: "stamp", volume: 0.5 }` eklendiğinde efekt WAV'ı kendiliğinden üretilir ve konuşma yükselticisinden ayrı dengelenir. Yalnızca müzik/mikste değişiklik yaptığında `bash video/build.sh <klasör> --skip-frames`, yalnızca geç sahneyi değiştirdiğinde ise `bash video/build.sh <klasör> --from <saniye>` ile tek parçayı hızla yeniden alabilirsin.

## Lisans

MIT. Katkılar memnuniyetle karşılanır. Markadan bağımsız ve resmî API'lerde kalsın.
