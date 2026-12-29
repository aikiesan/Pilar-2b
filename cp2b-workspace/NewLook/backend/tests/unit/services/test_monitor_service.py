"""Biomass Monitor service: shaping that needs no database.

What matters here is the contract, not the arithmetic (there is none): a
missing value stays null, an unavailable source says why, and the CSV holds
exactly the rows the JSON holds.
"""

import inspect
from datetime import datetime, timezone

import pytest

from app.services import monitor_service as svc
from app.services.monitor_service import MonitorError

REL = {
    "release_id": 2,
    "version": "0.1.0",
    "label": "SYNTHETIC B",
    "git_commit": "abc1234",
    "year_start": 2008,
    "year_end": 2025,
    "loaded_at": datetime(2026, 12, 7, 23, 0, tzinfo=timezone.utc),
    "is_current": True,
    "manifest": None,
}
OLD = {**REL, "release_id": 1, "is_current": False}


@pytest.fixture(autouse=True)
def _interim_release(monkeypatch):
    """These tests cover a release without the bbp Monitor tables (the interim answers)."""
    monkeypatch.setattr(svc, "_published", lambda cur, rel, table: False)


class FakeCursor:
    """Answers each execute() with the next canned result."""

    def __init__(self, *results):
        self.results = list(results)

    def execute(self, sql, params=None):
        self._rows = self.results.pop(0)

    def fetchall(self):
        return self._rows

    def fetchone(self):
        return self._rows[0] if self._rows else None


def test_resolve_release_defaults_to_current():
    assert svc.resolve_release(FakeCursor([OLD, REL]), None)["release_id"] == 2


@pytest.mark.parametrize(
    "arg,code,status",
    [("x", "bad_param", 400), ("9", "unknown_release", 404)],
)
def test_resolve_release_errors(arg, code, status):
    with pytest.raises(MonitorError) as e:
        svc.resolve_release(FakeCursor([REL]), arg)
    assert (e.value.code, e.value.status) == (code, status)


def test_old_release_without_all_view_is_not_in_release():
    with pytest.raises(MonitorError) as e:
        svc._view(FakeCursor([{"v": None}]), OLD, "crop_area")
    assert e.value.code == "not_in_release"


def test_old_release_reads_all_view_with_filter():
    frm, params = svc._from(FakeCursor([{"v": "bbp.v_crop_area_all"}]), OLD, "crop_area")
    assert frm == "FROM bbp.v_crop_area_all t WHERE release_id = %s"
    assert params == [1]


def test_fold_ignores_case_and_accents():
    assert svc._fold("São Paulo") == svc._fold("sao paulo")


def test_points_keep_zero_and_drop_null():
    rows = [{"year": 2024, "v": 0.0}, {"year": 2025, "v": None}]
    assert [p["value"] for p in svc._points(rows, "v", {2025}, True)] == [0.0]


def test_coverage_notes(monkeypatch):
    full = dict.fromkeys(svc._SPAN_COLUMNS, [2018, 2025])
    spans = {"corn_1st": {**full, "mapbiomas_area": None}, "corn_2nd": full, "cotton": full}
    monkeypatch.setattr(svc, "resolve_release", lambda cur, r: REL)
    monkeypatch.setattr(svc, "_spans", lambda cur, rel: spans)
    cells = {(c["crop"], c["source_key"]): c for c in svc.get_coverage(None, None)["cells"]}
    assert cells[("corn_1st", "mapbiomas_area")]["note_key"] == "no_class"
    assert cells[("corn_1st", "mapbiomas_area")]["available"] is False
    assert cells[("corn_2nd", "mapbiomas_area")]["note_key"] == "ends_2024_second_crop_raster"
    # Cotton sums the second-crop raster too, so its MapBiomas series also ends in 2024.
    assert cells[("cotton", "mapbiomas_area")]["note_key"] == "ends_2024_second_crop_raster"
    assert cells[("cotton", "residue")]["note_key"] == "no_residue_ratio"
    assert cells[("corn_2nd", "residue")]["note_key"] == "not_in_release"
    assert not any(c["modelled"] for c in cells.values())


def test_checks_from_manifest(monkeypatch):
    manifest = {
        "checks": {
            "reconcile": {"passed": 3, "warnings": ["w1", "w2"], "failed": []},
            "ingest": {"passed": 2, "warnings": [], "failed": ["f1"]},
        },
        "inputs": {"raw/pam.csv": {"sha256": "aa", "bytes": 10}},
    }
    monkeypatch.setattr(svc, "resolve_release", lambda cur, r: REL)
    out = svc.get_checks(FakeCursor([{"manifest": manifest}]), None)
    assert [s["stage"] for s in out["stages"]] == ["ingest", "reconcile"]
    assert out["stages"][1] == {
        "stage": "reconcile",
        "group": "reconcile",
        "pass": 3,
        "warn": 2,
        "error": 0,
    }
    assert {"stage": "ingest", "name": "f1", "severity": "error", "detail": None} in out["findings"]
    assert out["release"]["loaded_at"] == "2026-12-07T23:00:00Z"
    assert out["release"]["inputs"] == [{"path": "raw/pam.csv", "sha256": "aa", "bytes": 10}]


