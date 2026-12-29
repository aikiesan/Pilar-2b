"""Biomass Monitor reading the bbp Monitor tables (bbp PR #7), no database.

`biomass_by_unit`, `map_breaks`, `source_coverage` and `checks` replace the
interim guards when the release has them; a release without them keeps the
interim answers. Residue is PAM only (Lucas, 2026-12-09): MapBiomas residue is
a modelled value and is neither mapped nor charted.
"""

import re
from datetime import datetime, timezone

import pytest

from app.services import monitor_service as svc
from app.services.monitor_service import MonitorError

REL = {
    "release_id": 2,
    "version": "0.1.0",
    "label": "SYNTHETIC B",
    "git_commit": "abc1234",
    "year_start": 2020,
    "year_end": 2025,
    "loaded_at": datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc),
    "is_current": True,
}
OLD = {**REL, "release_id": 1, "is_current": False}
NEW_TABLES = ("biomass_by_unit", "map_breaks", "source_coverage", "checks")


class SqlCur:
    """Answers by SQL text, so the tests do not depend on query order.

    `published` lists the bbp tables whose views exist and hold rows.
    `empty` lists tables whose views exist but hold no rows for the release.
    `answers` maps a substring of the SQL (a view name) to rows, or to a
    function of (sql, params) returning rows. Unmatched queries get [].
    """

    def __init__(self, published=(), empty=(), **answers):
        self.published = set(published) | set(empty)
        self.empty = set(empty)
        self.answers = answers
        self.sql: list[tuple[str, list]] = []

    def execute(self, sql, params=None):
        self.sql.append((sql, list(params or [])))
        if "has_table_privilege" in sql:  # the built outlines: this fake has none
            self._rows = []
            return
        if "to_regclass" in sql:
            name = params[0].removeprefix("bbp.v_").removesuffix("_all")
            self._rows = [{"v": params[0] if name in self.published else None}]
            return
        if sql.startswith("SELECT EXISTS"):
            view = re.search(r"FROM bbp\.v_(\w+?)(?:_all)?\b", sql).group(1)
            self._rows = [{"e": view not in self.empty}]
            return
        for key, rows in self.answers.items():
            if f"bbp.v_{key}" in sql or (key == "release" and "FROM bbp.release" in sql):
                self._rows = rows(sql, params) if callable(rows) else rows
                return
        self._rows = []

    def fetchall(self):
        return self._rows

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def params(self, view):
        """Params of the first data query on a view."""
        return next(
            p for s, p in self.sql if f"bbp.v_{view}" in s and not s.startswith("SELECT EXISTS")
        )

    def read(self, view):
        """The data queries on a view (the probe in _published is left out)."""
        return [
            s for s, _ in self.sql if f"bbp.v_{view}" in s and not s.startswith("SELECT EXISTS")
        ]


def _ca(rows):
    """crop_area: a row for the has-observed probe, `rows` for the value query."""
    return lambda sql, params: [{"x": 1}] if "LIMIT 1" in sql else rows


@pytest.fixture(autouse=True)
def _release(monkeypatch):
    monkeypatch.setattr(svc, "resolve_release", lambda cur, r: REL)
    monkeypatch.setattr(svc, "_check_area", lambda cur, rel, level, code: code)
    monkeypatch.setattr(svc, "_preliminary_years", lambda cur, rel: [2025])
    monkeypatch.setattr(svc, "_map_codes", lambda cur, rel, level: ["A", "B", "C"])


def _bbu(rule="pam_declared", aggregation="none", basis=None, mn=None, mx=None, source="pam"):
    def rows(sql, params):
        return [
            {
                "year": y,
                "code": "A",
                "source": source,
                "value_ref": v,
                "value_min": mn,
                "value_max": mx,
                "rule": rule,
                "aggregation": aggregation,
                "residue_basis": basis,
            }
            for y, v in ((2023, 10.0), (2024, 0.0), (2025, 12.0))
        ]

    return rows


# ---------------------------------------------------------------------------
# Table list and the per-release probe
# ---------------------------------------------------------------------------


def test_new_tables_are_allowed_and_methane_still_is_not_read():
    assert set(NEW_TABLES) <= svc._ALLOWED_TABLES
    assert "n1_municipal" not in svc._ALLOWED_TABLES


