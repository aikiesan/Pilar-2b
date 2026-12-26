"""Brazil's five regions, by the name the map's address uses.

IBGE's state codes are grouped by region: the first digit of a state's code,
and so of every municipality's, is its region's.
"""

from __future__ import annotations

from app.services.profile_place import CAPITAL_BY_UF

REGIONS: dict[str, str] = {
    "norte": "1",
    "nordeste": "2",
    "centro-oeste": "5",
    "sudeste": "3",
    "sul": "4",
}


def region_ufs(region: str | None) -> list[str] | None:
    """'sul' -> ['PR', 'RS', 'SC']; None for what is not a region."""
    digit = REGIONS.get(region or "")
    if digit is None:
        return None
    return sorted(uf for uf, capital in CAPITAL_BY_UF.items() if capital.startswith(digit))
