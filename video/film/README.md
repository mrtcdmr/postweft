# Film

Her karesi ve her sesi kodla üretilen bir film. Gerekenler: Node 20+, Python 3.11+, ffmpeg.

```
python3 make.py setup                     # bir kez: paketler ve yazı tipleri
python3 make.py still 1 2.5 4             # birkaç kare yan yana (4..8: yarım saniyede bir)
python3 make.py draft                     # bütün film küçük ve seyrek: tempo, yazılar, kesmeler; tam üretimden önce
python3 make.py build                     # ses, görüntü, birleştirme, denetim, kapak
python3 make.py build --lang all --shape all
python3 make.py music                     # müzik tek başına (sound'dan sonra), out/music/ içine
```

Bitenler `out/` içine, ara dosyalar `build/` içine yazılır. `…-sheet.png` filmi saniye saniye, `…-cuts.png` her kesmenin iki yanını gösterir. Baştaki deneme karesi tempo ölçümünde `<<` alır; o bir film değil, yerine kendi sahnelerin gelecek.

| Dosya | İçinde ne var |
|---|---|
| `film.json` | Ad, süre, diller, boyutlar, renkler, yazı tipleri, sesler, önemli anlar |
| `script/<dil>.json` | Ekrandaki ve sesteki sözler, zamanlarıyla |
| `picture/film.js`, `picture/scenes/` | Sahneler ve sıraları |
| `picture/cover.js` | Kapak |
| `sound/music.py`, `sound/sfx.py` | Müzik ve efektler |
| `sound/instruments.py`, `sound/players.py` | Hazır çalgılar ve sesler: ilki temel takım, ikincisi sahne, sokak ve mutfak (klarnet, darbuka, alkış, perde, kırılan vazo…) |
| `sound/brand.py` | Film dışında kullanılacak müzik: parça, döngü, imza |
| `narration/<dil>/`, `assets/` | Ses kayıtları; logo, ekran görüntüleri ve gerçek videolar (konuşan bir kişi de olabilir) |
| `notlar.md` | Fikir, kararlar, iddiaların kaynakları |

Gerisi ortak altyapıdır; çoğu filmde dokunmak gerekmez.

## `film.json`

| Alan | Anlamı |
|---|---|
| `name`, `title` | Dosya adı; dile göre videonun başlığı |
| `seconds`, `fps` | Süre ve saniyedeki kare |
| `languages`, `shapes` | Sürümler; `tx()` ve `pick()` değerleri bu sırayla alır |
| `colors` | `F.C.<ad>`; `paper` zemin, `ink` yazı, `accent` vurgu |
| `fonts` | Rol → Google Fonts adı (küçük harf, tireli). Değişince `make.py setup` |
| `marks` | Önemli anlar: saniye ya da başka bir işarete göre (`"turn+2"`) |
| `sync` | Ses ile görüntünün aynı anda vurması gereken işaretler: basılan, kesilen, çarpan her şey |
| `tunes` | Bitmiş filmde duyulması gereken ezgiler: `[["tink", "F5 A5 - C6", 0.25]]` (işaret, notalar, aralık) |
| `silences` | Tam sessizlik aralıkları: `[["dur", "devam"]]` |
| `voices` | Sesin rengi: `{ "1": { "tone": "warm", "room": "hall", "level": -17 } }`. Kayıtta konuşan kişi için anahtar klibin adıdır; `"hiss": 12` hışırtının en çok kaç dB kısılacağı (0: dokunma) |
| `mix`, `air` | İsteğe bağlı: düzey eğrileri ve hafif oda sesi (dB) |
| `loudness`, `max_mb` | Hedef ses düzeyi (LUFS) ve bir videonun en büyük boyutu |
| `openings` | Aynı filmin farklı açılışları, aşağıda |
| `clips` | Film içinde gösterilen gerçek videolar, aşağıda |
| `ad` | `true`: yazılar ücretli reklamın daha dar güvenli alanına göre denetlenir |

