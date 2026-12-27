"""One state or one region of a Monitor municipality map, with classes of its own.

/monitor/map and /monitor/feedstock-map answer for the whole country, and their
classes are quintiles of the whole country. On a map of one state that puts
most municipalities in one or two colours. `?uf=` narrows a finished answer to
that state, `?region=` to that region's states, and cuts the quintiles again
over it. Without them nothing here runs, so the national answer stays as it is.
"""

from __future__ import annotations

from typing import Callable

from app.services.monitor_service import _quantile_breaks
from app.services.profile_place import CAPITAL_BY_UF
from app.services.regions import REGIONS, region_ufs

__all__ = ["REGIONS", "narrow_to_region", "narrow_to_state", "place_filter", "region_ufs"]


def state_code(uf: str) -> str | None:
    """'SP' or 'sp' -> '35', the two digits every IBGE code in the state starts with."""
    capital = CAPITAL_BY_UF.get(uf.upper())
    return capital[:2] if capital else None


def _narrow(payload: dict, prefix: str, place: dict, breaks_source: str) -> dict:
    """The map `payload` of the codes that start with `prefix`, as a new dict.

    The ratio keeps its fixed classes, which mean the same everywhere, and
    counts every value; the others count the positive ones, as the national
    answer does.
    """
    values = {k: v for k, v in payload["values"].items() if k.startswith(prefix)}
    fixed = payload["classing"] == "fixed"
    with_value = sum(1 for v in values.values() if v is not None and (fixed or v > 0))
    out = {
        **payload,
        **place,
        "values": values,
        "counts": {"with_value": with_value, "total": len(values)},
    }
    if not fixed:
        out["breaks"] = _quantile_breaks(list(values.values()))
        out["breaks_source"] = breaks_source
    return out


def narrow_to_state(payload: dict, uf: str) -> dict:
    """The map `payload` of one state; `payload` is not changed."""
    return _narrow(payload, state_code(uf), {"uf": uf.upper()}, "api_state")


def narrow_to_region(payload: dict, region: str) -> dict:
    """The map `payload` of one region's states; `payload` is not changed."""
    return _narrow(payload, REGIONS[region], {"region": region}, "api_region")


def place_filter(
    uf: str | None, region: str | None
) -> tuple[dict[str, str], Callable[[dict], dict]] | str:
    """(the place for the cache key, how to narrow to it) of `?uf=` and `?region=`.

    A string is why they were refused. Neither gives an empty key and the answer as it is.
    """
    if uf and region:
        return "give uf or region, not both"
    if uf:
        if state_code(uf) is None:
            return "uf must be a state, like SP"
        return {"uf": uf.upper()}, lambda national: narrow_to_state(national, uf)
    if region:
        if region not in REGIONS:
            return f"region must be one of {', '.join(REGIONS)}"
        return {"region": region}, lambda national: narrow_to_region(national, region)
    return {}, lambda national: national
