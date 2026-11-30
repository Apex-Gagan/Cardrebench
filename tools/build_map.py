"""Builds the APAC map SVG fragment used in the talent pool section.

Reads Natural Earth 1:50m countries (world-atlas topojson), projects to
Mercator over lon 64..180, lat -47.6..37, simplifies, and writes map.svg.part
(paths only) for index.html. Run: python3 tools/build_map.py
"""
import json, math, os

HERE = os.path.dirname(__file__)
LON0, LON1, LAT0, LAT1 = 64.0, 180.0, -47.6, 37.0
W = 1000.0
K = W / math.radians(LON1 - LON0)


def merc(lat):
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


Y_TOP = merc(LAT1)
H = (Y_TOP - merc(LAT0)) * K


def proj(lon, lat):
    return (lon - LON0) / (LON1 - LON0) * W, (Y_TOP - merc(lat)) * K


def decode(topo):
    sx, sy = topo["transform"]["scale"]
    tx, ty = topo["transform"]["translate"]
    arcs = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    return arcs


def ring(arcs, idx):
    out = []
    for i in idx:
        pts = arcs[i] if i >= 0 else list(reversed(arcs[~i]))
        out.extend(pts if not out else pts[1:])
    return out


def polys(geom, arcs):
    if geom["type"] == "Polygon":
        return [[ring(arcs, r) for r in geom["arcs"]]]
    if geom["type"] == "MultiPolygon":
        return [[ring(arcs, r) for r in p] for p in geom["arcs"]]
    return []


def dp(pts, tol):
    if len(pts) < 3:
        return pts
    (x0, y0), (x1, y1) = pts[0], pts[-1]
    dx, dy = x1 - x0, y1 - y0
    n = math.hypot(dx, dy) or 1e-9
    best, bi = 0, 0
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        d = abs(dy * px - dx * py + x1 * y0 - y1 * x0) / n
        if d > best:
            best, bi = d, i
    if best > tol:
        return dp(pts[: bi + 1], tol)[:-1] + dp(pts[bi:], tol)
    return [pts[0], pts[-1]]


def area(pts):
    return abs(sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))) / 2


def to_path(rings, tol, min_area):
    d = []
    for r in rings:
        if any(lon < 0 for lon, _ in r):
            continue  # Chatham Islands and other antimeridian bits
        p = [proj(lon, max(-80, min(80, lat))) for lon, lat in r]
        if area(p) < min_area:
            continue
        m = len(p) // 2  # closed ring: simplify each half so the endpoints differ
        s = dp(p[: m + 1], tol)[:-1] + dp(p[m:], tol)
        if len(s) < 3:
            continue
        d.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in s) + "Z")
    return "".join(d)


def main():
    topo = json.load(open(os.path.join(HERE, "countries-50m.json")))
    arcs = decode(topo)
    named = {"Australia": "au", "New Zealand": "nz", "India": "in", "Singapore": "sg", "Malaysia": "my"}
    base, marked = [], {}
    for g in topo["objects"]["countries"]["geometries"]:
        name = g["properties"].get("name")
        for poly in polys(g, arcs):
            outer = poly[0]
            lons = [p[0] for p in outer]
            lats = [p[1] for p in outer]
            if max(lons) < LON0 - 5 or min(lons) > LON1 or max(lats) < LAT0 or min(lats) > LAT1 + 12:
                continue
            if name in named:
                marked.setdefault(named[name], []).append(outer)
            else:
                base.append(outer)
    out = [f'<!-- built by tools/build_map.py, viewBox 0 0 {W:.0f} {H:.0f} -->']
    out.append(f'<path class="land" d="{to_path(base, 1.1, 6)}"/>')
    for key in ["in", "my", "sg", "au", "nz"]:
        tol, mn = (0.3, 0.2) if key == "sg" else (0.9, 3)
        out.append(f'<path class="c c-{key}" data-c="{key}" d="{to_path(marked[key], tol, mn)}"/>')
    pins = {"au": (151.21, -33.87), "nz": (174.76, -36.85), "in": (77.6, 12.97), "sg": (103.82, 1.35), "my": (101.69, 3.14)}
    out.append("<!-- pins: " + json.dumps({k: [round(v, 1) for v in proj(*p)] for k, p in pins.items()}) + " -->")
    open(os.path.join(HERE, "map.svg.part"), "w").write("\n".join(out))
    print(f"viewBox 0 0 {W:.0f} {H:.0f}", {k: [round(v, 1) for v in proj(*p)] for k, p in pins.items()})
    print("bytes", sum(len(x) for x in out))


main()
