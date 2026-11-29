"""Start the workstation MQTT gateway with seeded assignments and no synthetic fleet."""
import os
from pathlib import Path

from waitress import serve

from .accounts import create_accounts, seed_local_passwords
from .app import create_app
from .db import connect, init_db
from .sample_data import seed_care_dataset


def main():
    path = Path(os.environ["PILLBOX_DB"])
    init_db(path, defaults=False)
    with connect(path) as db:
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("SELECT 1 FROM app_settings WHERE key='board_seed_v1'").fetchone():
            seed_care_dataset(db)
            legacy = path.with_name("pillbox.db")
            if legacy != path and legacy.is_file():
                with connect(legacy) as source:
                    passwords = source.execute("SELECT actor_id,password_hash FROM web_passwords").fetchall()
                db.executemany("INSERT OR IGNORE INTO web_passwords VALUES (?,?)", passwords)
            db.execute("INSERT INTO app_settings VALUES ('board_seed_v1','1')")
        users = create_accounts(os.environ["PILLBOX_AUTH_FILE"], complete_local=True)
        seed_local_passwords(db, users, path)
    serve(create_app(), host=os.environ["PILLBOX_BIND"], port=int(os.getenv("PORT", "5000")))


if __name__ == "__main__":
    main()
