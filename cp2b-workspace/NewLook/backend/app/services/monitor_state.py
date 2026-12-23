"""One state of a Monitor municipality map, with classes of its own.

/monitor/map and /monitor/feedstock-map answer for the whole country, and their
classes are quintiles of the whole country. On a map of one state that puts
most municipalities in one or two colours. `?uf=` narrows a finished answer to
that state and cuts the quintiles again over it. Without `uf` nothing here
runs, so the national answer stays as it is.
"""

from __future__ import annotations

from app.services.monitor_service import _quantile_breaks
from app.services.profile_place import CAPITAL_BY_UF


def state_code(uf: str) -> str | None:
    """'SP' or 'sp' -> '35', the two digits every IBGE code in the state starts with."""
    capital = CAPITAL_BY_UF.get(uf.upper())
    return capital[:2] if capital else None


def narrow_to_state(payload: dict, uf: str) -> dict:
    """The map `payload` of one state, as a new dict; `payload` is not changed.

    The ratio keeps its fixed classes, which mean the same everywhere, and
    counts every value; the others count the positive ones, as the national
    answer does.
    """
    code = state_code(uf)
    values = {k: v for k, v in payload["values"].items() if k.startswith(code)}
    fixed = payload["classing"] == "fixed"
    with_value = sum(1 for v in values.values() if v is not None and (fixed or v > 0))
    out = {
        **payload,
        "uf": uf.upper(),
        "values": values,
        "counts": {"with_value": with_value, "total": len(values)},
    }
    if not fixed:
        out["breaks"] = _quantile_breaks(list(values.values()))
        out["breaks_source"] = "api_state"
    return out
