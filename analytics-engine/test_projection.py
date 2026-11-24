import pytest
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_projection_uses_morning_tsb_and_keeps_precision_between_days():
    response = client.post("/projection", json={"days": [
        {"date": "2026-11-17", "phase": "ACTUAL", "quality": "KNOWN", "loadAu": 210},
        {"date": "2026-11-18", "phase": "FORECAST", "quality": "PLANNED_REST", "loadAu": 0},
    ]})

    assert response.status_code == 200
    result = response.json()
    assert result["points"][0] == {"ctl": 5, "atl": 30, "tsb": 0}
    assert result["points"][1]["tsb"] == -25
    assert result["nextTsb"] == pytest.approx(-20.833333333333332)


def test_projection_rejects_a_gap_in_the_supplied_dates():
    response = client.post("/projection", json={"days": [
        {"date": "2026-11-17", "phase": "ACTUAL", "quality": "KNOWN", "loadAu": 210},
        {"date": "2026-11-19", "phase": "FORECAST", "quality": "PLANNED_REST", "loadAu": 0},
    ]})

    assert response.status_code == 422
