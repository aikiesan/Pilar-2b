"""Map rules of the municipality profile: projection, frame, labels, scale bar.

Ported from the generator of the approved mock
(`docs/superpowers/specs/2026-11-28-perfil-municipal-seo/build_mock.py`: `Proj`,
`hav`, the ± 0.62 frame, `free`, `clear`, `RESERVED` and the scale bar), without
its Itaberá-only `NUDGE`. Pure functions: PostGIS does the drawing with the
affine transform from `Proj.affine()`, and this module decides the frame and
where labels go.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

EARTH_RADIUS_KM = 6371.0
KM_PER_DEGREE = 111.32
FRAME_FACTOR = 0.62
MAP_W, MAP_H = 760, 560

SCALE_STEPS_KM = (5, 10, 20, 50, 100)
PREFERRED_SCALE_KM = 20
SCALE_PX_RANGE = (60.0, 160.0)

SELF_LABEL_W = 120
SELF_CHAR_W = 9.5  # bold 17 px
NEIGHBOUR_OFFSETS = (0, -18, 18, -36, 36)
NEIGHBOUR_CHAR_W = 8.0
OTHER_CHAR_W = 6.5
EDGE_MARGIN = 30


def haversine_km(lng1: float, lat1: float, lng2: float, lat2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    d = (
        math.sin((p2 - p1) / 2) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(d))


def frame_from_bbox(
    minx: float, miny: float, maxx: float, maxy: float, factor: float = FRAME_FACTOR
) -> tuple[float, float, float, float]:
    """The bbox centre ± `factor` × its extent on each axis (the mock's frame)."""
    cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
    hw, hh = (maxx - minx) * factor, (maxy - miny) * factor
    return (cx - hw, cy - hh, cx + hw, cy + hh)


class Proj:
    """Equirectangular projection by the cosine of the central latitude, fitted
    to a w × h viewport (the mock's `Proj`)."""

    def __init__(self, k: float, s: float, minx: float, maxy: float, ox: float, oy: float, w, h):
        self.k, self.s = k, s
        self.minx, self.maxy = minx, maxy  # minx already multiplied by k
        self.ox, self.oy = ox, oy
        self.w, self.h = w, h

    @classmethod
    def fit(cls, minx, miny, maxx, maxy, w, h, pad=0) -> "Proj":
        k = math.cos(math.radians((miny + maxy) / 2))
        x0, x1 = minx * k, maxx * k
        span_x = max(x1 - x0, 1e-9)
        span_y = max(maxy - miny, 1e-9)
        s = min((w - 2 * pad) / span_x, (h - 2 * pad) / span_y)
        ox = pad + ((w - 2 * pad) - span_x * s) / 2
        oy = pad + ((h - 2 * pad) - span_y * s) / 2
        return cls(k, s, x0, maxy, ox, oy, w, h)

    def p(self, lng: float, lat: float) -> tuple[float, float]:
        return (self.ox + (lng * self.k - self.minx) * self.s, self.oy + (self.maxy - lat) * self.s)

    def inverse(self, x: float, y: float) -> tuple[float, float]:
        lng = ((x - self.ox) / self.s + self.minx) / self.k
        lat = self.maxy - (y - self.oy) / self.s
        return (lng, lat)

    def viewport_bbox(self) -> tuple[float, float, float, float]:
        """Degrees covered by the whole viewport, as (minx, miny, maxx, maxy)."""
        lng0, lat1 = self.inverse(0, 0)
        lng1, lat0 = self.inverse(self.w, self.h)
        return (lng0, lat0, lng1, lat1)

    def affine(self) -> tuple[float, float, float, float]:
        """(a, e, xoff, yoff) for `ST_Affine(g, a, 0, 0, e, xoff, yoff)`.

        `ST_AsSVG` writes y negated, so the transform yields -screen_y and the
        SVG path comes out in screen coordinates.
        """
        return (
            self.k * self.s,
            self.s,
            self.ox - self.minx * self.s,
            -(self.oy + self.maxy * self.s),
        )

    @property
    def px_per_km(self) -> float:
        return self.s / KM_PER_DEGREE


def scale_bar(px_per_km: float) -> dict:
    """20 km as in the mock; another step when 20 km would not be 60–160 px."""
    lo, hi = SCALE_PX_RANGE

    def fits(km):
        return lo <= km * px_per_km <= hi

    if fits(PREFERRED_SCALE_KM):
        km = PREFERRED_SCALE_KM
    else:
        fitting = [km for km in SCALE_STEPS_KM if fits(km)]
        km = (
            fitting[0]
            if fitting
            else min(SCALE_STEPS_KM, key=lambda k: abs(k * px_per_km - (lo + hi) / 2))
        )
    return {"km": km, "px": round(km * px_per_km, 1)}


@dataclass
class Feature:
    ibge_code: str
    name: str
    uf: str
    x: float  # label anchor, screen coordinates
    y: float
    area: float
    kind: str  # self | member | neighbour | other
    bw: float | None = None  # screen bbox width; None = unknown (label goes inside)
    top: float | None = None  # screen bbox top and bottom
    bottom: float | None = None
    row_w: float | None = None  # width of the shape along the label's row


def _text(f: Feature, self_uf: str) -> str:
    return f.name if f.kind == "self" or f.uf == self_uf else f"{f.name} ({f.uf})"


def _fits_inside(f: Feature, lw: float) -> bool:
    """The name fits inside the polygon: the shape is about as wide as the
    name along the row the label sits on (the bbox alone passes thin diagonal
    shapes such as Ilha Comprida, and São Paulo, narrow at its label)."""
    width = f.row_w if f.row_w is not None else f.bw
    return width is None or width >= lw * 0.9


def _city_text(city: dict) -> str:
    km = city.get("km")
    return city["name"] if km is None else f"{city['name']} · {km:.0f} km"


def place_labels(
    features: list[Feature],
    self_uf: str,
    w=MAP_W,
    h=MAP_H,
    city: dict | None = None,
    reserve_corners: bool = True,
) -> list[dict]:
    """Where labels go, and which ones fit.

    The mock's rule (neighbours first, then others by descending area, off the
    edges, off the reserved corners and off every label already placed), with
    the fixes the 20-map review asked for:

    - the self label is placed first; when the polygon is narrower than its
      name along the label's row it goes outside, dark, above
      the polygon (below if there is no room);
    - the reference city (`city`: ibge_code, name, km, x, y) gets one label
      "Name · N km" right of its point (kind `city`, `anchor` start) or, when
      that does not fit, left of it (`anchor` end); its own neighbour/other
      label is then dropped so the name is not shown twice. If neither side
      fits, the city keeps its point and its ordinary label;
    - neighbours are placed by descending area and tried at their point, then
      18 and 36 px above and below; a neighbour with no free spot keeps its shape
      and is named in the page text, not on the map;
    - the scale bar corner is reserved too, and labels never run off the frame;
    - members (the region map, PR 5b) come after self and before neighbours, by
      descending area, tried like neighbours. `reserve_corners=False` frees the
      capital and inset corners, which the region map does not draw.
    """
    reserved = [(w - 190, h - 50, w, h)]  # scale bar, bottom right
    if reserve_corners:
        reserved += [
            (w - 200, 0, w, 50),  # capital label, top right
            (0, h - 230, 225, h),  # state inset, bottom left
        ]
    placed: list[tuple[float, float, float]] = []  # centre x, y, width

    def free(cx, cy, lw):
        return all(abs(cx - qx) > (lw + qw) / 2 + 6 or abs(cy - qy) > 16 for qx, qy, qw in placed)

    def clear(cx, cy, lw):
        return all(
            not (a - lw / 2 - 4 < cx < c + lw / 2 + 4 and b - 10 < cy < d + 14)
            for a, b, c, d in reserved
        )

    def within(cx, cy, lw):
        return cx - lw / 2 >= 4 and cx + lw / 2 <= w - 4 and EDGE_MARGIN <= cy <= h - EDGE_MARGIN

    labels: list[dict] = []
    self_label = None
    me = next((f for f in features if f.kind == "self"), None)
    if me is not None:
        lw = len(me.name) * SELF_CHAR_W
        if _fits_inside(me, lw):
            self_label = {"text": me.name, "x": round(me.x), "y": round(me.y + 2), "kind": "self"}
            placed.append((me.x, me.y + 2, max(lw, SELF_LABEL_W)))
        else:
            top = me.top if me.top is not None else me.y
            bottom = me.bottom if me.bottom is not None else me.y
            y = top - 8 if top - 8 >= 24 else bottom + 18
            cx = min(max(me.x, lw / 2 + 4), w - lw / 2 - 4)
            self_label = {"text": me.name, "x": round(cx), "y": round(y), "kind": "self_outside"}
            placed.append((cx, y, lw))
    city_code = None
    if city is not None:
        text = _city_text(city)
        lw = len(text) * NEIGHBOUR_CHAR_W
        y = city["y"] + 4
        # Right of the point (text-anchor start), else left of it (end).
        for anchor, x, cx in (
            ("start", city["x"] + 8, city["x"] + 8 + lw / 2),
            ("end", city["x"] - 8, city["x"] - 8 - lw / 2),
        ):
            if within(cx, y, lw) and free(cx, y, lw) and clear(cx, y, lw):
                labels.append(
                    {"text": text, "x": round(x), "y": round(y), "kind": "city", "anchor": anchor}
                )
                placed.append((cx, y, lw))
                city_code = str(city["ibge_code"])
                break
    members = sorted((f for f in features if f.kind == "member"), key=lambda f: -f.area)
    for f in members:
        text = _text(f, self_uf)
        lw = len(text) * NEIGHBOUR_CHAR_W
        cx = min(max(f.x, lw / 2 + 4), w - lw / 2 - 4)
        for dy in NEIGHBOUR_OFFSETS:
            cy = f.y + dy
            if free(cx, cy, lw) and clear(cx, cy, lw):
                labels.append({"text": text, "x": round(cx), "y": round(cy), "kind": "member"})
                placed.append((cx, cy, lw))
                break
    neighbours = sorted(
        (f for f in features if f.kind == "neighbour" and f.ibge_code != city_code),
        key=lambda f: -f.area,
    )
    for f in neighbours:
        text = _text(f, self_uf)
        lw = len(text) * NEIGHBOUR_CHAR_W
        cx = min(max(f.x, lw / 2 + 4), w - lw / 2 - 4)
        for dy in NEIGHBOUR_OFFSETS:
            cy = f.y + dy
            if free(cx, cy, lw) and clear(cx, cy, lw):
                labels.append({"text": text, "x": round(cx), "y": round(cy), "kind": "neighbour"})
                placed.append((cx, cy, lw))
                break
    others = sorted(
        (f for f in features if f.kind == "other" and f.ibge_code != city_code),
        key=lambda f: -f.area,
    )
    for f in others:
        text = _text(f, self_uf)
        lw = len(text) * OTHER_CHAR_W
        if within(f.x, f.y, lw) and free(f.x, f.y, lw) and clear(f.x, f.y, lw):
            labels.append({"text": text, "x": round(f.x), "y": round(f.y), "kind": "other"})
            placed.append((f.x, f.y, lw))
    if self_label is not None:
        labels.append(self_label)  # last, so the page draws it on top
    return labels
