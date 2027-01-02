# Film

Her karesi ve her sesi kodla üretilen bir film. Gerekenler: Node 20+, Python 3.11+, ffmpeg.

```
python3 make.py setup                     # bir kez: paketler ve yazı tipleri
python3 make.py brief                     # fikir seçilince: yönetmen tarifi, dokuz kısa soru. Doldurulunca eksik ve muğlak yerlerini söyler; kullanıcı onaylayınca plana geçilir
python3 make.py plan                      # film kâğıt üzerinde: plan.json'a yönetmen gözüyle itirazlar ve storyboard
python3 make.py still 1 2.5 4             # birkaç kare yan yana (4..8: yarım saniyede bir)
python3 make.py looks [paper chalk …]     # aynı küçük sahne sekiz hazır tarzda: film hangi dünyada geçsin?
python3 make.py deal                      # fikirden önce: üç kart, her biri başka bir anlatış, başka bir kapı, markada başka bir başlangıç yeri
python3 make.py preview                   # film tarayıcıda, sesiyle; kaydettiğin her değişiklik hemen görünür
python3 make.py blows                     # yalnızca `sync` anları, çok yakından: parmak değiyor mu? Filmi üretmeden, birkaç saniyede
python3 make.py draft                     # bütün film küçük ve seyrek: tempo, yazılar, kesmeler; tam üretimden önce
python3 make.py build                     # ses, görüntü, birleştirme, denetim, kapak
python3 make.py viewers                   # filmi hiç bilmeyen birine verilecek klasör: kareler ve yedi soru
python3 make.py build --lang all --shape all
python3 make.py music                     # müzik tek başına (sound'dan sonra), out/music/ içine
```

Bitenler `out/` içine, ara dosyalar `build/` içine yazılır. `…-sheet.png` filmi saniye saniye, `…-cuts.png` her kesmenin iki yanını, `…-blows.png` her `sync` anını yakından gösterir (parmak düğmeye gerçekten değiyor mu?). `reading` satırı, okunmaya vakit bırakmadan giden yazıyı söyler. Baştaki deneme karesi tempo ölçümünde `<<` alır; o bir film değil, yerine kendi sahnelerin gelecek.

| Dosya | İçinde ne var |
|---|---|
| `film.json` | Ad, süre, diller, boyutlar, renkler, yazı tipleri, sesler, önemli anlar |
| `script/<dil>.json` | Ekrandaki ve sesteki sözler, zamanlarıyla |
| `picture/film.js`, `picture/scenes/` | Sahneler ve sıraları |
| `picture/cover.js` | Kapak |
| `picture/looks/` | Hazır tarzlar: kâğıt, afiş, siyah, çıkartma, tebeşir, teknik çizim, baskı, nakış, aşağıda |
| `picture/models/`, `picture/transitions/` | İsteğe bağlı: filmin kendi üç boyutlu modelleri ve geçişleri, aşağıda |
| `sound/music.py`, `sound/sfx.py` | Müzik ve efektler |
| `sound/instruments.py`, `sound/players.py` | Hazır çalgılar ve sesler: ilki temel takım, ikincisi sahne, sokak ve mutfak (klarnet, darbuka, alkış, perde, kırılan vazo…) |
| `sound/orchestra.py` | Gerçek orkestra çalgılarının kayıtları, aşağıda |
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
| `places` | İsteğe bağlı: `sync` anında temasın olduğu yer, filmin piksel ölçüsüyle: `{ "tap": [837, 1180] }`. İki nokta: `[[x, y], [x, y]]`; boyuta göre: `{ "tall": […], "wide": […] }`. Yazılmazsa en çok değişen yer büyütülür |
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
python3 make.py words talk metin.json --tight   # "ııı" ve boşluklar atılmış olarak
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
| `color` | `true`: soluk, karanlık ya da renk vermiş bir kaydın ışığını ve rengini düzeltir; iyi bir kayda neredeyse dokunmaz. `{ "like": "obur" }` başka bir klibe benzetir. `recording`, önce ve sonra görüntüsünü `…-color.png` olarak yazar |
| `room` | İsteğe bağlı: aynı kameradan, kişi yokken aynı yerin resmi (`assets/`). Saç uçlarını biraz inceltir; tam oturmazsa leke bırakır |

`script/<dil>.json`, zamanlar **kaydın** saniyesidir:

```json
{ "id": "selam", "clip": "talk", "at": "open+0.3", "words": "Merhaba 1.02 1.40|arkadaşlar. 1.40 2.05" },
{ "id": "bakis", "clip": "talk", "at": 6, "from": 14.2, "to": 15.6 }
```

