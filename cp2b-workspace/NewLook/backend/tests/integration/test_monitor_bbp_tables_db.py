"""Biomass Monitor against a release that has the bbp Monitor tables (bbp PR #7).

Skipped without TEST_DATABASE_URL, or when the current release has no
`biomass_by_unit`. Written for the two synthetic releases of `bbp dump-fixture`
(see monitor_handoff/SESSION_D_REPORT.md for the rebuild commands): it checks
pass-through and shape, never a particular number.
"""

import pytest
from psycopg2.extras import RealDictCursor

from app.services import monitor_service as svc
from app.services.monitor_service import MonitorError
from app.services.regions import REGIONS, region_ufs

pytestmark = pytest.mark.database

FEEDSTOCK = ("soybean", "sugarcane", "corn_2nd", "corn_1st", "coffee", "citrus")


@pytest.fixture
def cur(db_connection):
    c = db_connection.cursor(cursor_factory=RealDictCursor)
    c.execute("SELECT to_regclass('bbp.release') AS t")
    if not c.fetchone()["t"]:
        pytest.skip("no bbp schema in TEST_DATABASE_URL")
    if not svc._published(c, svc.resolve_release(c, None), "biomass_by_unit"):
        pytest.skip("the current release has no biomass_by_unit")
    yield c
    c.close()
    db_connection.rollback()


@pytest.fixture
def muni(cur):
    return svc.get_areas(cur, None, "municipality", None, None)["areas"][0]["code"]


def _bbu(cur, scale, unit, crop, metric, source):
    cur.execute(
        "SELECT year, value_ref, value_min, value_max, rule, aggregation, residue_basis "
        "FROM bbp.v_biomass_by_unit WHERE scale = %s AND unit = %s AND crop = %s "
        "AND metric = %s AND source = %s ORDER BY year",
        (scale, unit, crop, metric, source),
    )
    return cur.fetchall()


def _ts(cur, crop, level, code, metric, release=None):
    return svc.get_timeseries(cur, release, crop, level, code, metric, None, None)


def _map(cur, release=None, **kw):
    args = {"crop": "soybean", "metric": "area", "source": "pam", "year": None}
    args.update(kw)
    args.setdefault("level", "municipality")
    return svc.get_map(cur, release, **args)


# ---------------------------------------------------------------------------
# /timeseries
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("level,code", [("uf", "SP"), ("brazil", "BR")])
@pytest.mark.parametrize("metric", ["area", "production"])
def test_upper_levels_pass_bbp_values_through(cur, level, code, metric):
    out = _ts(cur, "soybean", level, code, metric)
    scale = "nation" if level == "brazil" else level
    for series in out["series"]:
        rows = _bbu(cur, scale, code, "soybean", metric, series["source"])
        assert [(p["year"], p["value"]) for p in series["points"]] == [
            (r["year"], r["value_ref"]) for r in rows
        ]
        assert series["rule"] == rows[0]["rule"]
        assert series["aggregation"] == "sum_of_municipal"
    if level == "brazil":
        assert out["ratio"] is None


def test_residue_is_pam_only_with_bbp_range(cur, muni):
    out = _ts(cur, "soybean", "municipality", muni, "residue")
    (pam,) = out["series"]
    rows = _bbu(cur, "municipality", muni, "soybean", "residue", "pam")
    assert pam["source"] == "pam"
    assert [(p["value"], p["min"], p["max"]) for p in pam["points"]] == [
        (r["value_ref"], r["value_min"], r["value_max"]) for r in rows
    ]
    assert pam["rule"] == "production_x_residue_ratio"
    assert pam["residue_basis"] == rows[0]["residue_basis"]


@pytest.mark.parametrize("crop", ["cotton", "rice"])
def test_residue_without_ratio_is_never_zero(cur, muni, crop):
    (pam,) = _ts(cur, crop, "municipality", muni, "residue")["series"]
    assert pam["points"] == []
    assert pam["unavailable"] == "no_residue_ratio"


