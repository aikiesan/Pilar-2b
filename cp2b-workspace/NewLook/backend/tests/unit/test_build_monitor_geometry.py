"""The national outline build: simplify once, then rgint and uf from the snapped result."""

from pathlib import Path

from scripts import build_monitor_geometry as build

SRC, OUT = Path("/tmp/full.geojson"), Path("/tmp/out")


def test_mapshaper_only_simplifies_once():
    # rgint and uf are dissolved in PostGIS from the municipalities after they are
    # snapped to the served grid, so a state is exactly the union of its municipalities.
    # Dissolving in mapshaper and snapping the states on their own collapsed a thin neck
    # of Acre's outline into a 0.5 km2 notch.
    (cmd,) = build.mapshaper_commands("npx", SRC, OUT, 700)
    assert cmd[cmd.index("-i") + 1] == str(SRC)
    assert "-simplify" in cmd and "interval=700" in cmd
    assert "-dissolve" not in cmd
    assert str(OUT / "municipality.geojson") in cmd


def test_mapshaper_keeps_shapes_and_never_rounds():
    (cmd,) = build.mapshaper_commands("npx", SRC, OUT, 700)
    assert "keep-shapes" in cmd
    # Rounding after simplifying can make a ring touch itself (build_map_geometry.py:130).
    assert not any(arg.startswith("precision=") for arg in cmd)


def test_build_snaps_to_the_grid_the_api_serves():
    # The build snaps to the grid of the decimals the API prints, so what is served is
    # exactly what the build validated; the two must never drift apart.
    from app.services import monitor_service as svc

    assert build.SERVED_DECIMALS == svc.BUILT_DECIMALS
    assert build.GRID_DEGREES == 10**-svc.BUILT_DECIMALS


def test_code_mismatch_names_lost_and_added_codes():
    assert build.code_mismatch({"1", "2"}, {"2", "3"}) == ["1", "3"]
    assert build.code_mismatch({"1"}, {"1"}) == []
