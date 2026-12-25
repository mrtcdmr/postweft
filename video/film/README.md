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
| `sound/brand.py` | Film dışında kullanılacak müzik: parça, döngü, imza |
| `narration/<dil>/`, `assets/` | Ses kayıtları; logo, ekran görüntüleri ve gerçek videolar |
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
| `voices` | Sesin rengi: `{ "1": { "tone": "warm", "room": "hall", "level": -17 } }` |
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
