import json, sys, os
from ne_lib import *
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
L=lambda n: json.load(open(src+n+'.geojson'))
def pt(f):
    g=f['geometry']
    if not g: return None
    if g['type']=='Point': c=g['coordinates']
    elif g['type']=='MultiPoint': c=g['coordinates'][0]
    else: c=centroid(g)
    return c if c and inb(c) else None
def lab(c, t, z, *extra): return [round(c[0],3), round(c[1],3), t, int(z)]+list(extra)
def num(v, d):
    try: return float(v)
    except: return d
sizes={}
def save(name, obj):
    p=os.path.join(out, name+'.json'); json.dump(obj, open(p,'w'), ensure_ascii=False, separators=(',',':')); sizes[name]=os.path.getsize(p)
def rankz(r):
    r=num(r,10); return 0 if r<=1 else 6 if r<=3 else 7 if r<=5 else 8 if r<=7 else 9 if r<=8 else 10
# 基本：陸地、海岸、國界、主要城市
pl=[]; more=[]
for f in L('ne_10m_populated_places')['features']:
    p=f['properties']; c=pt(f)
    if not c: continue
    r=num(p.get('SCALERANK'),10)
    (pl if r<=6 else more).append(lab(c, zh(p), rankz(r)))
save('base', {'land': polys(L('ne_10m_land'),0.008)+polys(L('ne_10m_minor_islands'),0.008),
              'coast': lines(L('ne_10m_coastline'),0.008),
              'border': lines(L('ne_10m_admin_0_boundary_lines_land'),0.008),
              'disputed': lines(L('ne_10m_admin_0_boundary_lines_disputed_areas'),0.008),
              'labels': pl})
save('places', {'labels': more})
# 海洋
ml=[]
for f in L('ne_10m_geography_marine_polys')['features']:
    p=f['properties']; c=pt(f)
    if c and zh(p): ml.append(lab(c, zh(p), max(4, num(p.get('min_label'),5)-1)))
save('marine', {'labels': ml})
bathy=[]
for k in ['K_200','J_1000','I_2000','H_3000','G_4000','F_5000','E_6000','D_7000','C_8000','B_9000','A_10000']:
    bathy.append({'d': int(k.split('_')[1]), 'p': polys(L('ne_10m_bathymetry_'+k), 0.02)})
save('bathy', {'bands': bathy})
save('reefs', {'lines': lines(L('ne_10m_reefs'), 0.004)})
pts=[]
for f in L('ne_10m_ports')['features']:
    p=f['properties']; c=pt(f)
    if c: pts.append(lab(c, p.get('name') or '', 7 if num(p.get('scalerank'),9)<=5 else 8))
save('ports', {'labels': pts})
# 行政與城市
a1=[]
for f in L('ne_10m_admin_1_states_provinces')['features']:
    p=f['properties']
    c=[p.get('longitude'), p.get('latitude')] if p.get('longitude') is not None else pt(f)
    if c and inb(c) and zh(p): a1.append(lab(c, zh(p), max(5, num(p.get('min_label'),6)-1)))
save('admin1', {'lines': lines(L('ne_10m_admin_1_states_provinces_lines'), 0.01), 'labels': a1})
save('urban', {'polys': polys(L('ne_10m_urban_areas'), 0.005)})
ap=[]
for f in L('ne_10m_airports')['features']:
    p=f['properties']; c=pt(f)
    if c: ap.append(lab(c, zh(p), 6 if num(p.get('scalerank'),9)<=3 else 7 if num(p.get('scalerank'),9)<=6 else 8, p.get('iata_code') or ''))
save('airports', {'labels': ap})
# 地形與水系
save('rivers', {'lines': lines(L('ne_10m_rivers_lake_centerlines'), 0.01)})
ll=[]
lk=L('ne_10m_lakes')
for f in lk['features']:
    p=f['properties']; c=pt(f)
    if c and p.get('name'): ll.append(lab(c, zh(p), max(6, num(p.get('min_label'),7))))
save('lakes', {'polys': polys(lk, 0.005), 'labels': ll})
rg=[]
for f in L('ne_10m_geography_regions_points')['features']:
    p=f['properties']; c=pt(f)
    if c and zh(p): rg.append(lab(c, zh(p), max(5, num(p.get('min_zoom'),6))))
for f in L('ne_10m_geography_regions_polys')['features']:
    p=f['properties']; c=pt(f)
    if c and zh(p): rg.append(lab(c, zh(p), max(4, num(p.get('MIN_LABEL'),5))))
save('regions', {'labels': rg})
pk=[]
for f in L('ne_10m_geography_regions_elevation_points')['features']:
    p=f['properties']; c=pt(f)
    if c: pk.append(lab(c, zh(p) or '', max(6, num(p.get('min_zoom'),7)), int(num(p.get('elevation'),0))))
save('peaks', {'labels': pk})
# 交通
save('roads', {'major': lines(L('ne_10m_roads'), 0.01, lambda p: p.get('type')=='Major Highway' and num(p.get('scalerank'),10)<=7),
               'minor': lines(L('ne_10m_roads'), 0.01, lambda p: p.get('type')!='Major Highway' and num(p.get('scalerank'),10)<=6)})
save('rail', {'lines': lines(L('ne_10m_railroads'), 0.01, lambda p: num(p.get('scalerank'),10)<=8)})
tot=0
for k,v in sizes.items(): print(f'{k:10s} {v/1024:8.0f} KB'); tot+=v
print('total', round(tot/1024/1024,2),'MB')