## Gerçek video

Ekran kaydını ya da telefon çekimini `assets/` içine koy ve gösterilecek bölümünü yaz:

```json
"clips": { "demo": { "file": "demo.mp4", "from": 3.2, "to": 8, "width": 900 } }
```

- Görüntü: `F.clip(x, "demo", t - F.at("proof"), 90, 300, 900, 1200, { r: 40 })`. Üçüncü değer videonun başından beri geçen saniyedir; `fit: "contain"` hepsini gösterir, `speed` ve `loop` da var. Çizilmiş bir telefonun içine, elin altına ya da bütün resme konabilir.
- Ses: `S.add(clip("demo"), at("proof"), -14)` (`sfx.py`).
- `width` filmde en büyük göründüğü genişlik (piksel). Bölüm bir kez karelere ayrılır (`build/clips/`), dosya ya da bölüm değişince yenilenir. Telefonların HDR çekimi filmin renklerine indirilir.
- Kayıtta gerçek kişilerin adı, mesajı, numarası görünmesin: örnek hesapla çek.

## Kayıtta konuşan kişi

Kaydı `assets/` içine koy, klip olarak yaz; sözlerin zamanlarını çıkar. Senaryodaki her satır, kaydın hangi sözünün filmde ne zaman duyulacağını söyler. Görüntüyü kurgu planı (`speech.py`) seçer.

```
python3 make.py recording konusma.mov     # ilk bakış: eski kesmeler, sessiz yerler, gürültü, saniye saniye özet
python3 make.py words talk metin.txt      # kelime zamanları; dosya bir yazıya dökme çıktısı (JSON) ya da düz metin
python3 make.py strip 35.2 36.1           # bitmiş filmin iki saniye arasındaki her karesi
```

`film.json`:

```json
"clips": { "talk": { "file": "konusma.mov", "cutout": true, "skip": [[7.1, 8.5]], "room": "oda.jpg" } }
```

| Alan | Anlamı |
|---|---|
| `skip` | Görünmemesi gereken aralıklar: eski geçişler, yanmış yazılar, kameraya uzanan el |
| `cutout` | `true`: kişi arka plandan ayrılsın. Kare başına yaklaşık çeyrek saniye sürer, bir kez yapılır. `"face"`: yalnızca yüzün yeri bulunsun (birkaç saniye). İkisi de bu bilgisayarda çalışır, dışarı bir şey gitmez; ilk seferde iki paket ve 16 MB'lık bir model iner |
| `room` | İsteğe bağlı: aynı kameradan, kişi yokken aynı yerin resmi (`assets/`). Saç uçlarını biraz inceltir; tam oturmazsa leke bırakır |

`script/<dil>.json`, zamanlar **kaydın** saniyesidir:

```json
{ "id": "selam", "clip": "talk", "at": "open+0.3", "words": "Merhaba 1.02 1.40|arkadaşlar. 1.40 2.05" },
{ "id": "bakis", "clip": "talk", "at": 6, "from": 14.2, "to": 15.6 }
```

İkinci satır sessiz bir çekimdir. İsteğe bağlı: `head`, `tail` (sözden önce ve sonra alınan ses, saniye), `enter` (görüntünün yeni çekime geçtiği an; kesme sözden önceyse), `lift` (dB), `until`.

Sözler kendi hızında akar. Aradaki duraklama kısalır ya da uzar; bu göze batacaksa ya da arada söz atlandıysa görüntü sıçrar. `make.py sound` sıçramaların saniyelerini yazar: `F.jumps`. Orada kes, yaklaş, perde kapat ya da başka bir şey göster.

