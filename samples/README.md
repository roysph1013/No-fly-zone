# Basemap samples (offline-map evaluation)

Each image is 640×480 CSS px rendered at deviceScaleFactor 2 (1280×960 PNG) with headless Chromium + Playwright.

Views:
- **z7**: Taiwan Strait overview, center 24.2°N 119.8°E, zoom 7
- **z11**: Kinmen / Xiamen detail, center 24.45°N 118.35°E, zoom 11

| File | Source | Renderer | License / attribution |
|---|---|---|---|
| `A_vector_z7.png`, `A_vector_z11.png` | OpenFreeMap vector tiles, style `positron` (https://tiles.openfreemap.org/styles/positron) | MapLibre GL JS 4.7.1 | Map data © OpenStreetMap contributors, ODbL. Tiles: OpenFreeMap (free, no API key); schema/style © OpenMapTiles. |
| `B_osm_raster_z7.png`, `B_osm_raster_z11.png` | **Not produced — see below** | Leaflet 1.9.4 (`vendor/leaflet-1.9.4`) | Map data © OpenStreetMap contributors, ODbL; tiles © OpenStreetMap (subject to the OSMF Tile Usage Policy). |
| `C_satellite_z7.png`, `C_satellite_z11.png` | EOX Sentinel-2 cloudless 2020 (https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg) | Leaflet 1.9.4 | "Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)". The 2020 layer is licensed CC BY-NC-SA 4.0 (non-commercial); commercial use needs a license from EOX. |

## Source B failure

The OSM standard raster tiles (`tile.openstreetmap.org`) were reachable from this environment (a direct request with a
`ZoneX-offline-eval/1.0` User-Agent returned 200), but every tile loaded by the browser page (served from `http://localhost`)
came back as the OSM "403 Access blocked — app is not following the tile usage policy" image. The rendered result was just a
grid of block notices, so it was discarded rather than committed. No attempt was made to work around the block.

Note for the offline evaluation: the OSMF Tile Usage Policy forbids bulk downloading / prefetching tiles for offline use,
so `tile.openstreetmap.org` is not a candidate for an offline basemap anyway. Options are a self-hosted raster
render or a commercial/community tile provider that permits offline caching.