def test_published_is_false_without_the_view():
    assert svc._published(SqlCur(), REL, "biomass_by_unit") is False


def test_published_is_true_with_rows_for_the_release():
    assert svc._published(SqlCur(NEW_TABLES), REL, "biomass_by_unit") is True


def test_published_is_false_when_the_view_is_empty():
    class Empty(SqlCur):
        def execute(self, sql, params=None):
            super().execute(sql, params)
            if sql.startswith("SELECT EXISTS"):
                self._rows = [{"e": False}]

    assert svc._published(Empty(NEW_TABLES), REL, "map_breaks") is False


def test_published_reads_the_all_view_for_an_old_release():
    cur = SqlCur(NEW_TABLES)
    assert svc._published(cur, OLD, "checks") is True
    probe, exists = cur.sql
    assert probe[1] == ["bbp.v_checks_all"]
    assert "WHERE release_id = %s" in exists[0] and exists[1] == [1]


def test_published_refuses_a_table_outside_the_list():
    with pytest.raises(ValueError):
        svc._published(SqlCur(), REL, "n1_municipal")


# ---------------------------------------------------------------------------
# /timeseries
# ---------------------------------------------------------------------------


def _ts(cur, crop="soybean", level="municipality", code="3550308", metric="area"):
    return svc.get_timeseries(cur, None, crop, level, code, metric, None, None)


def test_residue_is_the_pam_series_only_with_its_range():
    cur = SqlCur(
        NEW_TABLES,
        crop_area=[{"x": 1}],
        biomass_by_unit=_bbu("production_x_residue_ratio", basis="as_received", mn=1.0, mx=3.0),
    )
    out = _ts(cur, metric="residue")
    assert out["unit"] == "t"
    assert out["ratio"] is None and out["harvested"] is None
    (pam,) = out["series"]
    assert (pam["source"], pam["rule"], pam["aggregation"]) == (
        "pam",
        "production_x_residue_ratio",
        "none",
    )
    assert pam["residue_basis"] == "as_received"
    assert [(p["value"], p["min"], p["max"]) for p in pam["points"]][0] == (10.0, 1.0, 3.0)
    # A zero from bbp is 0; the preliminary year is marked on PAM points.
    assert [p["value"] for p in pam["points"]] == [10.0, 0.0, 12.0]
    assert [p["preliminary"] for p in pam["points"]] == [False, False, True]
    assert all("source = 'pam'" in s for s in cur.read("biomass_by_unit"))


@pytest.mark.parametrize("crop", ["cotton", "rice"])
def test_residue_of_a_crop_without_ratio_says_so(crop):
    out = _ts(SqlCur(NEW_TABLES, crop_area=[{"x": 1}]), crop=crop, metric="residue")
    (pam,) = out["series"]
    assert pam["points"] == []
    assert pam["unavailable"] == "no_residue_ratio"


def test_brazil_totals_read_the_nation_scale():
    cur = SqlCur(
        NEW_TABLES,
        crop_area=[{"x": 1}],
        biomass_by_unit=_bbu(aggregation="sum_of_municipal"),
    )
    out = _ts(cur, level="brazil", code="BR")
    obs, dec = out["series"]
    assert dec["aggregation"] == "sum_of_municipal"
    assert out["ratio"] is None  # bbp has no nation ratio
    params = cur.params("biomass_by_unit")
    assert "nation" in params and "BR" in params


def test_uf_production_is_served():
    cur = SqlCur(
        NEW_TABLES,
        crop_area=[{"x": 1}],
        biomass_by_unit=_bbu("obs_area_x_dec_yield", "sum_of_municipal"),
    )
    out = _ts(cur, level="uf", code="SP", metric="production")
    assert [s["source"] for s in out["series"]] == ["mapbiomas", "pam"]
    assert out["series"][0]["label_key"] == "obs_area_x_yield"


def test_uf_area_takes_the_rule_from_bbp():
    cur = SqlCur(
        NEW_TABLES,
        crop_area=[{"x": 1}],
        biomass_by_unit=_bbu("mapbiomas_zonal_sum", "sum_of_municipal", source="mapbiomas"),
        unit_ratios=[],
    )
    obs = _ts(cur, level="uf", code="SP")["series"][0]
    assert (obs["rule"], obs["aggregation"]) == ("mapbiomas_zonal_sum", "sum_of_municipal")


