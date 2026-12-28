"""Verify the SQLite file written by the public JS Theme Designer."""
import sys
from contextlib import closing
from importlib.metadata import version

from asqueel.adapters.sqlite import SqlDbAdapter

print("Python Asqueel", version("asqueel"), SqlDbAdapter.__module__)
assert version("asqueel") == "0.12.1"
with closing(SqlDbAdapter(None).connect(sys.argv[1])) as db:
    assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
    for table, name in (("theme", "Ocean"), ("theme_draft", "Draft")):
        row = db.execute(f"SELECT id, name, recipe FROM {table}").fetchone()
        assert row[:2] == ("sample", name) and row[2]
        print(table, row[:2])