İkinci satır sessiz bir çekimdir. İsteğe bağlı: `head`, `tail` (sözden önce ve sonra alınan ses, saniye), `enter` (görüntünün yeni çekime geçtiği an; kesme sözden önceyse), `lift` (dB), `until`.

Sözler kendi hızında akar. Aradaki duraklama kısalır ya da uzar; bu göze batacaksa ya da arada söz atlandıysa görüntü sıçrar. `make.py sound` sıçramaların saniyelerini yazar: `F.jumps`. Orada kes, yaklaş, perde kapat ya da başka bir şey göster.

- `F.talk(x, t, { x: 90, y: 300, w: 900, h: 1100, r: 40 })`: kayıt, olduğu gibi bir çerçevede. Kayıt çerçeveyi her zaman doldurur; `zoom: 1.3` yüze o kadar yaklaşır. `size: 560` yüzü her çekimde aynı boyda tutar, ama kaydın çerçeveyi doldurduğu andaki boyundan küçültemez. `punch: 1.3` her ikinci sıçramada o kadar yaklaşır, böylece kesme gibi görünür. `up` yüzün çerçevedeki yüksekliği (0 üst, 1 alt). Yüzün yerini `cutout` bulur.
- `F.person(x, t, { x: 540, y: 760, size: 330 })`: arka planı olmayan kişi (`"cutout": true`). `x, y` yüzün ortası, `size` yüzün boyu. Sahnenin ışığı için `tint: "#fff1d8"`, `light: 0.3`, arkadan gelen ışık için `rim: "#ffd9a0"` ve `from: [x, y]`, gölge için `shadow`, eğim için `turn`. Kaydın alt kenarını örten bir şey varsa `covered: true`.
- `F.K.captions(x, t, F.L, { y, size: 84, col, hl, box })`: konuşulanın altyazısı. O an söylenen birkaç kelime durur, söylenen kelime `hl` renginde; `box` arkasındaki levha.
- Film hızı (`fps`) kaydın hızı ya da iki katı olsun; `recording` hangisinin uyduğunu söyler.
- `check`: `jumps` açıkta kalan sıçramayı, `lips` dudakla ses arasındaki farkı, `parts` kaydın görünen kenarını söyler.

## Hazır tarzlar

Ürünün kendi dünyası yoksa `python3 make.py looks` aynı küçük sahneyi sekiz malzemede çizer; biri seçilir, bütün film onunla yapılır. Tarz fikir değildir, yalnız malzemedir.

| Ad | Ne | Neye yakışır | Yazı tipi |
|---|---|---|---|
| `paper` | Makasla kesilmiş kâğıt; parça masaya düşer | sıcak, insanlı hikâyeler | `young-serif` |
| `poster` | Üç renk, büyük saf biçimler; parça ayağının üstünde devrilip dikilir | düzen, tasarım, belirgin ritim | `archivo-black` |
| `black` | Siyah, beyaz ve tek renk; söz resmin kendisidir | tek keskin iddia | `anton` |
| `sticker` | Kalın beyaz kenarlı çıkartma; bastırılınca yapışır | neşeli, hızlı anlatım | `baloo-2` |
| `chalk` | Silinmiş kara tahta; tebeşir çizmeden hiçbir şey yoktur | adım adım düşünce, hesap | `patrick-hand` |
| `blueprint` | Mavi üstüne teknik çizim; ölçü oku `P.measure` | bir şey nasıl yapılır, doğru sayılar | `ibm-plex-mono` |
| `print` | Üst üste iki mürekkep, biraz kaymış, noktalı gölge | kültür, müzik, küçük dükkân | `bricolage-grotesque` |
| `thread` | Nakış; iğne ilmek ilmek işler | el emeği, sabır, aile | `fraunces` |

Yazı tiplerinin hepsinde ş, ğ, ı, İ var. Seçtiğini `film.json` → `fonts.head` alanına yaz, `make.py setup` çalıştır.

```js
const P = F.look("paper", { main: "#2457C5" });            // renkler değişebilir: ground, ink, main, second, third, pale
module.exports = (x, t) => {
  P.ground(x, t);
  const u = F.M.inv(0.4, 1, P.beat(t));                    // 0…1: ne kadar yerine geldi
  P.put(x, u, 540, 900, (o) => P.piece(x, P.disc(0, 0, 160), P.C.main, o));   // P.box(x, y, en, boy, köşe) ya da kendi noktaların
  P.line(x, [[100, 1200], [980, 1180]], P.C.ink, 10, u);
  P.words(x, "Tek iplik", 540, 400, 170, { al: "center", maxW: 900, u });
  P.finish(x, t);
};
```

