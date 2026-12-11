# 第三方套件

網站直接使用這裡的檔案，不從外部 CDN 載入。

| 套件 | 版本 | 來源 | 授權 |
| --- | --- | --- | --- |
| Leaflet | 1.9.4 | npm `leaflet@1.9.4`（dist） | BSD-2-Clause（見 `leaflet-1.9.4/LICENSE`） |
| Leaflet.draw | 1.0.4 | npm `leaflet-draw@1.0.4`（dist） | MIT |
| Zen Dots 字體（Zone X 標題） | 5.3.0 | npm `@fontsource/zen-dots@5.3.0`（latin woff2） | SIL Open Font License 1.1（見 `zen-dots/LICENSE`） |
| MapLibre GL JS（離線電子地圖） | 4.7.1 | npm `maplibre-gl@4.7.1`（dist） | BSD-3-Clause（見 `maplibre-gl-4.7.1/LICENSE.txt`） |
| maplibre-gl-leaflet | 0.1.3 | npm `@maplibre/maplibre-gl-leaflet@0.1.3` | ISC（見 `maplibre-gl-leaflet-0.1.3/LICENSE`） |
| PMTiles | 3.2.1 | npm `pmtiles@3.2.1`（dist/pmtiles.js） | BSD-3-Clause |

離線地圖資料放在 `offline/`（來源與授權見 `offline/README.md`）：
- `taiwan-strait-z0-11.pmtiles`：OpenStreetMap 資料 © OpenStreetMap 貢獻者（ODbL 1.0），經 OpenMapTiles／OpenFreeMap 產製。
- `style-positron-offline.json`：OpenFreeMap Positron 樣式（BSD-3-Clause）。
- `fonts/`：Noto Sans 字型（SIL Open Font License 1.1）。
- `ne/*.json`：Natural Earth 10m 資料（公有領域），裁切到中國全境＋臺灣＋南海（東經 73–136、北緯 3–54）並簡化，地名用 OpenCC 轉成繁體。產生方式見 `tools/natural-earth/`。
- `ne/terrain-shade.jpg`、`ne/terrain-color.jpg`：Natural Earth 10m 地形陰影圖與彩色地形圖（公有領域），同一範圍、轉成 Web Mercator，說明見 `ne/terrain-README.md`，產生方式見 `tools/natural-earth/terrain_build.py`。
