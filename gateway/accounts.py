"""Create local access keys once, then show them when needed. Never ships secrets."""

import argparse
from getpass import getpass
import json
import os
import secrets
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from .config import load_environment, project_path
from .db import connect, init_db
from werkzeug.security import generate_password_hash

DEFAULT_PATH = Path(__file__).parent / "auth.local.json"
LOCAL_ACCOUNTS = {
    "ADMIN01": ("quantri", "admin", [f"PB{i:02}" for i in range(1, 7)]),
    "NURSE_A": ("dieuduong.khu_a", "nurse", ["PB01", "PB02", "PB03"]),
    "NURSE_B": ("dieuduong.khu_b", "nurse", ["PB04", "PB05", "PB06"]),
    "FAMILY01": ("thannhan.p001", "family", ["PB01"]),
}


def login_name(identity):
    return identity.get("username", identity["actor_id"])


def create_accounts(path=DEFAULT_PATH, *, complete_local=False):
    path = Path(path)
    existing = path.exists()
    records = json.loads(path.read_text(encoding="utf-8-sig")) if existing else {}
    if existing and not complete_local:
        return records
    actors = {record["actor_id"] for record in records.values()}
    changed = False
    for record in records.values():
        actor = record["actor_id"]
        if actor in LOCAL_ACCOUNTS and "username" not in record:
            record["username"] = LOCAL_ACCOUNTS[actor][0]
            changed = True
    for actor, (username, role, devices) in LOCAL_ACCOUNTS.items():
        if actor in actors:
            continue
        records[secrets.token_urlsafe(18)] = dict(
            actor_id=actor, username=username, role=role, devices=devices
        )
        changed = True
    path.parent.mkdir(parents=True, exist_ok=True)
    if existing:
        if changed:
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as source:
                json.dump(records, source, ensure_ascii=False, indent=2)
            os.replace(source.name, path)
        return records
    with path.open("x", encoding="utf-8") as source:
        json.dump(records, source, ensure_ascii=False, indent=2)
    return records


def seed_local_passwords(db, identities, database):
    password = os.getenv("PILLBOX_LOCAL_SEED_PASSWORD")
    for identity in identities.values():
        actor = identity["actor_id"]
        if actor not in LOCAL_ACCOUNTS:
            continue
        if db.execute("SELECT 1 FROM web_passwords WHERE actor_id=?", (actor,)).fetchone():
            continue
        if not password:
            path = Path(database).with_suffix(".initial-password")
            if path.exists():
                password = path.read_text(encoding="utf-8").strip()
            else:
                password = secrets.token_urlsafe(24)
                with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as dest:
                    dest.write(password + "\n")
        if len(password) < 12:
            raise ValueError("Local seed password requires at least 12 characters")
        db.execute("INSERT INTO web_passwords VALUES (?,?)",
                   (actor, generate_password_hash(password, method="pbkdf2:sha256")))


def main():
    load_environment()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["create", "show", "passwd"])
    parser.add_argument("username", nargs="?")
    parser.add_argument(
        "--file", default=os.getenv("PILLBOX_AUTH_FILE") or str(DEFAULT_PATH)
    )
    parser.add_argument(
        "--rotate", action="store_true", help="Back up and replace existing keys"
    )
    args = parser.parse_args()
    args.file = str(project_path(args.file))
    if args.action == "create":
        path = Path(args.file)
        if args.rotate and path.exists():
            folder = (
                DEFAULT_PATH.parent
                / "data"
                / "backups"
                / datetime.now(timezone.utc).strftime("accounts-%Y%m%dT%H%M%S%fZ")
            )
            folder.mkdir(parents=True)
            shutil.copy2(path, folder / "auth.local.json")
            path.unlink()
        create_accounts(args.file)
        print(
            f"Accounts ready: {args.file}. Use 'python -m gateway.accounts show' to view keys."
        )
    elif args.action == "passwd":
        records = create_accounts(args.file)
        users = {login_name(identity): identity["actor_id"] for identity in records.values()}
        if args.username not in users:
            parser.error("Unknown username")
        password = getpass("Password (12+ characters): ")
        if len(password) < 12 or password != getpass("Confirm password: "):
            parser.error("Password too short or confirmation differs")
        database = project_path(os.getenv("PILLBOX_DB") or "gateway/data/pillbox.db")
        init_db(database)
        with connect(database) as db:
            db.execute("INSERT OR REPLACE INTO web_passwords VALUES (?,?)",
                       (users[args.username], generate_password_hash(password, method="pbkdf2:sha256")))
        print(f"Password saved for {args.username}")
    else:
        records = json.loads(Path(args.file).read_text(encoding="utf-8-sig"))
        for key, identity in records.items():
            print(
                f"{login_name(identity)} | {identity['role']} | {','.join(identity['devices'])} | {key}"
            )


if __name__ == "__main__":
    main()