def test_municipality_production_no_longer_reads_n1():
    pam = [{"year": 2024, "prod_t": 5.0, "dec_flag": None, "harv_flag": None, "prod_flag": "ok"}]
    cur = SqlCur(
        NEW_TABLES,
        crop_area=_ca(pam),
        biomass_by_unit=_bbu("obs_area_x_dec_yield", source="mapbiomas"),
    )
    out = _ts(cur, metric="production")
    assert not any("n1_municipal" in s for s, _ in cur.sql)
    assert out["series"][0]["points"]
    assert "unavailable" not in out["series"][0]
    # PAM production keeps v_crop_area and its SIDRA flag.
    assert out["series"][1]["points"][0]["flag"] == "ok"


def test_municipality_area_keeps_crop_area_and_its_flags():
    rows = [
        {
            "year": 2024,
            "a_obs_ha": 1.0,
            "a_dec_ha": 0.0,
            "a_harv_ha": 0.0,
            "dec_flag": "zero",
            "harv_flag": "zero",
            "prod_flag": None,
        }
    ]
    cur = SqlCur(NEW_TABLES, crop_area=rows, unit_ratios=[])
    out = _ts(cur)
    assert cur.read("biomass_by_unit") == []
    assert out["series"][1]["points"][0] == {
        "year": 2024,
        "value": 0.0,
        "min": None,
        "max": None,
        "preliminary": False,
        "flag": "zero",
    }
    assert out["series"][1]["aggregation"] == "none"


def test_without_the_tables_residue_is_still_not_in_release():
    with pytest.raises(MonitorError) as e:
        _ts(SqlCur(crop_area=[{"x": 1}]), metric="residue")
    assert e.value.code == "not_in_release"


# ---------------------------------------------------------------------------
# /map
# ---------------------------------------------------------------------------


def _map(cur, **kw):
    args = {
        "crop": "soybean",
        "metric": "area",
        "source": "pam",
        "year": "2024",
        "level": "municipality",
        **kw,
    }
    return svc.get_map(
        cur, None, args["crop"], args["metric"], args["source"], args["year"], args["level"]
    )


@pytest.mark.parametrize("published", [NEW_TABLES, ()])
def test_mapbiomas_residue_is_refused(published):
    with pytest.raises(MonitorError) as e:
        _map(SqlCur(published), metric="residue", source="mapbiomas")
    assert (e.value.status, e.value.code) == (400, "bad_param")


def _breaks(edges=(1.0, 2.0, 3.0, 4.0), classing="quantile"):
    e1, e2, e3, e4 = edges
    return [{"edge_1": e1, "edge_2": e2, "edge_3": e3, "edge_4": e4, "classing": classing}]


def test_pam_residue_at_rgint_reads_bbp_values_and_breaks():
    cur = SqlCur(
        NEW_TABLES,
        crop_area=[{"x": 1}],
        biomass_by_unit=lambda s, p: [
            {
                "code": "A",
                "value": 5.0,
                "rule": "production_x_residue_ratio",
                "aggregation": "sum_of_municipal",
                "residue_basis": "dry_matter",
            }
        ],
        map_breaks=_breaks(),
    )
    out = _map(cur, crop="sugarcane", metric="residue", level="rgint")
    assert out["values"] == {"A": 5.0, "B": None, "C": None}
    assert (out["rule"], out["unit"]) == ("production_x_residue_ratio", "t")
    assert (out["aggregation"], out["residue_basis"]) == ("sum_of_municipal", "dry_matter")
    assert out["breaks"] == [1.0, 2.0, 3.0, 4.0]
    assert (out["classing"], out["breaks_source"]) == ("quantile", "bbp")


def test_bbp_null_edges_mean_no_breaks():
    cur = SqlCur(
        NEW_TABLES,
        crop_area=_ca([{"code": "A", "value": 1.0}]),
        map_breaks=_breaks((None, None, None, None)),
    )
    out = _map(cur, level="municipality")
    assert out["breaks"] is None
    assert out["breaks_source"] == "bbp"


