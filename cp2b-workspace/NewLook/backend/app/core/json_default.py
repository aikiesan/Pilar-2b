"""Fallback encoder for json.dumps on values that come straight from the DB.

psycopg2 returns NUMERIC columns as Decimal, and DATE/TIMESTAMP as date or
datetime. The standard json module refuses them, so any route that dumps a
raw row without this default fails with a 500 the first time such a column
appears.
"""

from __future__ import annotations

import datetime as _dt
import math
import uuid
from decimal import Decimal
from typing import Any


def json_default(value: Any) -> Any:
    """Turn DB types into JSON-safe values; raise TypeError for anything else."""
    if isinstance(value, Decimal):
        # NUMERIC holds 'NaN' and 'Infinity'; JSON has no such tokens, and
        # json.dumps would write them anyway. A non-finite value is null.
        number = float(value)
        return number if math.isfinite(number) else None
    if isinstance(value, (_dt.datetime, _dt.date, _dt.time)):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")
