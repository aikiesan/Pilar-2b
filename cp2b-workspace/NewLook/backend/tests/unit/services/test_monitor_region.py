"""The five regions of Brazil: their states, their maps, yearly totals and crops, no database."""

import statistics

import pytest

from app.services import feedstock_map as fm
from app.services import monitor_service as svc
from app.services.monitor_service import MonitorError
from app.services.monitor_state import REGIONS, narrow_to_region, region_ufs
from app.services.profile_place import CAPITAL_BY_UF
from tests.unit.services.test_monitor_bbp_tables import NEW_TABLES, REL, SqlCur, _ca

NE = {f"29{n:05d}": float(n) for n in range(1, 11)}
SE_STATE = {f"28{n:05d}": float(n * 10) for n in range(1, 4)}
SP = {f"35{n:05d}": float(n * 1000) for n in range(1, 11)}


@pytest.fixture(autouse=True)
def _release(monkeypatch):
    monkeypatch.setattr(svc, "resolve_release", lambda cur, r: REL)
    monkeypatch.setattr(svc, "_preliminary_years", lambda cur, rel: [2025])


def _map(**over):
    return {
        "level": "municipality",
        "values": {**NE, **SE_STATE, "2800009": None, "2800010": 0.0, **SP},
        "counts": {"with_value": 23, "total": 25},
        "breaks": [1.0, 2.0, 3.0, 4.0],
        "classing": "quantile",
        "breaks_source": "bbp",
        **over,
    }


def test_the_five_regions_hold_every_state_once():
    assert list(REGIONS) == ["norte", "nordeste", "centro-oeste", "sudeste", "sul"]
    held = [uf for region in REGIONS for uf in region_ufs(region)]
    assert sorted(held) == sorted(CAPITAL_BY_UF)
    assert region_ufs("sul") == ["PR", "RS", "SC"]
    assert region_ufs("sudeste") == ["ES", "MG", "RJ", "SP"]


@pytest.mark.parametrize("region", ["", "NE", "leste", None, "2"])
def test_what_is_not_a_region_has_no_states(region):
    assert region_ufs(region) is None


def test_a_region_map_keeps_its_states_with_classes_of_its_own():
    out = narrow_to_region(_map(), "nordeste")
    assert set(out["values"]) == {*NE, *SE_STATE, "2800009", "2800010"}
    assert (out["values"]["2800009"], out["values"]["2800010"]) == (None, 0.0)
    assert out["counts"] == {"with_value": 13, "total": 15}
    assert out["breaks"] == statistics.quantiles(
        [*NE.values(), *SE_STATE.values()], n=5, method="inclusive"
    )
    assert (out["region"], out["breaks_source"]) == ("nordeste", "api_region")
    assert "uf" not in out


ROWS = [
    {"year": 2023, "uf": "PR", "value_ref": 10.0},
    {"year": 2023, "uf": "SC", "value_ref": 2.5},
    {"year": 2024, "uf": "PR", "value_ref": 7.0},
    {"year": 2025, "uf": "RS", "value_ref": 1.0},
    {"year": 2024, "uf": "SP", "value_ref": 999.0},
]


def _uf_rows(sql, params):
    """biomass_by_unit at state scale, answering only for the states asked."""
    units = next(p for p in params if isinstance(p, list))
    assert "uf" in params
    years: dict[int, float] = {}
    for r in ROWS:
        if r["uf"] in units:
            years[r["year"]] = years.get(r["year"], 0.0) + r["value_ref"]
    return [
        {
            "year": y,
            "value_ref": v,
            "value_min": None,
            "value_max": None,
            "rule": "pam_declared",
            "aggregation": "sum_of_municipal",
            "residue_basis": None,
        }
        for y, v in sorted(years.items())
    ]


def test_a_region_total_is_the_sum_of_its_states():
    cur = SqlCur(NEW_TABLES, biomass_by_unit=_uf_rows, crop_area=_ca([]))
    out = svc.get_timeseries(cur, None, "soybean", "region", "sul", "area", None, None)
    pam = next(s for s in out["series"] if s["source"] == "pam")
    assert [(p["year"], p["value"], p["preliminary"]) for p in pam["points"]] == [
        (2023, 12.5, False),
        (2024, 7.0, False),
        (2025, 1.0, True),
    ]
    assert pam["aggregation"] == "sum_of_municipal"
    assert (out["level"], out["code"], out["spatial_unit"]) == ("region", "sul", "region")


