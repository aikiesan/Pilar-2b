"""Biomass Monitor map: parameter rules and class breaks, no database."""

import pytest

from app.services import monitor_service as svc
from app.services.monitor_service import MonitorError

REL = {"release_id": 2, "label": "SYNTHETIC B", "is_current": True}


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