`P.put` şeyi bu malzemede nasıl gelirse öyle getirir: kâğıt düşer, afiş devrilir, tebeşir çizer, iğne işler. `foot: [x, y]` (ortadan ayağa) bastığı yer, `i` kaçıncı parça olduğu. Filmin kendi tarzı için `picture/looks/` içindeki bir dosyayı kopyalayıp değiştir; adı dosyanın adıdır. Hangi malzemelerin işe yaradığı fikri [reel-skills](https://github.com/satyaxbt/reel-skills) (MIT) derlemesinden; çizimler bu kit için yeniden yazıldı.

## Farklı açılışlar

```json
"openings": { "until": "turn", "names": ["question", "object"] }
```

İlk ad filmin kendisidir. `until` anından sonra bütün açılışlar aynı filmdir, bu yüzden yalnız baştaki parçalar yeniden üretilir.

- Görüntü: `F.opening({ question: ask, object: thing })` o açılışın sahnesini ya da değerini verir.
- Söz: `script/<dil>.json` satırına `"opening": "object"` yaz; satır yalnız o açılışta vardır.
- Ses: `music.py` ve `sfx.py` içinde `OPENING` açılışın adıdır.
- Üretim: `python3 make.py build --opening all`. Dosyaların sonuna açılışın adı gelir (`…-tall-object.mp4`). `check`, `until`dan sonra gerçekten aynı film olup olmadığına da bakar.

## Canlı önizleme

`python3 make.py preview` filmi tarayıcıda açar; bir dosyayı kaydedince resim kendiliğinden yenilenir. `make.py sound`dan sonra sesiyle oynar. Zaman çizgisinde işaretler ve satırlar durur, uygulamaların düğmelerinin örttüğü yerler gösterilebilir. Resme dokununca o noktanın yeri yazar (`2.60 s, x 545, y 818`); değişiklik isterken bunu söylemek yeter. Hata varsa resmin üstünde okunur. Sayfa yalnız bu bilgisayarda açılır; aynı ağdaki bir telefon için `--host` ile bilgisayarın ağdaki adresini ver.

## Ek araçlar

Hepsi isteğe bağlıdır ve yalnız gereken filme eklenir:

```
python3 make.py add transitions three physics
```

Geçişler ve derinlik bir tarayıcıda çizilir; `add` onu da kurar. Kurulu bir tarayıcı için `FILM_BROWSER=/usr/bin/chromium`, ekran kartı için `FILM_GPU=1`. Ekran kartı olmadan böyle bir kare 0,2–0,9 saniye sürer. Bu yüzden önce `still`, `preview` ve `draft` ile çalış.

### Işık, el, kâğıt, derinlik

Bunlar için kurulum gerekmez. Dördünü birlikte kullanan küçük bir sahne `example/` içindedir: yeni bir film klasöründe `cp -r example/. .`, sonra `setup` ve `draft`.

```js
// en son çağrılır; altındaki çizim düz gündüz renkleriyle durur. Okunacak yazı ışıktan sonra çizilir
F.light(x, {
  ...F.mood(t, [[0, "night"], ["turn", "night"], ["turn+1.2", "morning"]]),
  lights: [{ kind: "window", x: 540, y: 900, w: 620, h: 900 }, { kind: "lamp", x: 800, y: 400, r: 900, color: "#FFC98A" }],
  shade: [{ up: 110, draw: (y) => hand(y) }], // yerden ne kadar yüksekse gölgesi o kadar uzak ve yumuşak
});
F.hand(x, { x: 540, y: 900, k: 1.3, r: -0.3, pose: ["push", "open", u], color: "#A9714E", sleeve: "#26364F" });
F.fold(x, front, { x: 290, y: 760, w: 520, h: 700, hinge: "left", a: 180 * u, curl: -46 * Math.sin(u * Math.PI), back });
F.depth(x, F.fly(t, [{ at: "turn", z: -1600 }, { at: "close", z: 2400 }]), [{ z: Infinity, draw: sky }, { z: 2200, draw: town }, { z: -250, draw: tree }], { haze: "#F6CFA0" });
```

| Ne | Seçenekler |
|---|---|
| Saatler | `night`, `blue hour`, `dawn`, `morning`, `noon`, `afternoon`, `dusk`, `lamp`, `storm`, `stage` ya da kendi `{ ambient, sun, power, air }` ayarın |
| Işıklar | `lamp`, `window`, `beam`, `sun`; hepsinde `color`, `power`, `soft`, `air` |
| El | `open`, `flat`, `push`, `pinch`, `hold`, `point`, `fist`; `color` verilmezse tek renk gölge |
| Kâğıt | `hinge` duran kenar, `a` açı (artı: bize doğru), `curl` kıvrılma, `folds` kat yerleri, `back` arka yüz |
| Derinlik | `z: 0` kendi boyunda görünür, büyük `z` uzaktır, `Infinity` gökyüzüdür; kameranın geçtiği düzlem kaybolur |

### Hazır geçişler

`python3 make.py transitions 8.7 paper ink` o saniyedeki kesmeyi, adında ya da konusunda bu kelimeler geçen geçişlerle kendi karelerin üzerinde gösterir ve adlarını, ayarlarını yazar. Seçileni `film.js` içinde gelen sahneye yaz:

```js
{ from: "turn", to: "close", draw: require("./scenes/proof"), through: "PaperTear", over: 0.7 }
```

Önceki sahne `turn+0.7`ye kadar sürmeli. `with: { … }` geçişin ayarları, `ease` akışı. Geçişler yumuşak başlar; bir vuruşla birlikte patlaması gerekiyorsa `ease: F.E.outQ` yaz, yoksa resim sesin arkasında kalır. Bir sahnenin içinde: `F.transition(x, "InkBleed", önceki, sonraki, u, { … })`, iki resim de `F.layer` ile çizilir. Kendi geçişin `picture/transitions/<Ad>.glsl` dosyasıdır.

Geçişi filmin malzemesi seçsin. Bir filmde en çok bir ya da iki tane kullan; dönüm noktasına sakla, kalanlar düz kesme olsun.

| Filmin malzemesi | Bakılacak geçişler |
|---|---|
| Kâğıt, defter, kitap | `PaperTear`, `PaperFold`, `Crumple`, `BookFlip`, `Shred` |
| Mürekkep, boya, baskı | `InkBleed`, `BrushWipe`, `WatercolorDissolve`, `OffsetPrint`, `Woodcut`, `Halftone` |
| Kumaş, ip, dokuma | `JacquardWeave`, `Braid`, `Drape`, `RibbonTwist` |
| Sahne, sinema | `CurtainRise`, `SpotlightWipe`, `Clapperboard`, `FilmBurn` |
| Cam, buz, su | `Shatter`, `FrostWipe`, `ReededGlass`, `WaterDrop` |
| Yiyecek, içecek | `HoneyDrip`, `LiquidFill`, `Champagne` |
| Ekran, pano | `SplitFlap`, `Pixelize`, `TvTurnOff`, `VhsTracking` |

### Derinlik (3B)

```js
F.three(x, { model: "phone", x: 540, y: 1100, h: 1250, turn: -0.5, tilt: 0.1, screen: ekran });
```

`x, y` ortası, `z` öne doğru, hepsi filmin pikseliyle. `turn` artı ise sağa, `tilt` artı ise yukarı bakar; `roll` döndürür, `k` büyütür. Liste verilirse aynı ışığı ve gölgeyi paylaşırlar; ayrı ayrı çağırmaktan hızlıdır.

| `model` | Ayarları |
|---|---|
| `phone` | `h`, `screen` (0,47:1 bir tuval; ekranı her karede yeniden çizilebilir), `col` |
| `box` | `w, h, d`, `col`, yüzler `front, back, left, right, top, bottom`, `open` 0…1 |
| `card` | `w, h, r, thick`, `front`, `back`, `side`, `bend`, `curl`, `rough`, `metal`, `coat` |
| `letters` | `text`, `role`, `size`, `weight`, `depth`, `bevel`, `col`, `side`, `metal`; `each: [{ y, roll, … }]` her harfi ayrı oynatır |
| `logo` | `file: "logo.svg"`, `h`, `depth`, `bevel`, `each` |
| `ball`, `bar` | pirinç bilye: `r`, `col`, `metal`, `rough`; metalofon çubuğu: `w, h, d`, `col` |
| `finger` | basan bir işaret parmağı: `x, y` ucunun yeridir, `press` 0…1 basınca uç yassılır, `len`, `wide`, `col`, `nail`; `roll` ile eğilir |
| `string` | iki çivi arasında burgulu ip: `len`, `thick`, `col`, `at` (vurulduğu yer, −0,5…0,5), `bend` (orada kaç piksel esner), `ring` |
| `file` | `file: "urun.glb"`, `h`: ürünün gerçek modeli (`assets/`) |

Üçüncü değer: `look: "flat"` (çizilmiş bir dünya için düz tonlar), `light: [x, y, z]`, `sun`, `fov`, `shadow: { a, col, soft, gap }` (arkadaki duvar), `{ floor: y }` (zemin) ya da `null`. Dönen, gelen ve giden eşyalarda duvara sabit yer ver (`shadow: { wall: -60 }`), yoksa gölgeler zıplar. Filmin kendi modeli `picture/models/<ad>.js` dosyasıdır: `export default ({ T, paint, mesh, block }, s) => ({ object, move(s) {} })`; ölçüsü pikseldir.

### Düşen, çarpan, seken şeyler

Düşen, yığılan ve çarpışan hiçbir şeyi elle oynatma. Sahne dosyasının başında bir kez hesaplanır, çizerken yalnız yerine bakılır:

```js
const coins = F.physics("coins", { from: "drop", seconds: 5, still: [{ x: 540, y: 1560, w: 1400, h: 80 }],
  move: [{ x: 300, y: -80, r: 46, vx: 200 }, { x: 700, y: -90, w: 120, h: 80, turn: 0.4, after: 0.2 }] });
// çizerken: for (const b of coins(t)) { b.x, b.y, b.turn, b.i }
```

`still` duran, `move` hareket eden şeyler: `r`, `w, h, corner` ya da `points`; `bounce`, `grip`, `heavy`. `push` bir noktadan iter, `back: true` geriye oynatır: dağılan şey sonunda tamamlanır.

Bir şey vuruşta ya da kelimede yere değmeliyse saniyeyi sen söyle, yolu film bulsun (`add` gerekmez):

```js
const ball = F.bounce("ball", [[0, 250, 130], [0.5, 300, 640, "string"], [1, 760, 880, "bar"], ["turn", 330, 1130]], { r: 34, gravity: 3000 });
// ball(t) topun yeri; ball.stands her vuruşta orada durması gereken şeyin yeri ve eğimi (turn)
```

Bunları bir arada kullanan 20 saniyelik bütün bir film `example-orchestra/` içindedir; nereye bakılacağı oradaki `notes.md` dosyasında yazar.

Ses aynı anları kullanır: `for h in hits("coins"): S.add(drum(700, 0.12, 40), h.t, -20 + h.db, h.pan)`. Bir vuruşta `t`, `db`, `force`, `pan`, `x`, `y`, `i`, `id` vardır. Bütün boyutlarda aynı sayıları kullan; ses tektir.

### Lottie

`F.lottie(x, "kalp.json", t - F.at("begen"), cx, cy, h, { colors: { "#FF5A5F": F.C.accent } })`. Dosya `assets/` içindedir. `colors` dosyadaki bir rengi filmin rengiyle değiştirir; olmayan bir renk yazarsan dosyada hangilerinin olduğunu söyler. Öbür ayarlar: `speed`, `over` (şu kadar saniyede oynat), `loop`, `gone` (bitince kaybolsun). Bir telefonun ekranına çizilirse onunla birlikte döner.

### Gerçek çalgılar

`from orchestra import *`, gerçek bir orkestranın kayıtlarını getirir; `instruments.py` de yanında durur.

```python
S.add(play("violins", ["D4", "F#4"], 2.4), at("turn"), -20, -0.3, h=0.4)   # uzun nota ya da akor
S.add(play("cellos short", "D2", force=0.8, seed=k), t, -22, h=0.3)          # kısa yay; pluck: parmakla
S.add(hit("cymbal swell", 1.5), at("turn") - 1.5, -22)                       # en gür anı 1,5 saniye sonra
```

`python3 sound/orchestra.py` bütün çalgıları ve ses aralıklarını yazar. `force` ne kadar kuvvetli çalındığı, `seed` tekrar eden notaların birbirinin aynısı olmaması içindir. Kayıtlar ilk kullanışta tek tek iner ve `~/.cache/film-orchestra` içinde kalır (yeri: `FILM_ORCHESTRA`).

### Lisanslar

| Ne | Lisans | Ne gerekir |
|---|---|---|
| [gl-transitions](https://github.com/gl-transitions/gl-transitions), [three.js](https://github.com/mrdoob/three.js), [Rapier](https://github.com/dimforge/rapier.js) | MIT (iki geçiş BSD), MIT, Apache-2.0 | Bitmiş videoda bir şey gerekmez. Paketleri kendin dağıtırsan lisans dosyaları yanında kalsın |
| [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) kayıtları | CC0 | Zorunlu değil; yapanlar mümkünse anılmak istiyor: Versilian Studios (Sam Gossner), Ivy Audio (Simon Dalzell). Kayıtları tek başına satma |
| Lottie dosyaları, 3B modeller, sesler | Her dosyanınki ayrı | İndirdiğin yerde yazanı `notlar.md` içine not et |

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