def test_ratio_breaks_come_from_bbp_as_fixed():
    cur = SqlCur(
        NEW_TABLES,
        crop_area=[{"x": 1}],
        unit_ratios=[],
        map_breaks=_breaks((0.5, 0.8, 1.25, 2.0), "fixed"),
    )
    out = _map(cur, source="ratio")
    assert out["breaks"] == [0.5, 0.8, 1.25, 2.0]
    assert (out["classing"], out["breaks_source"]) == ("fixed", "fixed")


@pytest.mark.parametrize("crop", ["cotton", "rice"])
def test_residue_map_of_a_crop_without_ratio_is_all_null(crop):
    out = _map(SqlCur(NEW_TABLES, crop_area=[{"x": 1}]), crop=crop, metric="residue")
    assert out["unavailable"] == "no_residue_ratio"
    assert set(out["values"].values()) == {None}
    assert out["counts"]["with_value"] == 0


def test_counts_come_from_source_coverage():
    cur = SqlCur(
        NEW_TABLES,
        crop_area=_ca([{"code": "A", "value": 1.0}, {"code": "B", "value": 2.0}]),
        source_coverage=[{"units_with_value": 2, "units_total": 3}],
    )
    out = _map(cur)
    assert out["counts"] == {"with_value": 2, "total": 3}
    assert "pam_planted" in cur.params("source_coverage")


def test_mapbiomas_production_counts_from_values():
    cur = SqlCur(
        NEW_TABLES,
        crop_area=[{"x": 1}],
        biomass_by_unit=lambda s, p: [
            {
                "code": "A",
                "value": 0.0,
                "rule": "obs_area_x_dec_yield",
                "aggregation": "none",
                "residue_basis": None,
            },
            {
                "code": "B",
                "value": 4.0,
                "rule": "obs_area_x_dec_yield",
                "aggregation": "none",
                "residue_basis": None,
            },
        ],
    )
    out = _map(cur, metric="production", source="mapbiomas")
    assert out["counts"] == {"with_value": 1, "total": 3}
    assert cur.read("source_coverage") == []


def test_default_year_comes_from_source_coverage_and_skips_preliminary():
    def coverage(sql, params):
        if "GROUP BY year" in sql:
            return [{"year": 2023}, {"year": 2024}, {"year": 2025}]
        return []

    cur = SqlCur(NEW_TABLES, crop_area=_ca([]), source_coverage=coverage)
    assert _map(cur, year=None)["year"] == 2024


def test_without_map_breaks_the_api_quantiles_stay():
    rows = [{"code": c, "value": v} for c, v in (("A", 1.0), ("B", 2.0), ("C", 3.0))]
    cur = SqlCur(crop_area=_ca(rows))
    assert _map(cur)["breaks_source"] == "api_interim"


# ---------------------------------------------------------------------------
# /coverage and /crops
# ---------------------------------------------------------------------------

COVERAGE = [
    # crop, source_key, lo, hi, modelled, note
    ("soybean", "mapbiomas_area", 2020, 2025, False, None),
    ("soybean", "pam_planted", 2020, 2025, False, None),
    ("soybean", "pam_harvested", 2020, 2025, False, None),
    ("soybean", "pam_production", 2020, 2025, False, None),
    ("soybean", "residue", 2020, 2025, False, None),
    ("corn_1st", "mapbiomas_area", None, None, False, "no_class"),
    ("corn_1st", "residue", 2020, 2025, False, None),
    ("cotton", "mapbiomas_area", 2020, 2024, False, "ends_2024_second_crop_raster"),
    ("cotton", "residue", None, None, False, "no_residue_ratio"),
]


def _coverage_rows(sql, params):
    return [
        {"crop": c, "source_key": k, "lo": lo, "hi": hi, "modelled": m, "note_key": n}
        for c, k, lo, hi, m, n in COVERAGE
    ]


