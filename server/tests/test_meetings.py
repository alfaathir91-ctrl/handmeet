import sqlite3

from fastapi.testclient import TestClient

from handmeet_server.app import create_app

from .conftest import BASE_URL


def test_create_open_rename_delete(client, add_meeting):
    first = add_meeting("First")
    second = add_meeting("  Second  ", ["hello", "world"])
    assert client.get("/api/meetings").json() == [
        {"id": second, "title": "Second"},
        {"id": first, "title": "First"},
    ]

    meeting = client.get(f"/api/meetings/{second}").json()
    assert [line["text"] for line in meeting["transcripts"]] == ["hello", "world"]
    assert meeting["transcripts"][1]["audio_start_time"] == 1.0
    assert meeting["transcripts"][0]["id"].startswith("transcript-")

    assert client.put(f"/api/meetings/{second}/title", json={"title": "Renamed"}).status_code == 204
    metadata = client.get(f"/api/meetings/{second}/metadata").json()
    assert set(metadata) == {"id", "title", "created_at", "updated_at"}
    assert metadata["title"] == "Renamed"
    assert metadata["updated_at"] > metadata["created_at"]

    assert client.delete(f"/api/meetings/{second}").status_code == 204
    assert client.get("/api/meetings").json() == [{"id": first, "title": "First"}]


def test_deleting_a_meeting_removes_its_transcripts(client, config, add_meeting):
    meeting_id = add_meeting(lines=["private words"])
    client.delete(f"/api/meetings/{meeting_id}")
    connection = sqlite3.connect(config.database_path)
    assert connection.execute("SELECT COUNT(*) FROM transcripts").fetchone() == (0,)
    connection.close()


def test_meetings_survive_a_server_restart(client, config, add_meeting):
    meeting_id = add_meeting("Kept", ["still here"])
    with TestClient(create_app(config), base_url=BASE_URL) as restarted:
        assert restarted.get("/api/meetings").json() == [{"id": meeting_id, "title": "Kept"}]
        assert restarted.get(f"/api/meetings/{meeting_id}").json()["transcripts"][0]["text"] == "still here"


def test_unknown_meeting_is_a_clear_404(client):
    for method, path in [
        ("GET", "/api/meetings/nope"),
        ("GET", "/api/meetings/nope/metadata"),
        ("DELETE", "/api/meetings/nope"),
    ]:
        response = client.request(method, path)
        assert response.status_code == 404
        assert response.json() == {"detail": "Meeting not found: nope"}
    assert client.put("/api/meetings/nope/title", json={"title": "x"}).status_code == 404


def test_invalid_input_is_rejected_and_nothing_is_saved(client):
    line = {"text": "a", "timestamp": "10:00"}
    for body in [
        {"title": "   "},
        {"title": "x" * 501},
        {"title": "ok", "transcripts": [line, {"text": "no timestamp"}]},
    ]:
        assert client.post("/api/meetings", json=body).status_code == 422
    raw = '{"title": "ok", "transcripts": [{"text": "a", "timestamp": "b", "duration": NaN}]}'
    response = client.post(
        "/api/meetings", content=raw, headers={"content-type": "application/json"}
    )
    assert response.status_code == 422
    assert response.json()["detail"].startswith("Invalid transcripts.0.duration: ")
    secret = client.post("/api/meetings", json={"title": "ok", "transcripts": "private words"})
    assert secret.status_code == 422
    assert "private words" not in secret.text
    assert client.get("/api/meetings").json() == []


def test_transcript_pages(client, add_meeting):
    meeting_id = add_meeting(lines=[f"line {index}" for index in range(5)])

    def page(limit, offset):
        return client.get(
            f"/api/meetings/{meeting_id}/transcripts", params={"limit": limit, "offset": offset}
        ).json()

    first, last = page(2, 0), page(2, 4)
    assert [line["text"] for line in first["transcripts"]] == ["line 0", "line 1"]
    assert (first["total_count"], first["has_more"]) == (5, True)
    assert [line["text"] for line in last["transcripts"]] == ["line 4"]
    assert last["has_more"] is False
    assert client.get(f"/api/meetings/{meeting_id}/transcripts?limit=-1").status_code == 422


def test_search(client, add_meeting):
    older = add_meeting("Older", ["Anggaran naik 100%", "anggaran lagi"])
    newer = add_meeting("Newer", ["x" * 300 + " Résumé ANGGARAN " + "y" * 300])
    add_meeting("Other", ["nothing"])

    def search(query):
        return client.post("/api/meetings/search", json={"query": query}).json()

    results = search(" anggaran ")
    assert [result["id"] for result in results] == [newer, older]
    assert results[1] == {
        "id": older,
        "title": "Older",
        "matchContext": "Anggaran naik 100%",
        "timestamp": "10:00:00",
    }
    assert results[0]["matchContext"].startswith("...")
    assert results[0]["matchContext"].endswith("...")
    assert "ANGGARAN" in results[0]["matchContext"]
    assert [result["id"] for result in search("RÉSUMÉ")] == [newer]
    # LIKE wildcards are ordinary characters
    assert [result["id"] for result in search("100%")] == [older]
    assert search("a%g") == []
    assert search("  ") == []
