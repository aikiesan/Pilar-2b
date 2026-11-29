"""The municipality directory against a real database (PR 5a design, section 1).

Skipped without TEST_DATABASE_URL. The rank must equal the /context rank the
profile shows ("164º de 645"), ties included, or the ranking page and the
profile would disagree.
"""

import pytest
from psycopg2.extras import RealDictCursor

from app.api.v1.endpoints.municipalities import _CP2B_VIEW, _RANK_SQL
from app.services.municipality_directory import build_directory

pytestmark = pytest.mark.database


@pytest.fixture
def sp(db_connection):
    yield build_directory(db_connection, ["SP"], cp2b_view=_CP2B_VIEW)["data"]
    db_connection.rollback()


@pytest.mark.parametrize("code", ["3521705", "3552007"])  # Itaberá, Silveiras (N4 0)
def test_rank_matches_context(db_connection, sp, code):
    row = next(r for r in sp if r["ibge_code"] == code)
    cur = db_connection.cursor(cursor_factory=RealDictCursor)
    cur.execute(_RANK_SQL, (int(code) // 100000, int(code)))
    ctx = cur.fetchone()
    cur.close()
    assert row["rank"] == {"position": ctx["position"], "of": ctx["of_total"]}


def test_zero_n4_ties_share_a_position(sp):
    zeros = {r["rank"]["position"] for r in sp if r["n4"] == 0}
    assert len(zeros) == 1


def test_mg_has_no_rank(db_connection):
    mg = build_directory(db_connection, ["MG"], cp2b_view=_CP2B_VIEW)["data"]
    if any(r["n4"] is not None for r in mg):
        pytest.skip("MG N4 is loaded; the ranking page should now list MG")
    assert mg and all(r["rank"] is None for r in mg)


def test_sp_count(sp):
    assert len(sp) == 645


def test_bad_code_neither_breaks_nor_shifts_the_rank(db_connection):
    """A malformed code drops that row only; the rank still counts the view like /context."""
    cur = db_connection.cursor(cursor_factory=RealDictCursor)
    try:
        # FK triggers off for this rolled-back transaction only (test DB superuser).
        cur.execute("SET LOCAL session_replication_role = replica")
        cur.execute("UPDATE municipalities SET ibge_code = 'BAD0001' WHERE ibge_code = '3552007'")
        sp = build_directory(db_connection, ["SP"], cp2b_view=_CP2B_VIEW)["data"]
        cur.execute(_RANK_SQL, (35, 3521705))
        ctx = cur.fetchone()
        itabera = next(r for r in sp if r["ibge_code"] == "3521705")
        assert itabera["rank"] == {"position": ctx["position"], "of": ctx["of_total"]}
        assert all(r["ibge_code"] != "BAD0001" for r in sp)
    finally:
        cur.close()
        db_connection.rollback()