def test_coverage_comes_from_bbp():
    cur = SqlCur(NEW_TABLES, source_coverage=_coverage_rows)
    cells = {(c["crop"], c["source_key"]): c for c in svc.get_coverage(cur, None)["cells"]}
    assert cells[("corn_1st", "mapbiomas_area")] == {
        "crop": "corn_1st",
        "source_key": "mapbiomas_area",
        "available": False,
        "years": None,
        "modelled": False,
        "note_key": "no_class",
    }
    assert cells[("cotton", "mapbiomas_area")]["years"] == [2020, 2024]
    assert cells[("cotton", "residue")]["note_key"] == "no_residue_ratio"
    assert cells[("soybean", "residue")]["available"] is True
    assert not any(c["note_key"] == "not_in_release" for c in cells.values())
    sql = cur.read("source_coverage")[0]
    assert "scale = 'municipality'" in sql
    # Contract order: crops as in CROPS.
    crops = [c["crop"] for c in svc.get_coverage(cur, None)["cells"]]
    assert crops == sorted(crops, key=svc.CROPS.index)


def test_crops_have_residue_from_bbp():
    cur = SqlCur(NEW_TABLES, source_coverage=_coverage_rows)
    crops = {c["code"]: c for c in svc.get_crops(cur, None)["crops"]}
    assert crops["soybean"]["has_residue"] is True
    assert crops["soybean"]["years"] == {
        "mapbiomas": [2020, 2025],
        "pam": [2020, 2025],
        "residue": [2020, 2025],
    }
    assert crops["cotton"]["has_residue"] is False
    assert crops["corn_1st"]["has_observed"] is False
    assert crops["corn_1st"]["has_residue"] is True


# ---------------------------------------------------------------------------
# /checks
# ---------------------------------------------------------------------------


def test_checks_come_from_the_table_with_detail():
    rows = [
        {
            "stage": "publish",
            "group": "publish",
            "name": "p1",
            "passed": False,
            "severity": "warn",
            "detail": "2 empty files",
        },
        {
            "stage": "plants",
            "group": "reach",
            "name": "k1",
            "passed": True,
            "severity": "error",
            "detail": None,
        },
        {
            "stage": "ingest",
            "group": "ingest",
            "name": "i1",
            "passed": False,
            "severity": "error",
            "detail": "hash changed",
        },
        {
            "stage": "ingest",
            "group": "ingest",
            "name": "i2",
            "passed": True,
            "severity": "error",
            "detail": None,
        },
    ]
    manifest = {"inputs": {"raw/pam.csv": {"sha256": "aa", "bytes": 10}}}
    cur = SqlCur(NEW_TABLES, checks=rows, release=[{"manifest": manifest}])
    out = svc.get_checks(cur, None)
    assert [(s["stage"], s["group"]) for s in out["stages"]] == [
        ("ingest", "ingest"),
        ("plants", "reach"),
        ("publish", "publish"),
    ]
    assert out["stages"][0] == {
        "stage": "ingest",
        "group": "ingest",
        "pass": 1,
        "warn": 0,
        "error": 1,
    }
    assert out["stages"][2]["warn"] == 1
    assert {"stage": "ingest", "name": "i1", "severity": "error", "detail": "hash changed"} in out[
        "findings"
    ]
    assert len(out["findings"]) == 2  # passed checks are not findings
    assert out["release"]["inputs"] == [{"path": "raw/pam.csv", "sha256": "aa", "bytes": 10}]


# ---------------------------------------------------------------------------
# Review follow-ups (Gemini, 2026-12-09)
# ---------------------------------------------------------------------------


def test_pam_production_map_keeps_crop_area_zeros():
    # bbp's compact biomass_by_unit drops zeros: the municipality PAM map reads
    # v_crop_area, like /timeseries, so a reported 0 is 0 on both.
    cur = SqlCur(
        NEW_TABLES, crop_area=_ca([{"code": "A", "value": 0.0}, {"code": "B", "value": 3.0}])
    )
    out = _map(cur, metric="production")
    assert out["values"] == {"A": 0.0, "B": 3.0, "C": None}
    assert cur.read("biomass_by_unit") == []
    assert (out["rule"], out["aggregation"]) == ("pam_declared", "none")


@pytest.mark.parametrize(
    "published,level,expected",
    [
        (NEW_TABLES, "uf", "sum_of_municipal"),
        (NEW_TABLES, "municipality", "none"),
        ((), "municipality", "none"),
        ((), "uf", None),  # the sum_of_amc fallback says it in its rule
    ],
)
def test_map_always_states_its_aggregation(published, level, expected):
    out = _map(SqlCur(published, crop_area=[]), crop="corn_1st", source="mapbiomas", level=level)
    assert out["unavailable"] == "no_class"
    assert out.get("aggregation") == expected


