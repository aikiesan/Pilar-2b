"""json_default: the json.dumps fallback for values psycopg2 returns."""

import datetime as dt
import json
import uuid
from decimal import Decimal

import pytest

from app.core.json_default import json_default


def test_db_types_become_json():
    row = {
        "n": Decimal("12.25"),
        "d": dt.date(2026, 12, 8),
        "t": dt.datetime(2026, 12, 8, 9, 30),
        "h": dt.time(9, 30),
        "u": uuid.UUID(int=1),
    }
    assert json.loads(json.dumps(row, default=json_default)) == {
        "n": 12.25,
        "d": "2026-12-08",
        "t": "2026-12-08T09:30:00",
        "h": "09:30:00",
        "u": "00000000-0000-0000-0000-000000000001",
    }


def test_unknown_type_still_fails():
    with pytest.raises(TypeError):
        json.dumps({"x": object()}, default=json_default)


@pytest.mark.parametrize("raw", ["NaN", "Infinity", "-Infinity"])
def test_non_finite_numeric_is_null(raw):
    # json.dumps would write NaN, which JSON.parse in the browser rejects.
    assert json.dumps({"v": Decimal(raw)}, default=json_default) == '{"v": null}'
