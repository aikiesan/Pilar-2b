"""The region map against a real database (PR 5b design, section 5.1).

Skipped without TEST_DATABASE_URL. The frame is the envelope of every member,
so no member may leave the viewport.
"""

import re

import pytest

from app.services.profile_map import MAP_H, MAP_W
from app.services.region_map import build_region_map

pytestmark = pytest.mark.database

_NUM = re.compile(r"-?\d+(?:\.\d+)?")


@pytest.fixture
def itapeva(db_connection):
    yield build_region_map(db_connection, "350004")
    db_connection.rollback()


def test_itapeva_members_complete(db_connection, itapeva):
    cur = db_connection.cursor()
    cur.execute("SELECT ibge_code FROM municipalities WHERE immediate_region_code = '350004'")
    expected = {r[0] for r in cur.fetchall()}
    cur.close()
    assert expected
    assert {m["ibge_code"] for m in itapeva["map"]["members"]} == expected


def test_members_inside_viewport(itapeva):
    for m in itapeva["map"]["members"]:
        nums = [float(n) for n in _NUM.findall(m["d"])]
        xs, ys = nums[0::2], nums[1::2]
        assert min(xs) >= -1 and max(xs) <= MAP_W + 1, m["name"]
        assert min(ys) >= -1 and max(ys) <= MAP_H + 1, m["name"]


def test_border_region_has_states(itapeva):
    assert itapeva["map"]["states"], "Itapeva's frame reaches Paraná"


def test_unknown_region_none(db_connection):
    assert build_region_map(db_connection, "359999") is None