def test_ratio_map_has_no_aggregation():
    out = _map(SqlCur(NEW_TABLES, crop_area=[{"x": 1}], unit_ratios=[]), source="ratio")
    assert "aggregation" not in out


def test_unit_without_residue_still_has_the_crop_basis():
    def bbu(sql, params):
        # No row for this unit; the crop's own rows exist elsewhere.
        return [{"residue_basis": "dry_matter"}] if "LIMIT 1" in sql else []

    cur = SqlCur(NEW_TABLES, crop_area=[{"x": 1}], biomass_by_unit=bbu)
    (pam,) = _ts(cur, crop="sugarcane", metric="residue")["series"]
    assert pam["points"] == [] and "unavailable" not in pam
    assert pam["residue_basis"] == "dry_matter"


def test_unavailable_map_says_where_breaks_would_come_from():
    only_values = ("biomass_by_unit", "source_coverage")
    out = _map(SqlCur(only_values, crop_area=[{"x": 1}]), crop="cotton", metric="residue")
    assert out["breaks_source"] == "api_interim"  # this release has no map_breaks


def test_timeseries_csv_carries_aggregation_and_basis():
    pt = {"year": 2024, "value": 2.0, "min": 1.0, "max": 3.0, "preliminary": False, "flag": None}
    payload = {
        "release_id": 2,
        "crop": "sugarcane",
        "level": "uf",
        "code": "SP",
        "metric": "residue",
        "unit": "t",
        "spatial_unit": "uf",
        "series": [
            {
                "source": "pam",
                "rule": "production_x_residue_ratio",
                "aggregation": "sum_of_municipal",
                "residue_basis": "dry_matter",
                "points": [pt],
            }
        ],
        "harvested": None,
        "ratio": None,
    }
    header, row = svc.timeseries_csv(payload).strip().split("\n")
    assert header.endswith(",flag,aggregation,residue_basis")
    assert row.endswith(",2024,2.0,1.0,3.0,false,,sum_of_municipal,dry_matter")


@pytest.mark.parametrize("value", ["0", "-5", "20244", "1899"])
def test_a_year_out_of_range_is_bad_param(value):
    with pytest.raises(MonitorError) as e:
        svc._year(value, "year")
    assert (e.value.status, e.value.code) == (400, "bad_param")


def test_years_in_range_pass_through():
    assert svc._year("1985", "year") == 1985
    assert svc._year("2025", "year_to") == 2025
    assert svc._year(None, "year") is None


# ---------------------------------------------------------------------------
# Release identity and check severities
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "build",
    [
        svc.get_releases,
        lambda cur: svc.get_crops(cur, None),
        lambda cur: svc.get_coverage(cur, None),
        lambda cur: svc.get_areas(cur, None, "brazil", None, None),
        lambda cur: svc.get_areas(cur, None, "uf", None, None),
        lambda cur: svc.get_place_crops(cur, None, ["SP"]),
        lambda cur: svc.get_timeseries(cur, None, "soybean", "uf", "SP", "area", None, None),
        lambda cur: svc.get_checks(cur, None),
        lambda cur: svc.get_geometry(cur, None, "uf"),
        lambda cur: svc.get_map(cur, None, "soybean", "area", "pam", "2024", "municipality"),
    ],
    ids="releases crops coverage brazil areas place-crops timeseries checks geometry map".split(),
)
def test_every_answer_names_its_release(build):
    out = build(SqlCur(NEW_TABLES, crop_area=_ca([])))
    assert (out["release_id"], out["release_label"], out["release_version"]) == (
        2,
        "SYNTHETIC B",
        "0.1.0",
    )


def test_a_failed_info_check_is_neither_an_error_nor_a_warning():
    def row(name, passed, severity):
        return {
            "stage": "ingest",
            "group": "ingest",
            "name": name,
            "passed": passed,
            "severity": severity,
            "detail": None,
        }

    rows = [row("i1", False, "info"), row("i2", True, "info"), row("e1", True, "error")]
    out = svc.get_checks(SqlCur(NEW_TABLES, checks=rows), None)
    assert out["stages"] == [
        {"stage": "ingest", "group": "ingest", "pass": 2, "warn": 0, "error": 0}
    ]
    assert out["findings"] == []
