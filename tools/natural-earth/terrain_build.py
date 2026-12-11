#!/usr/bin/env python3
"""Build Natural Earth terrain overlays for the Leaflet map.

Reprojects the region lon 73..136 E, lat 3..54 N from EPSG:4326 into Web
Mercator (EPSG:3857) so the images line up with
    L.imageOverlay(url, [[3, 73], [54, 136]])

Outputs
  terrain-shade.jpg  8-bit grayscale shaded relief; ocean = 255 (white), so
                     it can be drawn with CSS mix-blend-mode: multiply.
  terrain-color.jpg  RGB hypsometric tint + relief, colours unchanged.

Usage
  python3 -I terrain_build.py --sr SR_HR.tif --hyp HYP_HR_SR_OB_DR.tif \
      --land ne_10m_land.geojson --out offline/ne
"""
import argparse
import json
import math
import os

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.warp import reproject, transform_geom
from rasterio.windows import from_bounds as window_from_bounds

LON0, LON1 = 73.0, 136.0
LAT0, LAT1 = 3.0, 54.0
WIDTH = 3072
TARGET_MODE = 245          # most common land value is mapped to this
JPEG_QUALITY = 80
MAX_BYTES = 6 * 1024 * 1024
R = 6378137.0


def merc(lon, lat):
    x = math.radians(lon) * R
    y = math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * R
    return x, y


X0, Y0 = merc(LON0, LAT0)
X1, Y1 = merc(LON1, LAT1)
HEIGHT = int(round(WIDTH * (Y1 - Y0) / (X1 - X0)))
DST_TRANSFORM = from_bounds(X0, Y0, X1, Y1, WIDTH, HEIGHT)
DST_CRS = "EPSG:3857"


def warp(path, bands):
    """Read a padded window of the source and reproject it to the target grid."""
    with rasterio.open(path) as src:
        pad = 1.0
        win = window_from_bounds(LON0 - pad, LAT0 - pad, LON1 + pad, LAT1 + pad,
                                 src.transform).round_offsets().round_lengths()
        data = src.read(bands, window=win)
        src_transform = src.window_transform(win)
        out = np.zeros((len(bands), HEIGHT, WIDTH), dtype=np.uint8)
        reproject(data, out, src_transform=src_transform, src_crs=src.crs,
                  dst_transform=DST_TRANSFORM, dst_crs=DST_CRS,
                  resampling=Resampling.bilinear)
    return out


def bbox_of(coords):
    arr = np.array([pt for ring in coords for pt in ring])
    return arr[:, 0].min(), arr[:, 1].min(), arr[:, 0].max(), arr[:, 1].max()


def land_mask(geojson_path):
    with open(geojson_path, encoding="utf-8") as f:
        fc = json.load(f)
    shapes = []
    pad = 2.0
    for feat in fc["features"]:
        g = feat["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        for poly in polys:
            x0, y0, x1, y1 = bbox_of(poly)
            if x1 < LON0 - pad or x0 > LON1 + pad or y1 < LAT0 - pad or y0 > LAT1 + pad:
                continue
            geom = {"type": "Polygon", "coordinates": poly}
            shapes.append((transform_geom("EPSG:4326", DST_CRS, geom), 1))
    return rasterize(shapes, out_shape=(HEIGHT, WIDTH), transform=DST_TRANSFORM,
                     fill=0, dtype=np.uint8, all_touched=False).astype(bool)


def save_jpeg(img, path):
    q = JPEG_QUALITY
    while True:
        img.save(path, "JPEG", quality=q, progressive=True, optimize=True)
        size = os.path.getsize(path)
        if size <= MAX_BYTES or q <= 40:
            return q, size
        q -= 5


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sr", required=True)
    ap.add_argument("--hyp", required=True)
    ap.add_argument("--land", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    print(f"grid {WIDTH}x{HEIGHT}  bounds 3857: {X0:.3f},{Y0:.3f},{X1:.3f},{Y1:.3f}")

    # Shaded relief
    shade = warp(a.sr, [1])[0].astype(np.float64)
    land = land_mask(a.land)
    vals, counts = np.unique(shade[land].astype(np.uint8), return_counts=True)
    mode = int(vals[np.argmax(counts)])
    # gamma curve: 0->0, 255->255, mode->TARGET_MODE (lifts midtones)
    gamma = math.log(TARGET_MODE / 255) / math.log(mode / 255)
    lifted = 255.0 * (shade / 255.0) ** gamma
    lifted[~land] = 255
    out = np.clip(np.rint(lifted), 0, 255).astype(np.uint8)
    print(f"shade: land mode {mode} -> {TARGET_MODE} (gamma {gamma:.4f}), "
          f"land fraction {land.mean():.3f}")
    q, size = save_jpeg(Image.fromarray(out, "L"), os.path.join(a.out, "terrain-shade.jpg"))
    print(f"terrain-shade.jpg q={q} {size} bytes")

    # Colour terrain
    rgb = warp(a.hyp, [1, 2, 3]).transpose(1, 2, 0)
    q, size = save_jpeg(Image.fromarray(np.ascontiguousarray(rgb), "RGB"),
                        os.path.join(a.out, "terrain-color.jpg"))
    print(f"terrain-color.jpg q={q} {size} bytes")


if __name__ == "__main__":
    main()
