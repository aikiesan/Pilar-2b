"""The municipality directory: one compact row per municipality for the sitemap
dates and the region and ranking pages.

Spec: docs/superpowers/specs/2026-11-29-perfil-municipal-pr5a-design.md,
section 1. The fields are a closed set (no residues, neighbours or geometry);
the frontend builds the readable addresses.

- `n4` is what /metrics serves: the view's ch4_cp2b_n4_m3_year, null outside
  the method's coverage, a served 0 kept as 0.
- `rank` is the /context rule (`_RANK_SQL`): rank() over the state's rows with
  an N4, largest first, so tied municipalities share a position.
- `last_updated` is when the page's data changed: the arrival of the latest
  snapshot of a profile source (`created_at`; `promoted_at` is renewed when the
  same snapshot is promoted again) or the municipality's CP2b potential load,
  whichever is later, as a UTC day.
"""

from datetime import date, datetime, timezone

from psycopg2.extras import RealDictCursor

from app.core.database import table_exists

#: Sources whose rows the profile page shows (municipality_profile.py).
PROFILE_SOURCES: tuple[str, ...] = (
    "ibge_censo_idade",
    "ibge_censo_situacao",
    "ibge_censo_historico",
    "mapbiomas_cobertura",
    "ibge_ppm",
    "pam_1612",
    "pam_1613",
)

UF_SIGLAS = frozenset(
    "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split()
)

POTENTIAL_TABLE = "municipality_cp2b_potential"


def parse_ufs(raw: str | None) -> list[str] | None:
    """`"sp, MG"` -> `["MG", "SP"]`; None or empty -> None (every state).

    Raises ValueError for anything that is not a Brazilian state's sigla.
    """
    if raw is None or not raw.strip():
        return None
    ufs = [token.strip().upper() for token in raw.split(",") if token.strip()]
    bad = [u for u in ufs if u not in UF_SIGLAS]
    if bad or not ufs:
        raise ValueError(f"unknown UF: {', '.join(bad) or raw}")
    # Sorted and unique: one cache key per set of states, however it is spelled.
    return sorted(set(ufs))


def _utc_day(value: datetime | date | None) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is not None:
            value = value.astimezone(timezone.utc)
        return value.date()
    return value


def _float_or_none(value) -> float | None:
    return None if value is None else float(value)


def shape_directory(rows: list[dict], ingest_date: date | None) -> dict:
    """The response body from the directory rows and the latest profile-source date."""
    data = []
    for r in rows:
        loaded = _utc_day(r.get("potential_loaded_at"))
        days = [d for d in (loaded, ingest_date) if d is not None]
        last = max(days) if days else None
        position, of = r.get("rank_position"), r.get("rank_of")
        data.append(
            {
                "ibge_code": str(r["ibge_code"]),
                "name": r["municipality_name"],
                "uf": r["uf"],
                "immediate_region_code": r.get("immediate_region_code"),
                "immediate_region": r.get("immediate_region"),
                "population": r.get("population"),
                "n4": _float_or_none(r.get("n4")),
                "rank": (
                    {"position": int(position), "of": int(of)}
                    if position is not None and of is not None
                    else None
                ),
                "last_updated": last.isoformat() if last else None,
            }
        )
    dates = [d["last_updated"] for d in data if d["last_updated"]]
    return {"data": data, "updated_through": max(dates) if dates else None}


def _directory_sql(cp2b_view: str, with_potential: bool, with_ufs: bool) -> str:
    potential_join = (
        f"LEFT JOIN (SELECT ibge_code, max(loaded_at) AS loaded_at FROM {POTENTIAL_TABLE}"
        " GROUP BY ibge_code) p ON p.ibge_code = m.code"
        if with_potential
        else ""
    )
    potential_col = "p.loaded_at" if with_potential else "NULL::timestamptz"
    # The rank is computed over the view's own rows per state, exactly like
    # _RANK_SQL (the profile's "164º de 645"), then joined to the municipalities.
    # A code that is not 7 digits is skipped, never cast (one bad row must not
    # fail the whole directory).
    return f"""
        WITH ranked AS (
            SELECT ibge_code, ch4_cp2b_n4_m3_year AS n4,
                   rank() OVER (PARTITION BY ibge_code / 100000
                                ORDER BY ch4_cp2b_n4_m3_year DESC) AS rank_position,
                   count(*) OVER (PARTITION BY ibge_code / 100000) AS rank_of
            FROM {cp2b_view}
            WHERE ch4_cp2b_n4_m3_year IS NOT NULL
        ), m AS (
            SELECT *, CASE WHEN ibge_code ~ '^[0-9]{{7}}$' THEN ibge_code::int END AS code
            FROM municipalities
        )
        SELECT m.ibge_code, m.municipality_name, m.uf,
               m.immediate_region_code, m.immediate_region, m.population,
               r.n4, r.rank_position, r.rank_of,
               {potential_col} AS potential_loaded_at
        FROM m
        LEFT JOIN ranked r ON r.ibge_code = m.code
        {potential_join}
        WHERE m.code IS NOT NULL{" AND m.uf = ANY(%s)" if with_ufs else ""}
        ORDER BY m.municipality_name
    """


def _ingest_date(cur) -> date | None:
    if not table_exists(cur, "ingest_runs", schema="staging"):
        return None
    cur.execute(
        "SELECT max(created_at) AS at FROM staging.ingest_runs"
        " WHERE source_id = ANY(%s) AND promoted_at IS NOT NULL",
        (list(PROFILE_SOURCES),),
    )
    row = cur.fetchone()
    return _utc_day(row["at"] if row else None)


def build_directory(conn, ufs: list[str] | None, cp2b_view: str) -> dict:
    """Reads the directory for `ufs` (None = every state) and shapes it."""
    # Explicit, so any connection works (get_db's already returns dicts).
    cur = conn.cursor(cursor_factory=RealDictCursor)
    try:
        with_potential = table_exists(cur, POTENTIAL_TABLE)
        sql = _directory_sql(cp2b_view, with_potential, ufs is not None)
        cur.execute(sql, (ufs,) if ufs is not None else None)
        rows = [dict(r) for r in cur.fetchall()]
        return shape_directory(rows, _ingest_date(cur))
    finally:
        cur.close()
