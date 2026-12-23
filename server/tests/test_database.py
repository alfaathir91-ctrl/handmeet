import sqlite3

import pytest

from handmeet_server.database import MIGRATIONS, Database, DatabaseTooNewError


def tables(database):
    with database.connect() as connection:
        return {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def add_meeting(database):
    with database.transaction() as connection:
        connection.execute("INSERT INTO meetings VALUES ('m', 'Kept', 'now', 'now')")


def test_new_database_needs_no_backup(config):
    database = Database(config)
    assert database.migrate() is None
    assert database.migrate() is None
    assert not config.backup_dir.exists()


def test_schema_change_is_preceded_by_a_backup(config):
    database = Database(config)
    database.migrate(MIGRATIONS[:1])
    add_meeting(database)

    backup = database.migrate([MIGRATIONS[0], ["CREATE TABLE added (id TEXT)"]])

    assert backup.parent == config.backup_dir
    assert "added" in tables(database)
    connection = sqlite3.connect(backup)
    assert connection.execute("SELECT title FROM meetings").fetchall() == [("Kept",)]
    assert connection.execute("PRAGMA user_version").fetchone() == (1,)
    connection.close()


def test_failed_migration_leaves_the_database_unchanged(config):
    database = Database(config)
    database.migrate(MIGRATIONS[:1])
    add_meeting(database)

    with pytest.raises(sqlite3.OperationalError):
        database.migrate([MIGRATIONS[0], ["CREATE TABLE added (id TEXT)", "NOT SQL"]])

    assert "added" not in tables(database)
    with database.connect() as connection:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == 1
        assert connection.execute("SELECT title FROM meetings").fetchone()[0] == "Kept"


def test_database_from_a_newer_version_is_left_alone(config):
    database = Database(config)
    database.migrate([*MIGRATIONS, ["CREATE TABLE future (id TEXT)"]])
    with pytest.raises(DatabaseTooNewError):
        database.migrate()
    assert "future" in tables(database)
