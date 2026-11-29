"""The municipality directory (PR 5a design, section 1): one compact row per
municipality with the state rank on CP2b N4 and the day its page's data last
changed. Absent is not zero: N4 null stays null (no rank), a served 0 stays 0.
"""

from datetime import date, datetime, timezone

import pytest

from app.services.municipality_directory import parse_ufs, shape_directory


def row(ibge, uf="SP", n4=None, pos=None, of=None, loaded=None, name=None):
    return {
        "ibge_code": ibge,
        "municipality_name": name or f"M{ibge}",
        "uf": uf,
        "immediate_region_code": "350029",
        "immediate_region": "Itapeva",
        "population": 17983,
        "n4": n4,
        "rank_position": pos,
        "rank_of": of,
        "potential_loaded_at": loaded,
    }


def test_parse_ufs():
    assert parse_ufs(None) is None and parse_ufs("") is None
    assert parse_ufs("sp, MG") == ["MG", "SP"]
    # One spelling per set: the cache key never multiplies (8-slot shared cache).
    assert parse_ufs("SP,MG") == parse_ufs("MG,SP,SP") == ["MG", "SP"]
    with pytest.raises(ValueError):
        parse_ufs("SP,XX")


def test_shape_keeps_null_and_zero_n4_and_rank():
    rows = [
        row("3521705", n4=10.6e6, pos=164, of=645),
        row("3552007", n4=0.0, pos=620, of=645),
        row("3170206", uf="MG", n4=None, pos=None, of=None),
    ]
    out = shape_directory(rows, ingest_date=date(2026, 11, 28))["data"]
    assert out[0]["rank"] == {"position": 164, "of": 645}
    assert out[1]["n4"] == 0.0 and out[1]["rank"] == {"position": 620, "of": 645}
    assert out[2]["n4"] is None and out[2]["rank"] is None
    assert set(out[0]) == {
        "ibge_code",
        "name",
        "uf",
        "immediate_region_code",
        "immediate_region",
        "population",
        "n4",
        "rank",
        "last_updated",
    }
    assert out[0]["ibge_code"] == "3521705" and out[0]["name"] == "M3521705"


def test_last_updated_is_the_latest_of_the_two_dates():
    later = datetime(2026, 12, 2, 23, 30, tzinfo=timezone.utc)
    out = shape_directory(
        [row("3521705", loaded=later), row("3170206", uf="MG", loaded=None)],
        ingest_date=date(2026, 11, 28),
    )
    assert [r["last_updated"] for r in out["data"]] == ["2026-12-02", "2026-11-28"]
    assert out["updated_through"] == "2026-12-02"


def test_last_updated_uses_the_utc_day():
    # 22:30 in Brasília on 1 Dec is already 2 Dec in UTC.
    late = datetime(2026, 12, 2, 1, 30, tzinfo=timezone.utc)
    out = shape_directory([row("3521705", loaded=late)], ingest_date=None)
    assert out["data"][0]["last_updated"] == "2026-12-02"


def test_last_updated_null_without_dates():
    out = shape_directory([row("3170206", uf="MG", loaded=None)], ingest_date=None)
    assert out["data"][0]["last_updated"] is None and out["updated_through"] is None
