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
| `narration/<dil>/`, `assets/` | Ses kayıtları; logo ve ekran görüntüleri |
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
| `ad` | `true`: yazılar ücretli reklamın daha dar güvenli alanına göre denetlenir |

Bilgisayar yavaşsa aynı anda üretilen parça sayısı: `FILM_JOBS=2 python3 make.py picture`.
