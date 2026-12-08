"""Capture Biomass Monitor API responses as frontend fixtures.

Run against a database holding the synthetic bbp releases (never a real one:
fixtures are committed). Writes one JSON file per request, index.json mapping
`route?sorted-query` to {file, status}, and sizes.json with the bytes each
response takes as served: raw, and gzipped the way the API's cache does it
(level 9).

    MONITOR_ENABLED=true MONITOR_DATABASE_URL=... \\
        python scripts/monitor_capture_fixtures.py <out_dir>
"""

from __future__ import annotations

import gzip
import json
import re
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode

from fastapi.testclient import TestClient

from app.main import app

BASE = "/api/v1/monitor/"


def requests(muni: str, rgint: str, uf: str, older: int | None) -> list[str]:
    ts = f"timeseries?level=municipality&code={muni}"
    reqs = [
        "releases",
        "crops",
        "areas?level=brazil",
        "areas?level=uf",
        "areas?level=rgint",
        f"areas?level=rgint&parent={uf}",
        f"areas?level=municipality&parent={rgint}",
        "areas?level=municipality&q=sao",
        f"{ts}&crop=soybean&metric=area",
        f"{ts}&crop=corn_1st&metric=area",
        f"{ts}&crop=cotton&metric=area",
        f"{ts}&crop=sugarcane&metric=production",
        f"{ts}&crop=cotton&metric=production",
        f"{ts}&crop=soybean&metric=residue",
        f"timeseries?level=rgint&code={rgint}&crop=soybean&metric=area",
        f"timeseries?level=uf&code={uf}&crop=soybean&metric=area",
        f"timeseries?level=uf&code={uf}&crop=soybean&metric=production",
        "timeseries?level=brazil&code=BR&crop=soybean&metric=area",
        "timeseries?level=municipality&code=9&crop=soybean&metric=area",
        "coverage",
        "checks",
        "geometry?level=municipality",
        "geometry?kind=point&level=municipality",
        "geometry?level=rgint",
        "geometry?level=uf",
    ]
    m = "map?crop=soybean&metric=area&year=2024"
    reqs += [
        f"{m}&source=mapbiomas&level=municipality",
        f"{m}&source=pam&level=municipality",
        f"{m}&source=ratio&level=municipality",
        f"{m}&source=pam&level=rgint",
        f"{m}&source=mapbiomas&level=uf",
        "map?crop=soybean&metric=area&year=2025&source=pam&level=municipality",
        "map?crop=corn_1st&metric=area&year=2024&source=mapbiomas&level=municipality",
        "map?crop=sugarcane&metric=production&year=2024&source=pam&level=municipality",
        "map?crop=soybean&metric=residue&year=2024&source=pam&level=municipality",
    ]
    if older is not None:
        reqs.append(f"crops?release={older}")
    return reqs


def key(req: str) -> str:
    route, _, query = req.partition("?")
    q = sorted(parse_qsl(query))
    return route + ("?" + urlencode(q) if q else "")


def filename(k: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", k.lower()).strip("_") + ".json"


def pick_area(client: TestClient) -> tuple[str, str, str]:
    """The municipality with the most soybean in the 2024 map, and its rgint and uf."""
    values = client.get(
        BASE + "map?crop=soybean&metric=area&year=2024&source=pam&level=municipality"
    ).json()["values"]
    muni = max((c for c, v in values.items() if v is not None), key=lambda c: values[c])
    areas = client.get(BASE + "areas?level=municipality").json()["areas"]
    row = next(a for a in areas if a["code"] == muni)
    return muni, row["rgint"], row["uf"]


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.json"):
        old.unlink()
    index, sizes = {}, {}
    with TestClient(app) as client:
        releases = client.get(BASE + "releases").json()["releases"]
        older = next((r["release_id"] for r in releases if not r["is_current"]), None)
        muni, rgint, uf = pick_area(client)
        print("municipality", muni, "rgint", rgint, "uf", uf)
        for req in requests(muni, rgint, uf, older):
            r = client.get(BASE + req)
            k = key(req)
            name = filename(k)
            body = r.content
            # Large payloads (geometry, national maps) stay compact, as served.
            indent = 2 if len(body) < 200_000 else None
            (out / name).write_text(
                json.dumps(r.json(), indent=indent, ensure_ascii=False) + "\n", encoding="utf-8"
            )
            index[k] = {"file": name, "status": r.status_code}
            sizes[k] = {"raw_bytes": len(body), "gzip_bytes": len(gzip.compress(body, 9))}
            print(r.status_code, k, sizes[k])
    (out / "index.json").write_text(
        json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    (out / "sizes.json").write_text(json.dumps(sizes, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
