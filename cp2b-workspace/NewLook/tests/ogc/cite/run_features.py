#!/usr/bin/env python3
"""Run the official OGC API - Features 1.0 suite against PILAR-2b's /api/v1/ogc.

Unlike the GeoServer suites (run_cite.py) this one allows no failure: the
service claims Core, OpenAPI 3.0 and GeoJSON, and the suite can check Core
fully on our own data. Skipped tests are listed with their reason, so a skip
is never read as a pass.

Env:
    TEAMENGINE_URL   default http://localhost:8088/teamengine
    FEATURES_URL     the landing page, as seen FROM the TEAM Engine container
    CITE_REPORT_DIR  default ./reports
"""

from __future__ import annotations

import collections
import os
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import requests

TEAMENGINE_URL = os.getenv("TEAMENGINE_URL", "http://localhost:8088/teamengine").rstrip("/")
FEATURES_URL = os.getenv("FEATURES_URL", "http://host.docker.internal:8000/api/v1/ogc")
REPORT_DIR = Path(os.getenv("CITE_REPORT_DIR", "reports"))
# The account that comes with the public ogccite/ets-ogcapi-features10 image.
AUTH = ("ogctest", "ogctest")


def main() -> int:
    r = requests.get(
        f"{TEAMENGINE_URL}/rest/suites/ogcapi-features-1.0/run",
        params={"iut": FEATURES_URL, "noofcollections": -1},
        auth=AUTH,
        headers={"Accept": "application/xml"},
        timeout=1800,
    )
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    (REPORT_DIR / "ogcapi-features-1.0.xml").write_bytes(r.content)
    r.raise_for_status()
    root = ET.fromstring(r.content)

    skipped: collections.Counter = collections.Counter()
    for test in root.iter("test"):
        for method in test.iter("test-method"):
            message = " ".join((method.findtext(".//message") or "").split())[:200]
            if method.get("status") == "FAIL":
                print(f"✗ {method.get('signature', '').split('(')[0]}: {message}")
            elif method.get("status") == "SKIP":
                skipped[(test.get("name"), message)] += 1
    for (test, message), n in sorted(skipped.items()):
        print(f"- skipped {n}x in {test}: {message}")

    passed, failed = int(root.get("passed", 0)), int(root.get("failed", 0))
    print(f"{passed} passed, {failed} failed, {root.get('skipped')} skipped")
    # No passes means the suite never reached the service.
    return 0 if passed and not failed else 1


if __name__ == "__main__":
    sys.exit(main())
