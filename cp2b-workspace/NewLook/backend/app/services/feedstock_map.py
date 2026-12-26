"""Biomass Monitor feedstock map: PPM herds and aquaculture, SNIS urban waste.

Contract: docs/monitor/api-contract.md, `GET /feedstock-map`. One variable,
one year, every municipality, in the shape of `/map`: values by 7-digit IBGE
code, the unit, the source and national class breaks cut on positive values.
`GET /feedstock-timeseries` is the same variable over its years, for one
municipality or summed over a state, a region or the country.

Reads `public.municipality_timeseries` and nothing else, read-only. Values are
passed through as the ingest stored them: raw IBGE and SNIS numbers in their
own unit, no biogas conversion. The ingest writes SIDRA "-" as 0 and drops
"..", "..." and "X" (and SNIS non-answers) instead of writing them, so a
municipality with no row is `null`, never 0. The table does not keep "X"
apart from "..", so no "suppressed" flag can be served from it.
"""

from __future__ import annotations

import statistics

from app.services.profile_place import CAPITAL_BY_UF
from app.services.regions import REGIONS

# variable -> source_id in municipality_timeseries. Anything else is 400.
# Subset herds (suino_matrizes, galinaceos_galinhas) and animal products
# (leite, ovos, mel) are left out on purpose: the bar shows totals only.
VARIABLES: dict[str, str] = {
    "bovino": "ibge_ppm",
    "bubalino": "ibge_ppm",
    "caprino": "ibge_ppm",
    "ovino": "ibge_ppm",
    "equino": "ibge_ppm",
    "suino_total": "ibge_ppm",
    "galinaceos_total": "ibge_ppm",
    "codornas": "ibge_ppm",
    "aquicultura_peixes": "ibge_ppm",
    "aquicultura_camarao": "ibge_ppm",
    "aquicultura_moluscos": "ibge_ppm",
    "esgoto_coletado": "snis",
    "esgoto_tratado": "snis",
    "rdo_rpu_coletado": "snis",
}

SOURCE_LABELS: dict[str, str] = {"ibge_ppm": "IBGE PPM", "snis": "SNIS"}


class FeedstockError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def _years(cur, source: str, variable: str) -> list[dict]:
    """[{year, preliminary}] the table holds for this variable, ascending."""
    cur.execute(
        "SELECT year::int AS year, bool_or(quality = 'preliminary') AS preliminary "
        "FROM municipality_timeseries WHERE source_id = %s AND variable = %s "
        "GROUP BY year ORDER BY year",
        (source, variable),
    )
    return [dict(r) for r in cur.fetchall()]


def _rows(cur, source: str, variable: str, year: int) -> list[dict]:
    cur.execute(
        "SELECT ibge_code, value, unit FROM municipality_timeseries "
        "WHERE source_id = %s AND variable = %s AND year = %s",
        (source, variable, year),
    )
    return [dict(r) for r in cur.fetchall()]


def _codes(cur) -> list[str]:
    """Every municipality's 7-digit IBGE code, the keys of `values`."""
    cur.execute("SELECT ibge_code FROM municipalities ORDER BY ibge_code")
    return [str(r["ibge_code"]) for r in cur.fetchall()]


def _exists(cur, code: str) -> bool:
    """Whether this is a municipality's 7-digit IBGE code."""
    cur.execute("SELECT 1 FROM municipalities WHERE ibge_code = %s", (code,))
    return cur.fetchone() is not None


def _quantile_breaks(values: list) -> list[float] | None:
    """Four inner edges of five quantile classes over the positive values.

    The rule `/map` uses: zeros and nulls are left out (they get their own
    legend swatches), and fewer than five positive values give no breaks.
    """
    pos = sorted(v for v in values if v is not None and v > 0)
    if len(pos) < 5:
        return None
    return statistics.quantiles(pos, n=5, method="inclusive")


def _parse_year(year: str | None) -> int | None:
    if year in (None, ""):
        return None
    text = str(year)
    if not (text.isascii() and text.isdigit()):
        raise FeedstockError(400, "bad_param", "year must be a year, like 2023")
    return int(text)


