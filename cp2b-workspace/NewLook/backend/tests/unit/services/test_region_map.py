"""The region map's shape (PR 5b design, section 5.1): members and the
municipalities around them, member labels, no inset or capital corner."""

from app.services.profile_map import Proj
from app.services.region_map import shape_region_map

REGION = {"code": "350004", "name": "Itapeva", "uf": "SP"}


def poly(code, name, uf, x, y):
    return {
        "ibge_code": code,
        "municipality_name": name,
        "uf": uf,
        "d": "M 0 0 L 10 10 Z",
        "lx": x,
        "ly": y,
        "area": 1.0,
        "bw": 200.0,
        "top": y - 20,
        "bottom": y + 20,
    }


def test_shape_splits_members_and_others():
    proj = Proj.fit(-49.5, -24.5, -48.5, -23.5, 760, 560)
    rows = [poly("3522406", "Itapeva", "SP", 380, 280), poly("4126306", "Sengés", "PR", 600, 100)]
    out = shape_region_map(proj, REGION, rows, {"3522406"}, [])
    assert out["region"] == REGION
    m = out["map"]
    assert m["viewbox"] == "0 0 760 560"
    assert m["members"] == [{"ibge_code": "3522406", "name": "Itapeva", "d": "M 0 0 L 10 10 Z"}]
    assert m["others"] == [
        {"ibge_code": "4126306", "name": "Sengés", "uf": "PR", "d": "M 0 0 L 10 10 Z"}
    ]
    assert m["states"] == []
    assert [lb["kind"] for lb in m["labels"]] == ["member"]
    assert set(m["scale"]) == {"km", "px"}
