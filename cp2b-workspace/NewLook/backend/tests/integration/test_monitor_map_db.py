"""Biomass Monitor map routes against a database holding a bbp release.

Skipped without TEST_DATABASE_URL or a bbp schema. Checks pass-through and
shape on the synthetic releases, never a particular number.
"""

import pytest
from psycopg2.extras import RealDictCursor

from app.services import monitor_service as svc

pytestmark = pytest.mark.database


@pytest.fixture
def cur(db_connection):
    c = db_connection.cursor(cursor_factory=RealDictCursor)
    c.execute("SELECT to_regclass('bbp.release') AS t")
    if not c.fetchone()["t"]:
        pytest.skip("no bbp schema in TEST_DATABASE_URL")
    yield c
    c.close()
    db_connection.rollback()


def _map(cur, **kw):
    args = {"crop": "soybean", "metric": "area", "source": "pam", "year": None}
    args.update(kw)
    args.setdefault("level", "municipality")
    return svc.get_map(cur, None, **args)


def test_every_municipality_has_a_key(cur):
    out = _map(cur)
    cur.execute("SELECT count(*) AS n FROM bbp.v_municipality_attributes")
    assert out["counts"]["total"] == len(out["values"]) == cur.fetchone()["n"]


def test_values_pass_through(cur):
    out = _map(cur, source="mapbiomas")
    cur.execute(
        "SELECT geocode::text AS code, a_obs_ha FROM bbp.v_crop_area "
        "WHERE crop = 'soybean' AND year = %s",
        (out["year"],),
    )
    for r in cur.fetchall():
        assert out["values"][r["code"]] == r["a_obs_ha"]


def test_default_year_is_last_final_year(cur):
    out = _map(cur)
    prelim = set(svc._preliminary_years(cur, svc.resolve_release(cur, None)))
    assert out["year"] not in prelim
    assert out["preliminary"] is False


def test_ratio_uses_fixed_breaks(cur):
    out = _map(cur, source="ratio")
    assert out["classing"] == "fixed"
    assert out["breaks"] == svc.RATIO_BREAKS
    assert out["unit"] == "1"


def test_quantile_breaks_are_interim(cur):
    if svc._published(cur, svc.resolve_release(cur, None), "map_breaks"):
        pytest.skip("the release has map_breaks: see test_monitor_bbp_tables_db.py")
    out = _map(cur)
    assert out["breaks_source"] == "api_interim"
    assert out["breaks"] == sorted(out["breaks"])


def test_no_class_crop_is_all_null(cur):
    out = _map(cur, crop="corn_1st", source="mapbiomas", level="uf")
    assert out["unavailable"] == "no_class"
    assert out["counts"]["with_value"] == 0


@pytest.mark.parametrize("level", ["municipality", "rgint", "uf"])
def test_geometry_matches_map_keys(cur, level):
    geo = svc.get_geometry(cur, None, level)
    keys = set(_map(cur, level=level)["values"])
    assert geo["crs"] == "EPSG:4674"
    assert {f["id"] for f in geo["features"]} == keys


def test_geometry_points_match_municipality_keys(cur):
    geo = svc.get_geometry(cur, None, "municipality", "point")
    keys = set(_map(cur, level="municipality")["values"])
    assert geo["kind"] == "point"
    assert {f["id"] for f in geo["features"]} == keys
    assert {f["geometry"]["type"] for f in geo["features"]} == {"Point"}


@pytest.mark.parametrize("level", ["municipality", "rgint", "uf"])
def test_geometries_carry_no_crs_member(cur, level):
    # The collection states EPSG:4674 once; a crs per geometry only adds bytes.
    geo = svc.get_geometry(cur, None, level)
    assert all("crs" not in f["geometry"] for f in geo["features"])
