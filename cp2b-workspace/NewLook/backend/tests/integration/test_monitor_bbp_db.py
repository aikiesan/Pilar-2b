"""Biomass Monitor against a database holding a bbp release.

Skipped without TEST_DATABASE_URL, and skipped when that database has no bbp
schema. Written for the synthetic releases (made-up municipalities, random
values), so it checks shape and pass-through, never a particular number.
"""

import pytest
from psycopg2.extras import RealDictCursor

from app.services import monitor_service as svc
from app.services.monitor_service import MonitorError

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


@pytest.fixture
def interim(cur):
    """Skip unless the release predates the bbp Monitor tables (bbp PR #7)."""
    if svc._published(cur, svc.resolve_release(cur, None), "biomass_by_unit"):
        pytest.skip("the release has biomass_by_unit: see test_monitor_bbp_tables_db.py")


@pytest.fixture
def muni(cur):
    return svc.get_areas(cur, None, "municipality", None, None)["areas"][0]["code"]


def _series(cur, crop, level, code, metric, y0=None, y1=None):
    return svc.get_timeseries(cur, None, crop, level, code, metric, y0, y1)


def test_releases_list_the_current_one(cur):
    out = svc.get_releases(cur)
    current = [r for r in out["releases"] if r["is_current"]]
    assert len(current) == 1
    assert current[0]["release_id"] == out["release_id"]


def test_crops_in_contract_order(cur):
    codes = [c["code"] for c in svc.get_crops(cur, None)["crops"]]
    assert codes == [c for c in svc.CROPS if c in codes]


def test_area_values_pass_through_unchanged(cur, muni):
    obs, dec = _series(cur, "soybean", "municipality", muni, "area")["series"]
    cur.execute(
        "SELECT a_obs_ha, a_dec_ha FROM bbp.v_crop_area "
        "WHERE crop = 'soybean' AND geocode = %s ORDER BY year",
        (int(muni),),
    )
    rows = cur.fetchall()
    assert [p["value"] for p in obs["points"]] == [
        r["a_obs_ha"] for r in rows if r["a_obs_ha"] is not None
    ]
    assert [p["value"] for p in dec["points"]] == [
        r["a_dec_ha"] for r in rows if r["a_dec_ha"] is not None
    ]


def test_ratio_is_bbp_ratio(cur, muni):
    ts = _series(cur, "soybean", "municipality", muni, "area")
    cur.execute(
        "SELECT ratio FROM bbp.v_unit_ratios WHERE scale = 'municipality' "
        "AND unit = %s AND crop = 'soybean' AND ratio IS NOT NULL ORDER BY year",
        (muni,),
    )
    assert [p["value"] for p in ts["ratio"]["points"]] == [r["ratio"] for r in cur.fetchall()]


def test_preliminary_marks_pam_only(cur, muni):
    prelim = set(svc._preliminary_years(cur, svc.resolve_release(cur, None)))
    obs, dec = _series(cur, "soybean", "municipality", muni, "area")["series"]
    assert not any(p["preliminary"] for p in obs["points"])
    years = {p["year"] for p in dec["points"]}
    assert {p["year"] for p in dec["points"] if p["preliminary"]} == prelim & years


def test_crop_without_observed_area_says_no_class(cur, muni):
    obs = _series(cur, "corn_1st", "municipality", muni, "area")["series"][0]
    assert obs["unavailable"] == "no_class"
    assert obs["points"] == []


def test_uf_area_uses_unit_ratios(cur, interim):
    obs = _series(cur, "soybean", "uf", "SP", "area", "2018", "2020")["series"][0]
    assert obs["rule"] == "sum_of_amc"
    assert obs["points"]
    assert all(2018 <= p["year"] <= 2020 for p in obs["points"])


@pytest.mark.parametrize(
    "level,code,metric",
    [("brazil", "BR", "area"), ("uf", "SP", "production"), ("municipality", None, "residue")],
)
def test_not_in_release(cur, muni, interim, level, code, metric):
    with pytest.raises(MonitorError) as e:
        _series(cur, "soybean", level, code or muni, metric)
    assert e.value.code == "not_in_release"


def test_reader_cannot_write(cur):
    cur.execute("SELECT current_user AS u")
    if cur.fetchone()["u"] != "pilar_reader":
        pytest.skip("TEST_DATABASE_URL is not the pilar_reader role")
    with pytest.raises(Exception):
        cur.execute("DELETE FROM bbp.release")
