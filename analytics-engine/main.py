from datetime import date, timedelta
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, model_validator

from banister import FitnessPoint, project_plan
from load_models import calculate_load, calculate_metrics

app = FastAPI(title="LoadPace Analytics Engine", version="3.0.0")


class LoadRequest(BaseModel):
    type: Literal["RUN", "CYCLE", "STRENGTH"]
    durationMin: int = Field(gt=0, le=1440)
    rpe: Optional[int] = Field(default=None, ge=1, le=10)
    avgHr: Optional[int] = Field(default=None, ge=1, le=250)
    restingHr: Optional[int] = Field(default=None, ge=30, le=120)
    maxHr: Optional[int] = Field(default=None, ge=120, le=230)


class ScoredLoadRequest(LoadRequest):
    rpe: int = Field(ge=1, le=10)


class LoadResponse(BaseModel):
    loadAu: float
    trimp: Optional[float] = None


class MetricsResponse(BaseModel):
    srpeAu: Optional[float]
    trimpAu: Optional[float]


class ProjectionDay(BaseModel):
    date: date
    phase: Literal["ACTUAL", "FORECAST"]
    quality: Literal["KNOWN", "HISTORY_GAP", "MISSING_RPE", "PLANNED_SESSION", "PLANNED_REST", "UNSCHEDULED"]
    loadAu: float = Field(ge=0, allow_inf_nan=False)


class ProjectionRequest(BaseModel):
    days: list[ProjectionDay] = Field(min_length=1, max_length=97)

    @model_validator(mode="after")
    def validate_days(self):
        for previous, day in zip(self.days, self.days[1:]):
            if day.date - previous.date != timedelta(days=1):
                raise ValueError("Projection days must be consecutive")
        return self


class ProjectionResponse(BaseModel):
    points: list[FitnessPoint]
    nextTsb: float


@app.get("/health")
def health():
    return {"status": "online", "version": app.version}


@app.post("/calculate", response_model=LoadResponse)
def calculate(request: ScoredLoadRequest):
    try:
        result = calculate_load(
            request.type,
            request.durationMin,
            request.rpe,
            request.avgHr,
            request.restingHr,
            request.maxHr,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return LoadResponse(loadAu=result.load_au, trimp=result.trimp)


@app.post("/calculate-metrics", response_model=MetricsResponse)
def metrics(request: LoadRequest):
    result = calculate_metrics(
        request.type,
        request.durationMin,
        request.rpe,
        request.avgHr,
        request.restingHr,
        request.maxHr,
    )
    return MetricsResponse(srpeAu=result.srpe_au, trimpAu=result.trimp_au)


@app.post("/projection", response_model=ProjectionResponse)
def projection(request: ProjectionRequest):
    points, next_tsb = project_plan([day.loadAu for day in request.days])
    return ProjectionResponse(points=points, nextTsb=next_tsb)
