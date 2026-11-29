"""Associate a verified package barcode with an existing catalog entry."""

import argparse
import os

from .app import valid_barcode
from .config import load_environment
from .db import connect


def register(path, barcode, medication):
    if not valid_barcode(barcode):
        raise ValueError("Invalid barcode")
    with connect(path) as db:
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("SELECT 1 FROM medication_catalog WHERE medication_code=?", (medication,)).fetchone():
            raise ValueError("Unknown medication")
        current = db.execute(
            "SELECT medication_code FROM medication_barcodes WHERE barcode=? "
            "UNION SELECT medication_code FROM medication_catalog WHERE medication_code=?",
            (barcode, barcode),
        ).fetchall()
        if any(row[0] != medication for row in current):
            raise ValueError("Barcode already assigned to another medication")
        db.execute("INSERT OR IGNORE INTO medication_barcodes(barcode,medication_code) VALUES (?,?)",
                   (barcode, medication))


if __name__ == "__main__":
    load_environment()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("barcode")
    parser.add_argument("medication")
    args = parser.parse_args()
    try:
        register(os.getenv("PILLBOX_DB", "gateway/data/pillbox.db"), args.barcode, args.medication)
    except ValueError as exc:
        parser.error(str(exc))
    print("Barcode registered.")
