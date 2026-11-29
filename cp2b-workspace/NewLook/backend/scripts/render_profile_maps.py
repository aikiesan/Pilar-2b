"""Contact sheet of municipality profile maps, for visual review.

Reads `GET /api/v1/municipalities/{ibge}/profile` from a running backend (the
Docker dev stack by default) and writes one HTML page with the hero map and the
state inset of each municipality, drawn with the classes of the approved mock
(`docs/superpowers/specs/2026-11-28-perfil-municipal-seo/template3.html`).

    python scripts/render_profile_maps.py --out <file.html>
    python scripts/render_profile_maps.py --codes 3521705,3136306 --out <file.html>

Write the sheet outside the repository (it is a review aid, not an artifact).
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from html import escape

# Edge cases for the label rule (spec, "Riscos"): small and large, seats and
# capitals, a state border, coast and island, metropolitan clusters.
DEFAULT_CODES = (
    "3521705",  # Itaberá (approved mock)
    "3522406",  # Itapeva (immediate seat → intermediate seat)
    "3552205",  # Sorocaba (intermediate seat: no reference city)
    "3550308",  # São Paulo (capital)
    "3548807",  # São Caetano do Sul (tiny, metropolitan)
    "3509502",  # Campinas
    "3523206",  # Itararé (borders Paraná)
    "3520426",  # Ilha Comprida (coast, created 1991)
    "3520400",  # Ilhabela (island)
    "3541406",  # Presidente Prudente
    "3106200",  # Belo Horizonte (capital)
    "3136306",  # João Pinheiro (huge)
    "3170206",  # Uberlândia
    "3170107",  # Uberaba
    "3143302",  # Montes Claros
    "3127701",  # Governador Valadares
    "3167202",  # Sete Lagoas
    "3144805",  # Nova Lima (metropolitan)
    "3170404",  # Unaí (huge, borders Goiás)
    "3118601",  # Contagem (metropolitan)
)

CSS = """
body{font-family:system-ui,sans-serif;margin:24px;background:#fff;color:#1E3E4C}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(560px,1fr));gap:24px}
figure{margin:0;border:1px solid #DDE4E8;border-radius:12px;overflow:hidden}
figcaption{padding:8px 12px;font-size:13px;color:#4A5F69}
.wrap{position:relative}.wrap>svg{display:block;width:100%;height:auto}
.wrap>svg.inset{position:absolute;left:0;bottom:0;width:29%;background:rgba(255,255,255,.9)}
.note{padding:40px;text-align:center;color:#7D8C93}
.m-sea{fill:#F4F7F8}
.m-other{fill:#E8EEF1;stroke:#fff;stroke-width:1}
.m-other.out{fill:#EEF2F4;stroke:#C9D3D8}
.m-border{fill:none;stroke:#93A3AB;stroke-width:1.5;stroke-dasharray:6 3}
.m-lbl-o{font:400 11px sans-serif;fill:#7D8C93;text-anchor:middle}
.m-nb{fill:#fff;stroke:#93A3AB;stroke-width:1}
.m-nb.out{fill:#F7F9FA;stroke-dasharray:3 2}
.m-self{fill:#00573A;stroke:#fff;stroke-width:2.5}
.m-lbl{font:400 13px sans-serif;fill:#1E3E4C;text-anchor:middle;paint-order:stroke;stroke:#fff;
stroke-width:4px}
.m-self-lbl{font:700 17px sans-serif;fill:#fff;text-anchor:middle}
.m-self-out{font:700 17px sans-serif;fill:#00573A;text-anchor:middle;paint-order:stroke;stroke:#fff;
stroke-width:4px}
.m-city{fill:#1E3E4C;stroke:#fff;stroke-width:2}
.m-city-lbl{font:400 13px sans-serif;fill:#1E3E4C;paint-order:stroke;stroke:#fff;stroke-width:4px}
.m-cap-lbl{font:700 13px sans-serif;fill:#1E3E4C;text-anchor:end;paint-order:stroke;
stroke:#F4F7F8;stroke-width:4px}
.m-scale{stroke:#1E3E4C;stroke-width:2}.m-scale-lbl{font:12px sans-serif;fill:#4A5F69}
.i-state{fill:#EEF2F4;stroke:#93A3AB;stroke-width:.8}.i-region{fill:#CDE7D9}.i-self{fill:#00573A}
.i-route{stroke:#1E3E4C;stroke-width:1;stroke-dasharray:3 3}.i-cap{fill:#1E3E4C}
"""

LABEL_CLASS = {
    "self": "m-self-lbl",
    "self_outside": "m-self-out",
    "neighbour": "m-lbl",
    "city": "m-city-lbl",
    "other": "m-lbl-o",
}


def _path(d: str | None, cls: str, title: str | None = None) -> str:
    if not d:
        return ""
    t = f"<title>{escape(title)}</title>" if title else ""
    return f'<path d="{escape(d)}" class="{cls}">{t}</path>'


def _hero(profile: dict) -> str:
    place = profile["place"]
    m = place["map"]
    uf = profile["uf"]
    out = ['<rect width="760" height="560" class="m-sea"/>']
    for o in m["others"]:
        out.append(_path(o["d"], "m-other" + (" out" if o["uf"] != uf else ""), o["name"]))
    for n in m["neighbours"]:
        out.append(_path(n["d"], "m-nb" + ("" if n["in_scope"] else " out"), n["name"]))
    for s in m["states"]:
        out.append(_path(s["d"], "m-border"))
    if m["self"]:
        out.append(_path(m["self"]["d"], "m-self", m["self"]["name"]))
    capital = place.get("capital")
    if capital and capital.get("km") is not None:
        out.append(
            f'<text x="744" y="26" class="m-cap-lbl">{escape(capital["name"])} ↗ '
            f'{capital["km"]:.0f} km</text>'
        )
    point = m["points"].get("nearest_city")
    if point:
        out.append(f'<circle cx="{point[0]}" cy="{point[1]}" r="4" class="m-city"/>')
    for lb in m["labels"]:
        end = ' text-anchor="end"' if lb.get("anchor") == "end" else ""
        out.append(
            f'<text x="{lb["x"]}" y="{lb["y"]}" class="{LABEL_CLASS[lb["kind"]]}"{end}>'
            f'{escape(lb["text"])}</text>'
        )
    px, km = m["scale"]["px"], m["scale"]["km"]
    out.append(
        f'<g transform="translate({740 - px:.0f},540)">'
        f'<line x1="0" y1="0" x2="{px}" y2="0" class="m-scale"/>'
        f'<text x="0" y="-8" class="m-scale-lbl">{km} km</text></g>'
    )
    return f'<svg viewBox="{m["viewbox"]}">{"".join(out)}</svg>'


def _inset(inset: dict | None) -> str:
    if not inset:
        return ""
    out = [
        _path(inset.get("state"), "i-state"),
        _path(inset.get("region"), "i-region"),
        _path(inset.get("self"), "i-self"),
    ]
    a, c = inset.get("self_point"), inset.get("capital_point")
    if a and c:
        out.append(
            f'<line x1="{a[0]}" y1="{a[1]}" x2="{c[0]}" y2="{c[1]}" class="i-route"/>'
            f'<circle cx="{c[0]}" cy="{c[1]}" r="3" class="i-cap"/>'
        )
    return f'<svg class="inset" viewBox="{inset["viewbox"]}">{"".join(out)}</svg>'


def render_sheet(profiles: list[dict]) -> str:
    figures = []
    for p in profiles:
        place = p["place"]
        body = (
            _hero(p) + _inset(place.get("inset"))
            if place.get("map")
            else '<p class="note">sem mapa</p>'
        )
        figures.append(
            f'<figure><div class="wrap">{body}</div><figcaption>'
            f'{escape(p["name"])} ({escape(p["uf"])}) · {escape(p["ibge_code"])}'
            f"</figcaption></figure>"
        )
    return (
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8">'
        f"<title>Mapas do perfil</title><style>{CSS}</style>"
        f'<div class="grid">{"".join(figures)}</div></html>'
    )


def fetch_profile(api: str, code: str) -> dict:
    url = f"{api.rstrip('/')}/api/v1/municipalities/{code}/profile"
    with urllib.request.urlopen(url, timeout=60) as r:  # nosec B310 - local dev URL
        return json.loads(r.read().decode("utf-8"))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--api", default="http://localhost:8000")
    ap.add_argument("--codes", help="comma-separated IBGE codes (default: 20 edge cases)")
    ap.add_argument("--out", required=True)
    args = ap.parse_args(argv)
    codes = args.codes.split(",") if args.codes else list(DEFAULT_CODES)
    profiles = []
    for code in codes:
        try:
            profiles.append(fetch_profile(args.api, code))
        except Exception as e:  # report and keep going: one bad code is a finding
            print(f"{code}: {e}", file=sys.stderr)
    with open(args.out, "w", encoding="utf-8") as f:
        f.write(render_sheet(profiles))
    print(f"{len(profiles)}/{len(codes)} maps -> {args.out}")
    return 0 if len(profiles) == len(codes) else 1


if __name__ == "__main__":
    sys.exit(main())
