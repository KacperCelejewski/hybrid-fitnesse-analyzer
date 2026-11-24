from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class FitnessPoint:
    ctl: float
    atl: float
    tsb: float


def project(
    daily_loads: list[float],
    tau_fit: float = 42,
    tau_fat: float = 7,
    ctl0: float = 0.0,
    atl0: float = 0.0,
) -> list[FitnessPoint]:
    """Return rounded end-of-day fitness, fatigue and balance."""
    if tau_fit <= 0 or tau_fat <= 0:
        raise ValueError("Time constants must be positive")
    if ctl0 < 0 or atl0 < 0:
        raise ValueError("Initial CTL and ATL must not be negative")
    if any(load < 0 for load in daily_loads):
        raise ValueError("Daily loads must not be negative")

    points = _project_days(daily_loads, tau_fit, tau_fat, ctl0, atl0)
    return [FitnessPoint(round(p.ctl, 1), round(p.atl, 1), round(p.ctl - p.atl, 1)) for p in points]


def project_plan(daily_loads: list[float]) -> tuple[list[FitnessPoint], float]:
    """Use morning TSB for decisions about the same day's training."""
    points = _project_days(daily_loads, 42, 7, 0.0, 0.0)
    return points, points[-1].ctl - points[-1].atl if points else 0.0


def _project_days(
    daily_loads: list[float], tau_fit: float, tau_fat: float, ctl: float, atl: float
) -> list[FitnessPoint]:
    points = []
    for load in daily_loads:
        tsb = ctl - atl
        ctl += (load - ctl) / tau_fit
        atl += (load - atl) / tau_fat
        points.append(FitnessPoint(ctl, atl, tsb))
    return points
