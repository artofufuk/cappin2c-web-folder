# 3B modeller

`board/kart.glb` devre kartını, `honeycomb/Program-Petegi.glb` beş program aşamasının peteklerini içerir. Her iki model de glTF 2.0 biçimindedir. Petek modelinde tam aşama adları ve küçük ekranlarda kullanılan numaralar iki ayrı malzeme varyantıdır.

Aşağıdaki komutlar proje kökünden çalıştırılır. Model üretimi için Python, Node.js ve bu Python paketleri gerekir.

```sh
python3 -m pip install numpy Pillow fonttools brotli
```

## Devre kartı

Geometri, kamera ve gölgelendiriciler `assets/scripts/circuit-board.js` içindedir. Dışa aktarma aracı doğrudan bu kaynağı okur.

```sh
python3 models/board/export.py
python3 models/board/check.py models/board/kart.glb
node models/board/check_camera.cjs
python3 models/board/render.py
```

Son komut, altı yedek görseli 1960 × 711 piksel olarak `assets/images/journey/` içine yazar. Kareleri üretmek için EGL ve OpenGL ES 2.0 gerekir. Gerekirse sistem kitaplıklarının yollarını `CAPP_EGL` ve `CAPP_GLES` ile tanımlayın.

## Program peteği

```sh
python3 models/honeycomb/render.py
```

Araç on WebP karesini `assets/images/program/` altına, düzenlenebilir modeli ve izdüşüm koordinatlarını kendi klasörüne yazar. Bir hücrenin biçimi veya yerleşimi değişirse `projection.json` içindeki yeni koordinatları `index.html` dosyasındaki program düğmelerine ve bağlantı noktalarına aktarın.
