"""Capture Biomass Monitor API responses as frontend fixtures.

Run against a database holding the synthetic bbp releases (never a real one:
fixtures are committed). Writes one JSON file per request plus index.json,
which maps `route?sorted-query` to {file, status}.

    MONITOR_ENABLED=true MONITOR_DATABASE_URL=... \\
        python scripts/monitor_capture_fixtures.py <out_dir> [municipality_code]
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode

from fastapi.testclient import TestClient

from app.main import app

BASE = "/api/v1/monitor/"


def requests(muni: str) -> list[str]:
    ts = f"timeseries?level=municipality&code={muni}"
    return [
        "releases",
        "crops",
        "crops?release=1",
        "areas?level=brazil",
        "areas?level=uf",
        "areas?level=rgint",
        "areas?level=municipality",
        "areas?level=municipality&q=synthetic 1",
        "areas?level=municipality&parent=3502",
        f"{ts}&crop=soybean&metric=area",
        f"{ts}&crop=corn_1st&metric=area",
        f"{ts}&crop=cotton&metric=area",
        f"{ts}&crop=sugarcane&metric=production",
        f"{ts}&crop=cotton&metric=production",
        f"{ts}&crop=soybean&metric=residue",
        "timeseries?level=rgint&code=3501&crop=soybean&metric=area",
        "timeseries?level=uf&code=SP&crop=soybean&metric=area",
        "timeseries?level=uf&code=SP&crop=soybean&metric=production",
        "timeseries?level=brazil&code=BR&crop=soybean&metric=area",
        "timeseries?level=municipality&code=9&crop=soybean&metric=area",
        "coverage",
        "checks",
    ]


def key(req: str) -> str:
    route, _, query = req.partition("?")
    q = sorted(parse_qsl(query))
    return route + ("?" + urlencode(q) if q else "")


def filename(k: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", k.lower()).strip("_") + ".json"


def main() -> None:
    out = Path(sys.argv[1])
    muni = sys.argv[2] if len(sys.argv) > 2 else "3500007"
    out.mkdir(parents=True, exist_ok=True)
    index = {}
    with TestClient(app) as client:
        for req in requests(muni):
            r = client.get(BASE + req)
            k = key(req)
            name = filename(k)
            body = r.json()
            (out / name).write_text(
                json.dumps(body, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
            )
            index[k] = {"file": name, "status": r.status_code}
            print(r.status_code, k)
    (out / "index.json").write_text(
        json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
