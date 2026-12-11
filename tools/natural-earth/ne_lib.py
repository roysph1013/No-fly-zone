import json
W,S,E,N = 73.0, 3.0, 136.0, 54.0
TOL = 0.008
def dp(pts, tol):
    if len(pts) < 3: return pts
    keep=[False]*len(pts); keep[0]=keep[-1]=True; stack=[(0,len(pts)-1)]
    while stack:
        a,b=stack.pop(); ax,ay=pts[a]; bx,by=pts[b]; dx,dy=bx-ax,by-ay; L=(dx*dx+dy*dy) or 1e-18
        mi,md=-1,0
        for i in range(a+1,b):
            px,py=pts[i]; t=((px-ax)*dx+(py-ay)*dy)/L; t=max(0,min(1,t)); qx,qy=ax+t*dx,ay+t*dy
            d=(px-qx)**2+(py-qy)**2
            if d>md: md,mi=d,i
        if mi>=0 and md>tol*tol: keep[mi]=True; stack+=[(a,mi),(mi,b)]
    return [p for p,k in zip(pts,keep) if k]
def clip_poly(ring):
    def clip(pts, inside, inter):
        out=[]
        for i in range(len(pts)):
            cur,prev=pts[i],pts[i-1]
            if inside(cur):
                if not inside(prev): out.append(inter(prev,cur))
                out.append(cur)
            elif inside(prev): out.append(inter(prev,cur))
        return out
    def ix(x): return lambda p,q:[x,p[1]+(q[1]-p[1])*(x-p[0])/(q[0]-p[0])]
    def iy(y): return lambda p,q:[p[0]+(q[0]-p[0])*(y-p[1])/(q[1]-p[1]),y]
    pts=ring[:-1] if ring[0]==ring[-1] else ring
    for ins,inter in [(lambda p:p[0]>=W,ix(W)),(lambda p:p[0]<=E,ix(E)),(lambda p:p[1]>=S,iy(S)),(lambda p:p[1]<=N,iy(N))]:
        if not pts: break
        pts=clip(pts,ins,inter)
    return pts
def inb(p): return W<=p[0]<=E and S<=p[1]<=N
def clip_line(line):
    segs=[];cur=[]
    for p in line:
        if inb(p): cur.append(p)
    if len(cur)>1: segs.append(cur)
    return segs
r=lambda pts:[[round(x,3),round(y,3)] for x,y in pts]
def polys(fc, tol, keep=lambda p: True):
    res=[]
    for f in fc['features']:
        g=f['geometry']
        if not g or not keep(f['properties']): continue
        P=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
        for poly in P:
            rings=[]
            for ring in poly:
                c=clip_poly(ring)
                if len(c)<3: continue
                c=dp(c+[c[0]],tol)
                if len(c)>=4: rings.append(r(c))
            if rings: res.append(rings)
    return res
def lines(fc, tol, keep=lambda p: True):
    res=[]
    for f in fc['features']:
        g=f['geometry']
        if not g or not keep(f['properties']): continue
        L=g['coordinates'] if g['type']=='MultiLineString' else [g['coordinates']]
        for l in L:
            for s in clip_line(l):
                s=dp(s,tol)
                if len(s)>1: res.append(r(s))
    return res
def centroid(g):
    P=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
    best=None
    for poly in P:
        ring=poly[0]; a=cx=cy=0
        for i in range(len(ring)-1):
            x0,y0=ring[i]; x1,y1=ring[i+1]; c=x0*y1-x1*y0; a+=c; cx+=(x0+x1)*c; cy+=(y0+y1)*c
        if a==0: continue
        if not best or abs(a)>abs(best[0]): best=(a,cx/(3*a),cy/(3*a))
    return [best[1],best[2]] if best else None
from opencc import OpenCC
_cc=OpenCC('s2t')
def zh(p, *pre):
    for k in ['NAME_ZHT','name_zht','NAME_ZH','name_zh']:
        if p.get(k): return _cc.convert(p[k]).replace('台灣','臺灣')
    for k in ['NAME','name']:
        if p.get(k): return p[k]
