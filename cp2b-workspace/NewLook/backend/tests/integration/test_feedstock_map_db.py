"""Feedstock map against a database holding public.municipality_timeseries.

Skipped without TEST_DATABASE_URL, the table, or PPM/SNIS rows in it. Checks
pass-through and shape against the table itself, never a particular number.
"""

import pytest
from psycopg2.extras import RealDictCursor

from app.services import feedstock_map as fm
from app.services.feedstock_map import FeedstockError
from app.services.regions import region_ufs

pytestmark = pytest.mark.database


@pytest.fixture
def cur(db_connection):
    c = db_connection.cursor(cursor_factory=RealDictCursor)
    c.execute("SELECT to_regclass('public.municipality_timeseries') AS t")
    if not c.fetchone()["t"]:
        pytest.skip("no municipality_timeseries in TEST_DATABASE_URL")
    c.execute(
        "SELECT count(DISTINCT source_id) AS n FROM municipality_timeseries "
        "WHERE source_id IN ('ibge_ppm', 'snis')"
    )
    if c.fetchone()["n"] < 2:
        pytest.skip("municipality_timeseries holds no PPM or no SNIS rows")
    yield c
    c.close()
    db_connection.rollback()


def _table(cur, source, variable, year):
    cur.execute(
        "SELECT ibge_code, value FROM municipality_timeseries "
        "WHERE source_id = %s AND variable = %s AND year = %s",
        (source, variable, year),
    )
    return {r["ibge_code"]: r["value"] for r in cur.fetchall()}


def test_every_municipality_has_a_key(cur):
    out = fm.get_feedstock_map(cur, "bovino", None)
    cur.execute("SELECT count(*) AS n FROM municipalities")
    assert out["counts"]["total"] == len(out["values"]) == cur.fetchone()["n"]
    assert all(len(code) == 7 for code in out["values"])


@pytest.mark.parametrize("variable", sorted(fm.VARIABLES))
def test_values_pass_through_and_no_row_is_null(cur, variable):
    out = fm.get_feedstock_map(cur, variable, None)
    table = _table(cur, out["source"], variable, out["year"])
    assert {c: v for c, v in out["values"].items() if v is not None} == {
        c: v for c, v in table.items() if v is not None
    }
    assert [c for c, v in out["values"].items() if v is None] == sorted(
        set(out["values"]) - set(table)
    )
    assert out["counts"]["with_value"] == sum(v > 0 for v in table.values())


def test_a_zero_in_the_table_stays_zero(cur):
    # bubalino is 0 ('-' in SIDRA) in most municipalities.
    out = fm.get_feedstock_map(cur, "bubalino", None)
    table = _table(cur, "ibge_ppm", "bubalino", out["year"])
    zeros = [c for c, v in table.items() if v == 0]
    assert zeros, "expected measured zeros for bubalino"
    assert all(out["values"][c] == 0 for c in zeros)


def test_unit_and_label_come_from_the_table(cur):
    for variable, unit, label in [
        ("bovino", "head", "IBGE PPM"),
        ("aquicultura_peixes", "kg", "IBGE PPM"),
        ("esgoto_tratado", "mil_m3", "SNIS"),
        ("rdo_rpu_coletado", "t", "SNIS"),
    ]:
        out = fm.get_feedstock_map(cur, variable, None)
        assert (out["unit"], out["source_label"]) == (unit, label)


def test_years_are_the_tables(cur):
    out = fm.get_feedstock_map(cur, "esgoto_coletado", None)
    cur.execute(
        "SELECT DISTINCT year::int AS y FROM municipality_timeseries "
        "WHERE source_id = 'snis' AND variable = 'esgoto_coletado' ORDER BY 1"
    )
    assert out["years"] == [r["y"] for r in cur.fetchall()]
    assert out["year"] in out["years"]


def test_breaks_are_ordered_and_inside_the_positive_range(cur):
    out = fm.get_feedstock_map(cur, "suino_total", None)
    pos = [v for v in out["values"].values() if v and v > 0]
    assert out["breaks"] == sorted(out["breaks"])
    assert min(pos) <= out["breaks"][0] and out["breaks"][-1] <= max(pos)


def test_a_year_outside_the_table_is_bad_param(cur):
    with pytest.raises(FeedstockError) as e:
        fm.get_feedstock_map(cur, "bovino", "1971")
    assert (e.value.status, e.value.code) == (400, "bad_param")


@pytest.mark.parametrize("variable", ["bovino", "rdo_rpu_coletado"])
def test_a_state_total_is_the_sum_of_its_municipalities(cur, variable):
    series = fm.get_feedstock_series(cur, variable, "uf", "SP")
    last = series["points"][-1]
    table = _table(cur, series["source"], variable, last["year"])
    own = [v for c, v in table.items() if c.startswith("35")]
    assert last["value"] == pytest.approx(sum(own))
    assert last["with_value"] == sum(v > 0 for v in own)
    assert last["reported"] == len(own)
    assert [p["year"] for p in series["points"]] == fm.get_feedstock_map(cur, variable, None)[
        "years"
    ]


@pytest.mark.parametrize("variable", ["suino_total", "rdo_rpu_coletado"])
def test_a_region_total_is_the_sum_of_its_states(cur, variable):
    south = fm.get_feedstock_series(cur, variable, "region", "sul")["points"]
    states = [
        fm.get_feedstock_series(cur, variable, "uf", uf)["points"] for uf in region_ufs("sul")
    ]
    for i, point in enumerate(south):
        own = [s[i]["value"] for s in states if s[i]["value"] is not None]
        assert point["value"] == (pytest.approx(sum(own)) if own else None)
        assert point["reported"] == sum(s[i]["reported"] for s in states)
