# Film

Her karesi ve her sesi kodla üretilen bir film. Gerekenler: Node 20+, Python 3.11+, ffmpeg.

```
python3 make.py setup                     # bir kez: paketler ve yazı tipleri
python3 make.py still 1 2.5 4             # birkaç kare yan yana
python3 make.py build                     # ses, görüntü, birleştirme, denetim, kapak
python3 make.py build --lang all --shape all
```

Bitenler `out/` içine, ara dosyalar `build/` içine yazılır.

| Dosya | İçinde ne var |
|---|---|
| `film.json` | Ad, süre, diller, boyutlar, renkler, yazı tipleri, sesler, önemli anlar |
| `script/<dil>.json` | Ekrandaki ve sesteki sözler, zamanlarıyla |
| `picture/film.js`, `picture/scenes/` | Sahneler ve sıraları |
| `picture/cover.js` | Kapak |
| `sound/music.py`, `sound/sfx.py` | Müzik ve efektler |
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
| `sync` | Ses ile görüntünün aynı anda vurması gereken işaretler |
| `silences` | Tam sessizlik aralıkları: `[["dur", "devam"]]` |
| `voices` | Sesin rengi: `{ "1": { "tone": "warm", "room": "hall", "level": -17 } }` |
| `mix`, `air` | İsteğe bağlı: düzey eğrileri ve hafif oda sesi (dB) |
| `loudness`, `max_mb` | Hedef ses düzeyi (LUFS) ve bir videonun en büyük boyutu |

Bilgisayar yavaşsa aynı anda üretilen parça sayısı: `FILM_JOBS=2 python3 make.py picture`.
