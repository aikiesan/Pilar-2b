"""Biomass Monitor map: parameter rules and class breaks, no database."""

import pytest

from app.services import monitor_service as svc
from app.services.monitor_service import MonitorError

REL = {"release_id": 2, "label": "SYNTHETIC B", "is_current": True}


@pytest.fixture(autouse=True)
def _interim_release(monkeypatch):
    """These tests cover a release without the bbp Monitor tables (the interim answers)."""
    monkeypatch.setattr(svc, "_published", lambda cur, rel, table: False)


def test_quantile_breaks_ignore_zero_and_null():
    values = [None, 0.0, 0.0] + [float(v) for v in range(1, 101)]
    breaks = svc._quantile_breaks(values)
    assert len(breaks) == 4
    assert breaks == sorted(breaks)
    assert breaks[0] > 1 and breaks[-1] < 100


def test_quantile_breaks_need_enough_values():
    assert svc._quantile_breaks([None, 0.0, 3.0, 4.0]) is None


@pytest.mark.parametrize(
    "kw,code",
    [
        ({"crop": None}, "bad_param"),
        ({"crop": "beans"}, "unknown_crop"),
        ({"metric": "methane"}, "bad_param"),
        ({"source": "blend"}, "bad_param"),
        ({"level": "brazil"}, "bad_param"),
        ({"year": "last"}, "bad_param"),
        ({"source": "ratio", "metric": "production"}, "bad_param"),
        ({"metric": "residue"}, "not_in_release"),
        ({"metric": "production", "level": "uf"}, "not_in_release"),
    ],
)
def test_map_rejects(monkeypatch, kw, code):
    monkeypatch.setattr(svc, "resolve_release", lambda cur, r: REL)
    args = {
        "crop": "soybean",
        "metric": "area",
        "source": "pam",
        "year": None,
        "level": "municipality",
        **kw,
    }
    with pytest.raises(MonitorError) as e:
        svc.get_map(None, None, **args)
    assert e.value.code == code


def test_geometry_level_must_be_mappable(monkeypatch):
    monkeypatch.setattr(svc, "resolve_release", lambda cur, r: REL)
    with pytest.raises(MonitorError) as e:
        svc.get_geometry(None, None, "brazil")
    assert e.value.code == "bad_param"


@pytest.mark.parametrize(
    "level,kind",
    [("rgint", "point"), ("uf", "point"), ("municipality", "centroid")],
)
def test_geometry_point_kind_is_municipality_only(monkeypatch, level, kind):
    monkeypatch.setattr(svc, "resolve_release", lambda cur, r: REL)
    with pytest.raises(MonitorError) as e:
        svc.get_geometry(None, None, level, kind)
    assert e.value.code == "bad_param"


def _map(monkeypatch, cur, **kw):
    monkeypatch.setattr(svc, "resolve_release", lambda c, r: REL)
    monkeypatch.setattr(svc, "_preliminary_years", lambda c, rel: [])
    monkeypatch.setattr(svc, "_map_codes", lambda c, rel, level: ["1", "2", "3"])
    args = {
        "crop": "soybean",
        "metric": "area",
        "source": "mapbiomas",
        "year": "2024",
        "level": "municipality",
        **kw,
    }
    return svc.get_map(
        cur, None, args["crop"], args["metric"], args["source"], args["year"], args["level"]
    )


class Cur:
    """Answers each execute() with the next canned result and keeps the SQL."""

    def __init__(self, *results):
        self.results, self.sql = list(results), []

    def execute(self, sql, params=None):
        self.sql.append(sql)
        self._rows = self.results.pop(0)

    def fetchall(self):
        return self._rows

    def fetchone(self):
        return self._rows[0] if self._rows else None


@pytest.mark.parametrize(
    "metric,source,rule",
    [
        ("production", "mapbiomas", "obs_area_x_dec_yield"),
        ("area", "mapbiomas", "mapbiomas_zonal_sum"),
        ("area", "ratio", "obs_over_dec"),
    ],
)
def test_crop_without_class_says_no_class(monkeypatch, metric, source, rule):
    out = _map(monkeypatch, Cur([]), crop="corn_1st", metric=metric, source=source)
    assert (out["rule"], out["unavailable"]) == (rule, "no_class")
    assert out["counts"]["with_value"] == 0


def test_with_value_counts_positive_units(monkeypatch):
    rows = [{"code": "1", "value": 0.0}, {"code": "2", "value": 5.0}]
    out = _map(monkeypatch, Cur([{"x": 1}], rows))
    # The 0 stays a 0 (its own legend swatch); it is just not counted.
    assert out["values"] == {"1": 0.0, "2": 5.0, "3": None}
    assert out["counts"] == {"with_value": 1, "total": 3}


def test_ratio_zero_is_a_value(monkeypatch):
    out = _map(
        monkeypatch, Cur([{"x": 1}], [{"code": "1", "value": 0.0}]), source="ratio", level="uf"
    )
    assert out["values"]["1"] == 0.0
    assert out["counts"]["with_value"] == 1


def test_default_year_is_the_source_s_latest(monkeypatch):
    # PAM goes to 2025; the second-crop raster, and so a_obs_ha, stops at 2024.
    cur = Cur([{"x": 1}], [{"year": 2023}, {"year": 2024}], [])
    out = _map(monkeypatch, cur, crop="corn_2nd", year=None)
    assert "a_obs_ha IS NOT NULL ORDER BY 1" in cur.sql[1]
    assert out["year"] == 2024
