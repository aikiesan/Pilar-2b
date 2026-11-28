"""Reference city and state capital of the municipality profile.

Spec, section 2: the reference city is the seat of the immediate region unless
it is the municipality itself; then the seat of the intermediate region; if that
is also itself (e.g. Sorocaba), none. The capital is never its own reference.

IBGE names a region after its seat ("Itapeva"), sometimes after two or three
cities ("Caraguatatuba - Ubatuba - São Sebastião"); the first one is the seat.

Limitation: there is no table of seat coordinates, so distances run between
municipality centroids. The mock used the town of Itapeva; the difference is a
few km.
"""

from __future__ import annotations

import unicodedata

from app.services.profile_map import haversine_km

# IBGE region names that are spelled differently from their seat; everything
# else (accents, case, apostrophes) is handled by `_norm`.
_SEAT_ALIASES = {
    "itapage": "itapaje",
    "cachoeiro do itapemirim": "cachoeiro de itapemirim",
}

CAPITAL_BY_UF: dict[str, str] = {
    "AC": "1200401",
    "AL": "2704302",
    "AP": "1600303",
    "AM": "1302603",
    "BA": "2927408",
    "CE": "2304400",
    "DF": "5300108",
    "ES": "3205309",
    "GO": "5208707",
    "MA": "2111300",
    "MT": "5103403",
    "MS": "5002704",
    "MG": "3106200",
    "PA": "1501402",
    "PB": "2507507",
    "PR": "4106902",
    "PE": "2611606",
    "PI": "2211001",
    "RJ": "3304557",
    "RN": "2408102",
    "RS": "4314902",
    "RO": "1100205",
    "RR": "1400100",
    "SC": "4205407",
    "SP": "3550308",
    "SE": "2800308",
    "TO": "1721000",
}


def seat_candidates(region_name: str) -> list[str]:
    """The full region name, then its first city when the name is composite."""
    candidates = [region_name]
    for sep in (" - ", "-"):
        if sep in region_name:
            first = region_name.split(sep)[0].strip()
            if first and first not in candidates:
                candidates.append(first)
            break
    return candidates


def find_seat(region_name: str | None, rows: list[dict]) -> dict | None:
    if not region_name:
        return None
    by_name = {_norm(r["municipality_name"]): r for r in rows}
    for name in seat_candidates(region_name):
        key = _norm(name)
        key = _SEAT_ALIASES.get(key, key)
        if key in by_name:
            return by_name[key]
    return None


def _norm(name: str) -> str:
    """Compare names without accents, case or apostrophes: IBGE writes
    "Juíz de Fora", "Santana do Livramento" and "Mirassol D'oeste" for the
    seats Juiz de Fora, Sant'Ana do Livramento and Mirassol d'Oeste."""
    plain = unicodedata.normalize("NFKD", name)
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    return " ".join(plain.casefold().replace("'", "").replace("’", "").split())


def _km(a: dict, b: dict) -> float | None:
    coords = (
        a.get("centroid_lng"),
        a.get("centroid_lat"),
        b.get("centroid_lng"),
        b.get("centroid_lat"),
    )
    if any(c is None for c in coords):
        return None
    return round(haversine_km(*(float(c) for c in coords)), 1)


def _city(self_row: dict, seat: dict) -> dict:
    return {
        "ibge_code": str(seat["ibge_code"]),
        "name": seat["municipality_name"],
        "km": _km(self_row, seat),
    }


def reference_city(self_row: dict, region_rows: list[dict]) -> dict | None:
    """`region_rows`: every municipality of the same intermediate region."""
    code = str(self_row["ibge_code"])
    immediate = [
        r
        for r in region_rows
        if r.get("immediate_region_code") == self_row.get("immediate_region_code")
    ]
    for seat in (
        find_seat(self_row.get("immediate_region"), immediate),
        find_seat(self_row.get("intermediate_region"), region_rows),
    ):
        if seat is not None and str(seat["ibge_code"]) != code:
            return _city(self_row, seat)
    return None


def capital_of(self_row: dict, capital_row: dict | None) -> dict | None:
    if capital_row is None or str(capital_row["ibge_code"]) == str(self_row["ibge_code"]):
        return None
    return _city(self_row, capital_row)
