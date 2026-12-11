# Natural Earth 圖臺資料產生方式

產生 `offline/ne/*.json`（網站不會載入這個資料夾）。

1. 從 https://github.com/nvkelso/natural-earth-vector 的 `geojson/` 下載 `ne_build2.py` 用到的 `ne_10m_*.geojson`，放在同一個資料夾，例如 `ne_data/`。
2. 安裝 OpenCC：`pip install opencc-python-reimplemented`（把地名轉成繁體）。
3. 在這個資料夾執行：`python3 ne_build2.py ../../ne_data/ ../../offline/ne/`

範圍與簡化程度寫在 `ne_lib.py`（`W,S,E,N` 與各圖層的簡化容許值）。