def test_municipality_mapbiomas_production_comes_from_bbp(cur, muni):
    obs = _ts(cur, "soybean", "municipality", muni, "production")["series"][0]
    rows = _bbu(cur, "municipality", muni, "soybean", "production", "mapbiomas")
    assert [p["value"] for p in obs["points"]] == [r["value_ref"] for r in rows]
    assert obs["rule"] == "obs_area_x_dec_yield"


# ---------------------------------------------------------------------------
# /map
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("level", ["municipality", "rgint", "uf"])
def test_pam_residue_map_passes_through_with_bbp_breaks(cur, level):
    out = _map(cur, crop="sugarcane", metric="residue", level=level)
    cur.execute(
        "SELECT unit, value_ref FROM bbp.v_biomass_by_unit WHERE scale = %s AND crop = "
        "'sugarcane' AND metric = 'residue' AND source = 'pam' AND year = %s",
        (level, out["year"]),
    )
    for r in cur.fetchall():
        assert out["values"][r["unit"]] == r["value_ref"]
    cur.execute(
        "SELECT edge_1, edge_2, edge_3, edge_4 FROM bbp.v_map_breaks WHERE scale = %s AND "
        "crop = 'sugarcane' AND metric = 'residue' AND source = 'pam' AND year = %s",
        (level, out["year"]),
    )
    edges = cur.fetchone()
    expected = None if edges["edge_1"] is None else list(edges.values())
    assert out["breaks"] == expected
    assert out["breaks_source"] == "bbp"
    assert out["residue_basis"] == "dry_matter"


def test_pam_production_map_reads_crop_area(cur):
    out = _map(cur, metric="production")
    cur.execute(
        "SELECT geocode::text AS code, prod_t FROM bbp.v_crop_area "
        "WHERE crop = 'soybean' AND year = %s",
        (out["year"],),
    )
    for r in cur.fetchall():
        assert out["values"][r["code"]] == r["prod_t"]
    assert out["aggregation"] == "none"


def test_mapbiomas_residue_is_refused(cur):
    with pytest.raises(MonitorError) as e:
        _map(cur, metric="residue", source="mapbiomas")
    assert e.value.code == "bad_param"


@pytest.mark.parametrize("crop", ["cotton", "rice"])
def test_residue_map_without_ratio_is_all_null(cur, crop):
    out = _map(cur, crop=crop, metric="residue")
    assert out["unavailable"] == "no_residue_ratio"
    assert set(out["values"].values()) == {None}


@pytest.mark.parametrize("level", ["municipality", "rgint", "uf"])
@pytest.mark.parametrize(
    "metric,source",
    [("area", "mapbiomas"), ("area", "pam"), ("production", "pam"), ("residue", "pam")],
)
def test_bbp_counts_agree_with_the_values_drawn(cur, level, metric, source):
    # counts come from source_coverage; they must describe the same map.
    for crop in ("soybean", "sugarcane", "corn_2nd", "coffee"):
        out = _map(cur, crop=crop, metric=metric, source=source, level=level)
        vals = list(out["values"].values())
        assert out["counts"] == {
            "with_value": sum(v is not None and v > 0 for v in vals),
            "total": len(vals),
        }


def test_second_crop_mapbiomas_defaults_to_2024(cur):
    assert _map(cur, crop="corn_2nd", source="mapbiomas")["year"] == 2024


def test_ratio_breaks_are_bbp_s_fixed_classes(cur):
    out = _map(cur, source="ratio", level="uf")
    assert out["breaks"] == svc.RATIO_BREAKS
    assert (out["classing"], out["breaks_source"]) == ("fixed", "fixed")


# ---------------------------------------------------------------------------
# /coverage, /crops, /checks
# ---------------------------------------------------------------------------


def test_coverage_is_bbp_s(cur):
    cells = svc.get_coverage(cur, None)["cells"]
    assert not any(c["note_key"] == "not_in_release" for c in cells)
    by = {(c["crop"], c["source_key"]): c for c in cells}
    assert by[("corn_1st", "mapbiomas_area")]["note_key"] == "no_class"
    assert by[("cotton", "residue")]["note_key"] == "no_residue_ratio"
    assert by[("corn_2nd", "mapbiomas_area")]["years"][1] == 2024