def test_a_region_has_no_ratio_and_no_range():
    cur = SqlCur(NEW_TABLES, biomass_by_unit=_uf_rows, crop_area=_ca([]))
    out = svc.get_timeseries(cur, None, "soybean", "region", "sul", "area", None, None)
    assert out["ratio"] is None
    assert not cur.read("unit_ratios")
    assert all(p["min"] is None and p["max"] is None for s in out["series"] for p in s["points"])


def test_an_unknown_region_is_said():
    with pytest.raises(MonitorError) as e:
        svc.get_timeseries(SqlCur(NEW_TABLES), None, "soybean", "region", "leste", "area", "", "")
    assert (e.value.status, e.value.code) == (404, "unknown_area")


def test_a_release_without_the_table_has_no_region_totals():
    with pytest.raises(MonitorError) as e:
        svc.get_timeseries(SqlCur(), None, "soybean", "region", "sul", "area", None, None)
    assert (e.value.status, e.value.code) == (404, "not_in_release")


def test_the_region_level_is_for_totals_only():
    for ask in (
        lambda: svc.get_areas(SqlCur(), None, "region", None, None),
        lambda: svc.get_map(SqlCur(), None, "soybean", "area", "pam", None, "region"),
    ):
        with pytest.raises(MonitorError) as e:
            ask()
        assert (e.value.status, e.value.code) == (400, "bad_param")


def test_a_feedstock_series_of_a_region_is_the_prefix_of_its_codes(monkeypatch):
    asked = []
    monkeypatch.setattr(fm, "_years", lambda *a: [{"year": 2024, "preliminary": False}])
    monkeypatch.setattr(fm, "_sums", lambda cur, s, v, prefix: asked.append(prefix) or [])
    out = fm.get_feedstock_series(None, "bovino", "region", "centro-oeste")
    assert asked == ["5"]
    assert (out["level"], out["code"]) == ("region", "centro-oeste")
    assert out["aggregation"] == "sum_of_municipal"


def test_a_feedstock_series_refuses_an_unknown_region():
    with pytest.raises(fm.FeedstockError) as e:
        fm.get_feedstock_series(None, "bovino", "region", "leste")
    assert (e.value.status, e.value.code) == (400, "bad_param")


# What the place grows: which crops have a value there, and how much in the last final year.
PLACE_ROWS = [
    {"crop": "soybean", "first": 1985, "last": 2025, "area_ha": 500.0}
    | {"pam_first": 1985, "pam_last": 2025, "mapbiomas_first": 1999, "mapbiomas_last": 2024},
    {"crop": "rice", "first": 1990, "last": 1999, "area_ha": None}
    | {"pam_first": 1990, "pam_last": 1999, "mapbiomas_first": None, "mapbiomas_last": None},
]


def test_place_crops_name_every_crop_and_leave_the_absent_ones_empty():
    cur = SqlCur(NEW_TABLES, biomass_by_unit=PLACE_ROWS)
    out = svc.get_place_crops(cur, None, ["PR", "SC", "RS"])
    by = {c["code"]: c for c in out["crops"]}
    assert set(by) == set(svc.CROPS)
    assert by["soybean"] == {
        "code": "soybean",
        "years": [1985, 2025],
        "sources": {"pam": [1985, 2025], "mapbiomas": [1999, 2024]},
        "area_ha": 500.0,
    }
    assert by["rice"] == {
        "code": "rice",
        "years": [1990, 1999],
        "sources": {"pam": [1990, 1999], "mapbiomas": None},
        "area_ha": None,
    }
    assert by["cotton"] == {
        "code": "cotton",
        "years": None,
        "sources": {"pam": None, "mapbiomas": None},
        "area_ha": None,
    }
    assert out["year"] == 2024
    assert ["PR", "SC", "RS"] in cur.params("biomass_by_unit")


def test_place_crops_need_the_table():
    with pytest.raises(MonitorError) as e:
        svc.get_place_crops(SqlCur(), None, ["PR"])
    assert (e.value.status, e.value.code) == (404, "not_in_release")