@pytest.mark.parametrize(
    "kw,code",
    [
        ({"crop": None}, "bad_param"),
        ({"crop": "beans"}, "unknown_crop"),
        ({"level": "country"}, "bad_param"),
        ({"metric": "methane"}, "bad_param"),
        ({"year_from": "2020", "year_to": "2019"}, "bad_param"),
        ({"year_from": "twenty"}, "bad_param"),
    ],
)
def test_timeseries_rejects_bad_params(monkeypatch, kw, code):
    monkeypatch.setattr(svc, "resolve_release", lambda cur, r: REL)
    args = {
        "crop": "soybean",
        "level": "uf",
        "code": "SP",
        "metric": "area",
        "year_from": None,
        "year_to": None,
        **kw,
    }
    with pytest.raises(MonitorError) as e:
        svc.get_timeseries(None, None, **args)
    assert e.value.code == code


def test_methane_is_never_selected():
    src = inspect.getsource(svc)
    assert not any(col in src for col in ("n1_ref", "n1_min", "n1_max"))


def test_timeseries_csv_matches_json_rows():
    pt = {"year": 2024, "value": 1.5, "min": None, "max": None, "preliminary": False, "flag": None}
    payload = {
        "release_id": 2,
        "crop": "soybean",
        "level": "municipality",
        "code": "3500007",
        "metric": "area",
        "unit": "ha",
        "spatial_unit": "municipality",
        "series": [
            {"source": "mapbiomas", "rule": "mapbiomas_zonal_sum", "points": [pt]},
            {
                "source": "pam",
                "rule": "pam_declared",
                "points": [
                    {**pt, "preliminary": True},
                    {**pt, "year": 2023, "value": None, "flag": "no_record"},
                ],
            },
        ],
        "harvested": {"source": "pam", "rule": "pam_declared", "points": [pt]},
        "ratio": {
            "unit": "1",
            "rule": "obs_over_dec",
            "points": [{"year": 2024, "value": 0.9, "preliminary": False}],
        },
    }
    lines = svc.timeseries_csv(payload).strip().split("\n")
    assert lines[0] == ",".join(svc.TIMESERIES_CSV)
    assert len(lines) == 6
    # v0.5 appends aggregation and residue_basis, empty where the series has none.
    assert lines[2].endswith(",2024,1.5,,,true,,,")
    # A year IBGE has no record of: an empty value and its flag.
    assert lines[3].endswith(",2023,,,,false,no_record,,")
    assert ",area_harvested,pam," in lines[4]
    assert ",ratio,,obs_over_dec,municipality,1,2024,0.9," in lines[5]


def test_view_refuses_a_table_outside_the_list():
    with pytest.raises(ValueError):
        svc._view(FakeCursor(), REL, "crop_area; DROP TABLE x")


def test_points_pass_sidra_flags_through():
    rows = [
        {"year": 2023, "v": 0.0, "f": "zero"},
        {"year": 2024, "v": 5.0, "f": "ok"},
        {"year": 2025, "v": 6.0, "f": "no_record"},
    ]
    assert [p["flag"] for p in svc._points(rows, "v", set(), True, "f")] == ["zero", "ok", None]
    # Without a flag column (MapBiomas, upper scales) the flag stays null.
    assert [p["flag"] for p in svc._points(rows, "v", set(), True)] == [None, None, None]


def test_points_keep_a_missing_value_with_its_flag():
    rows = [
        {"year": 2019, "v": None, "f": "suppressed"},
        {"year": 2020, "v": None, "f": "not_applicable"},
        {"year": 2021, "v": None, "f": "not_available"},
        {"year": 2022, "v": None, "f": "no_record"},
        # No reason to pass on: these years stay out.
        {"year": 2023, "v": None, "f": None},
        {"year": 2024, "v": None, "f": "ok"},
    ]
    pts = svc._points(rows, "v", set(), True, "f")
    assert [(p["year"], p["value"], p["flag"]) for p in pts] == [
        (2019, None, "suppressed"),
        (2020, None, "not_applicable"),
        (2021, None, "not_available"),
        (2022, None, "no_record"),
    ]
    # MapBiomas has no flag column: a year it does not have is not a point.
    assert svc._points(rows, "v", set(), False) == []


def test_timeseries_reads_the_flags(monkeypatch):
    monkeypatch.setattr(svc, "resolve_release", lambda cur, r: REL)
    monkeypatch.setattr(svc, "_check_area", lambda cur, rel, level, code: code)
    monkeypatch.setattr(svc, "_preliminary_years", lambda cur, rel: [])
    sqls = []

    class Rec(FakeCursor):
        def execute(self, sql, params=None):
            sqls.append(sql)
            super().execute(sql, params)

    rows = [
        {
            "year": 2024,
            "a_obs_ha": 1.0,
            "a_dec_ha": 2.0,
            "a_harv_ha": 2.0,
            "dec_flag": "ok",
            "harv_flag": "suppressed",
            "prod_flag": None,
        }
    ]
    cur = Rec([{"x": 1}], rows, [], [], [])
    out = svc.get_timeseries(cur, None, "soybean", "municipality", "3550308", "area", None, None)
    assert any("dec_flag" in s for s in sqls)
    assert out["series"][1]["points"][0]["flag"] == "ok"
    assert out["harvested"]["points"][0]["flag"] == "suppressed"