def test_crops_have_residue_for_the_feedstock_crops(cur):
    crops = {c["code"]: c for c in svc.get_crops(cur, None)["crops"]}
    assert {c for c in crops if crops[c]["has_residue"]} == set(FEEDSTOCK)


def test_checks_come_from_the_table(cur):
    out = svc.get_checks(cur, None)
    cur.execute("SELECT count(*) AS n, count(*) FILTER (WHERE NOT passed) AS f FROM bbp.v_checks")
    row = cur.fetchone()
    assert sum(s["pass"] + s["warn"] + s["error"] for s in out["stages"]) == row["n"]
    assert len(out["findings"]) == row["f"]
    assert {s["group"] for s in out["stages"]} <= set(svc.GROUP_ORDER)


# ---------------------------------------------------------------------------
# An older release (read through the v_*_all views)
# ---------------------------------------------------------------------------


@pytest.fixture
def old(cur):
    rels = [r for r in svc.get_releases(cur)["releases"] if not r["is_current"]]
    if not rels:
        pytest.skip("only one release loaded")
    return str(rels[0]["release_id"])


def test_old_release_has_preliminary_years(cur, old):
    rel = next(r for r in svc.get_releases(cur)["releases"] if str(r["release_id"]) == old)
    assert rel["preliminary_years"] is not None


def test_old_release_answers_every_route(cur, old, muni):
    assert svc.get_crops(cur, old)["release_id"] == int(old)
    assert svc.get_coverage(cur, old)["cells"]
    assert svc.get_checks(cur, old)["stages"]
    assert _ts(cur, "soybean", "uf", "SP", "residue", old)["series"][0]["points"]
    assert _map(cur, old, metric="residue", level="rgint")["breaks_source"] == "bbp"
    assert svc.get_geometry(cur, old, "uf")["features"]


# ---------------------------------------------------------------------------
# Regions
# ---------------------------------------------------------------------------


def _by_year(out, source):
    points = next(s["points"] for s in out["series"] if s["source"] == source)
    return {p["year"]: p["value"] for p in points}


@pytest.mark.parametrize("region", list(REGIONS))
@pytest.mark.parametrize(
    "crop,metric,source",
    [
        ("soybean", "area", "pam"),
        ("soybean", "area", "mapbiomas"),
        ("corn_2nd", "production", "pam"),
        ("sugarcane", "residue", "pam"),
    ],
)
def test_a_region_total_is_the_sum_of_its_states(cur, region, crop, metric, source):
    total = _by_year(_ts(cur, crop, "region", region, metric), source)
    states = [_by_year(_ts(cur, crop, "uf", uf, metric), source) for uf in region_ufs(region)]
    assert set(total) == set().union(*states)
    for year, value in total.items():
        assert value == pytest.approx(sum(s.get(year, 0) for s in states))


def test_the_five_regions_add_up_to_brazil(cur):
    brazil = _by_year(_ts(cur, "soybean", "brazil", "BR", "area"), "pam")
    regions = [_by_year(_ts(cur, "soybean", "region", r, "area"), "pam") for r in REGIONS]
    for year, value in brazil.items():
        assert value == pytest.approx(sum(r.get(year, 0) for r in regions))


def test_the_crops_of_a_place_agree_with_its_series(cur):
    out = svc.get_place_crops(cur, None, region_ufs("sul"))
    for crop in out["crops"]:
        series = _ts(cur, crop["code"], "region", "sul", "area")
        positive = [y for s in ("pam", "mapbiomas") for y, v in _by_year(series, s).items() if v]
        assert crop["years"] == ([min(positive), max(positive)] if positive else None)
        for source in ("pam", "mapbiomas"):
            own = [y for y, v in _by_year(series, source).items() if v]
            assert crop["sources"][source] == ([min(own), max(own)] if own else None)
        assert (crop["area_ha"] or 0) == pytest.approx(
            _by_year(series, "pam").get(out["year"]) or 0
        )
