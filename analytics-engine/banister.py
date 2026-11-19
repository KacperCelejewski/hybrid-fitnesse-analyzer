from dataclasses import dataclass


@dataclass(frozen=True)
class FitnessPoint:
    ctl: float
    atl: float
    tsb: float


def project(daily_loads: list[float]) -> tuple[list[FitnessPoint], float]:
    ctl = atl = 0.0
    points = []
    for load in daily_loads:
        tsb = ctl - atl
        ctl += (load - ctl) / 42
        atl += (load - atl) / 7
        points.append(FitnessPoint(ctl, atl, tsb))
    return points, ctl - atl