def get_feedstock_map(cur, variable: str | None, year: str | None) -> dict:
    if variable not in VARIABLES:
        raise FeedstockError(
            400, "bad_param", f"variable must be one of {', '.join(sorted(VARIABLES))}"
        )
    asked = _parse_year(year)
    source = VARIABLES[variable]

    years = _years(cur, source, variable)
    if not years:
        raise FeedstockError(404, "not_in_release", f"no {source} rows for {variable}")
    prelim = {y["year"]: bool(y["preliminary"]) for y in years}
    if asked is None:
        final = [y for y, p in prelim.items() if not p]
        y = (final or list(prelim))[-1]
    elif asked in prelim:
        y = asked
    else:
        raise FeedstockError(
            400, "bad_param", f"year must be one of {', '.join(str(y) for y in prelim)}"
        )

    rows = _rows(cur, source, variable, y)
    units = {r["unit"] for r in rows}
    if len(units) > 1:
        # Never convert: a slice in two units has no honest single answer.
        raise FeedstockError(
            500, "mixed_units", f"{variable} {y} is stored in {', '.join(sorted(units))}"
        )
    found = {str(r["ibge_code"]): r["value"] for r in rows}
    values = {code: found.get(code) for code in _codes(cur)}
    vals = list(values.values())
    return {
        "variable": variable,
        "source": source,
        "source_label": SOURCE_LABELS[source],
        "year": y,
        "years": list(prelim),
        "level": "municipality",
        "unit": units.pop() if units else None,
        "rule": "as_reported",
        "spatial_unit": "municipality",
        "preliminary": prelim[y],
        "values": values,
        "counts": {"with_value": sum(v is not None and v > 0 for v in vals), "total": len(vals)},
        "breaks": _quantile_breaks(vals),
        "classing": "quantile",
        "breaks_source": "api_interim",
    }


def _sums(cur, source: str, variable: str, prefix: str) -> list[dict]:
    """One row a year over the municipalities whose code starts with `prefix` ('' is all)."""
    cur.execute(
        "SELECT year::int AS year, sum(value)::float8 AS value, "
        "count(*) FILTER (WHERE value > 0) AS with_value, count(value) AS reported, "
        "array_agg(DISTINCT unit) AS units "
        "FROM municipality_timeseries "
        "WHERE source_id = %s AND variable = %s AND ibge_code LIKE %s "
        "GROUP BY year ORDER BY year",
        (source, variable, f"{prefix}%"),
    )
    return [dict(r) for r in cur.fetchall()]


def _series_prefix(level: str | None, code: str | None) -> str:
    """The digits the scope's codes start with. Digits only: LIKE gets no wildcard from outside."""
    if level == "brazil" and code == "BR":
        return ""
    if level == "uf" and code in CAPITAL_BY_UF:
        return CAPITAL_BY_UF[code][:2]
    if level == "region" and code in REGIONS:
        return REGIONS[code]
    if level == "municipality" and code and len(code) == 7 and code.isascii() and code.isdigit():
        return code
    raise FeedstockError(
        400,
        "bad_param",
        "level must be brazil (BR), region (like sul), uf (like SP) or municipality (7 digits)",
    )


def get_feedstock_series(cur, variable: str | None, level: str | None, code: str | None) -> dict:
    """The variable's every year: one place's values, summed above the municipality.

    A year in which no municipality of the scope has a row is `null`, never 0.
    `reported` says how many had a number, zero included, and `with_value` how many a
    positive one: SNIS answers vary from year to year.
    """
    if variable not in VARIABLES:
        raise FeedstockError(
            400, "bad_param", f"variable must be one of {', '.join(sorted(VARIABLES))}"
        )
    code = code.upper() if code and level != "region" else code
    prefix = _series_prefix(level, code)
    source = VARIABLES[variable]
    if level == "municipality" and not _exists(cur, code):
        raise FeedstockError(404, "unknown_area", f"no municipality {code}")
    years = _years(cur, source, variable)
    if not years:
        raise FeedstockError(404, "not_in_release", f"no {source} rows for {variable}")

    found = {r["year"]: r for r in _sums(cur, source, variable, prefix)}
    units = {u for r in found.values() for u in r["units"]}
    if len(units) > 1:
        raise FeedstockError(
            500, "mixed_units", f"{variable} is stored in {', '.join(sorted(units))}"
        )
    return {
        "variable": variable,
        "source": source,
        "source_label": SOURCE_LABELS[source],
        "level": level,
        "code": code,
        "unit": units.pop() if units else None,
        "rule": "as_reported",
        "aggregation": "none" if level == "municipality" else "sum_of_municipal",
        "points": [
            {
                "year": y["year"],
                "value": found[y["year"]]["value"] if y["year"] in found else None,
                "with_value": found[y["year"]]["with_value"] if y["year"] in found else 0,
                "reported": found[y["year"]]["reported"] if y["year"] in found else 0,
                "preliminary": bool(y["preliminary"]),
            }
            for y in years
        ],
    }