- `F.talk(x, t, { x: 90, y: 300, w: 900, h: 1100, r: 40 })`: kayıt, olduğu gibi bir çerçevede. Kayıt çerçeveyi her zaman doldurur; `zoom: 1.3` yüze o kadar yaklaşır. `size: 560` yüzü her çekimde aynı boyda tutar, ama kaydın çerçeveyi doldurduğu andaki boyundan küçültemez. `up` yüzün çerçevedeki yüksekliği (0 üst, 1 alt). Yüzün yerini `cutout` bulur.
- `F.person(x, t, { x: 540, y: 760, size: 330 })`: arka planı olmayan kişi (`"cutout": true`). `x, y` yüzün ortası, `size` yüzün boyu. Sahnenin ışığı için `tint: "#fff1d8"`, `light: 0.3`, arkadan gelen ışık için `rim: "#ffd9a0"` ve `from: [x, y]`, gölge için `shadow`, eğim için `turn`. Kaydın alt kenarını örten bir şey varsa `covered: true`.
- `F.K.captions(x, t, F.L, { y, size: 84, col, hl, box })`: konuşulanın altyazısı. O an söylenen birkaç kelime durur, söylenen kelime `hl` renginde; `box` arkasındaki levha.
- Film hızı (`fps`) kaydın hızı ya da iki katı olsun; `recording` hangisinin uyduğunu söyler.
- `check`: `jumps` açıkta kalan sıçramayı, `lips` dudakla ses arasındaki farkı, `parts` kaydın görünen kenarını söyler.

## Farklı açılışlar

```json
"openings": { "until": "turn", "names": ["question", "object"] }
```

İlk ad filmin kendisidir. `until` anından sonra bütün açılışlar aynı filmdir, bu yüzden yalnız baştaki parçalar yeniden üretilir.

- Görüntü: `F.opening({ question: ask, object: thing })` o açılışın sahnesini ya da değerini verir.
- Söz: `script/<dil>.json` satırına `"opening": "object"` yaz; satır yalnız o açılışta vardır.
- Ses: `music.py` ve `sfx.py` içinde `OPENING` açılışın adıdır.
- Üretim: `python3 make.py build --opening all`. Dosyaların sonuna açılışın adı gelir (`…-tall-object.mp4`). `check`, `until`dan sonra gerçekten aynı film olup olmadığına da bakar.

## Karakter

Kolu, bacağı ya da kuyruğu olan her şeye bir iskelet ver (`picture/lib/rig.js`). Nasıl göründüğünü film çizer; iskelet yalnız eklemleri, hiç değişmeyen uzunlukları ve parça listesini tutar.

```js
const hero = F.skeleton("hero", {
  bones: { back: { len: 90, r: -1.57 }, arm: { on: "back", at: 0.9, len: 52, r: 2.2 }, hand: { on: "arm", len: 46, r: -0.4 } },
  parts: { body: 0, mouth: 0, hand: 0, stamp: "turn" }, // ne zamandan beri var: saniye ya da işaret
});
const at = { x: 540, y: 1300, k: 2.4 };
const J = (at.pose = hero.pose({ back: 0.1 }, { hand: hero.local(at, [700, 900]) })); // el resimdeki bu noktaya gider
hero.draw(x, t, at, (part) => {
  part("body", () => { /* J.back.x0 … J.back.x */ });
  part("hand", () => { /* J.hand.x, J.hand.y */ });
});
```

- El yetişemediği yere uzamaz; `J.hand.miss` ne kadar eksik kaldığını söyler. O zaman karakter yaklaşsın ya da eşya ona gelsin.
- Kuyruk ve ip için `F.chain(x, y, boy, (s) => açı)`: toplam boyu hep aynı.
- Bir parça ancak zamanı gelince çizilir ve sonra her çekimde kalır. Eşya kolların arasındaysa karakteri aynı karede iki kez çiz (önce gövde, sonra ön kol).
- `check` ve `draft`, karakter ekrandayken çizilmemiş parçayı saniyesiyle yazar: `parts 4.00–5.10 s hero has no "mouth"`. Bilerek görünmeyen parçayı `hide: ["mouth"]` ile söyle (karakter arkasını dönmüşse).

Bilgisayar yavaşsa aynı anda üretilen parça sayısı: `FILM_JOBS=2 python3 make.py picture`.
