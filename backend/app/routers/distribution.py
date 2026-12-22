"""Water distribution network mapping, pipelines, and dispatched-vs-received loss tracking API."""

import json
from datetime import datetime
from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.config import settings
from app.database import get_db
from app.dependencies import get_authorized_building_ids, get_current_user, require_admin
from app.models import (
    Building,
    DistributionNode,
    DistributionRecord,
    Pipeline,
    User,
    WaterTank,
)
from app.services.distribution import record_pipeline_distribution

router = APIRouter(prefix="/api/distribution", tags=["Water Distribution & Map"])


class NodeCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=60)
    name: str = Field(..., min_length=2, max_length=150)
    node_type: Literal["source", "pump_station", "tank", "junction", "building", "meter"] = "junction"
    building_id: Optional[int] = None
    tank_id: Optional[int] = None
    meter_id: Optional[int] = None
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    description: Optional[str] = Field(None, max_length=500)


class PipelineCreate(BaseModel):
    code: str = Field(..., min_length=2, max_length=60)
    name: str = Field(..., min_length=2, max_length=150)
    from_node_id: int
    to_node_id: int
    length_meters: Optional[float] = Field(None, gt=0)
    diameter_mm: Optional[float] = Field(None, gt=0)
    material: Optional[str] = Field(None, max_length=60)
    waypoints: Optional[list[list[float]]] = None
    loss_threshold_pct: float = Field(5.0, gt=0, le=100)
    loss_tolerance_litres: float = Field(20.0, ge=0)
    source_sensor_id: Optional[int] = None
    dest_sensor_id: Optional[int] = None
    pressure_sensor_id: Optional[int] = None


class PipelineUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=150)
    loss_threshold_pct: Optional[float] = Field(None, gt=0, le=100)
    loss_tolerance_litres: Optional[float] = Field(None, ge=0)
    material: Optional[str] = Field(None, max_length=60)
    diameter_mm: Optional[float] = Field(None, gt=0)
    length_meters: Optional[float] = Field(None, gt=0)
    is_active: Optional[bool] = None


class DistributionRecordCreate(BaseModel):
    dispatched_litres: float = Field(..., ge=0)
    received_litres: float = Field(..., ge=0)
    period_start: Optional[datetime] = None
    period_end: Optional[datetime] = None
    data_source: Literal["manual", "sensor", "simulation"] = "manual"
    notes: Optional[str] = Field(None, max_length=500)


def _node_to_dict(n: DistributionNode) -> dict:
    return {
        "id": n.id,
        "code": n.code,
        "name": n.name,
        "node_type": n.node_type,
        "building_id": n.building_id,
        "building_name": n.building.name if n.building else None,
        "tank_id": n.tank_id,
        "tank_name": n.tank.name if n.tank else None,
        "tank_level_pct": n.tank.current_level_pct if n.tank else None,
        "meter_id": n.meter_id,
        "latitude": n.latitude,
        "longitude": n.longitude,
        "description": n.description,
    }


def _pipeline_to_dict(p: Pipeline) -> dict:
    latest = p.records[0] if p.records else None
    return {
        "id": p.id,
        "code": p.code,
        "name": p.name,
        "from_node_id": p.from_node_id,
        "from_node_name": p.from_node.name if p.from_node else None,
        "from_coords": [p.from_node.latitude, p.from_node.longitude]
        if p.from_node and p.from_node.latitude is not None and p.from_node.longitude is not None
        else None,
        "to_node_id": p.to_node_id,
        "to_node_name": p.to_node.name if p.to_node else None,
        "to_coords": [p.to_node.latitude, p.to_node.longitude]
        if p.to_node and p.to_node.latitude is not None and p.to_node.longitude is not None
        else None,
        "length_meters": p.length_meters,
        "diameter_mm": p.diameter_mm,
        "material": p.material,
        "waypoints": json.loads(p.waypoints_json) if p.waypoints_json else [],
        "loss_threshold_pct": p.loss_threshold_pct,
        "loss_tolerance_litres": p.loss_tolerance_litres,
        "source_sensor_id": p.source_sensor_id,
        "dest_sensor_id": p.dest_sensor_id,
        "pressure_sensor_id": p.pressure_sensor_id,
        "status": p.status,
        "is_active": p.is_active,
        "latest_record": {
            "dispatched_litres": latest.dispatched_litres,
            "received_litres": latest.received_litres,
            "water_loss_litres": latest.water_loss_litres,
            "water_loss_pct": latest.water_loss_pct,
            "status": latest.status,
            "data_source": latest.data_source,
            "period_end": latest.period_end,
        }
        if latest
        else None,
    }


@router.get("/network")
def get_distribution_network(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    auth_ids = get_authorized_building_ids(db, current_user)
    nodes_q = db.query(DistributionNode)
    if auth_ids is not None:
        if not auth_ids:
            return {"map_provider": settings.MAP_PROVIDER, "nodes": [], "pipelines": [], "buildings": [], "tanks": []}
        nodes_q = nodes_q.filter(
            (DistributionNode.building_id.in_(auth_ids)) | (DistributionNode.building_id.is_(None))
        )
    nodes = nodes_q.order_by(DistributionNode.name.asc()).all()
    node_ids = {n.id for n in nodes}

    pipelines = [
        _pipeline_to_dict(p)
        for p in db.query(Pipeline).order_by(Pipeline.name.asc()).all()
        if p.from_node_id in node_ids or p.to_node_id in node_ids
    ]

    b_q = db.query(Building)
    t_q = db.query(WaterTank)
    if auth_ids is not None:
        b_q = b_q.filter(Building.id.in_(auth_ids))
        t_q = t_q.filter(WaterTank.building_id.in_(auth_ids))

    buildings_geo = [
        {
            "id": b.id,
            "name": b.name,
            "building_type": b.building_type,
            "latitude": b.latitude,
            "longitude": b.longitude,
        }
        for b in b_q.all()
    ]
    tanks_geo = [
        {
            "id": t.id,
            "name": t.name,
            "code": t.code,
            "status": t.status,
            "current_level_pct": t.current_level_pct,
            "latitude": t.latitude,
            "longitude": t.longitude,
        }
        for t in t_q.all()
    ]
    return {
        "map_provider": settings.MAP_PROVIDER,
        "nodes": [_node_to_dict(n) for n in nodes],
        "pipelines": pipelines,
        "buildings": buildings_geo,
        "tanks": tanks_geo,
    }


@router.get("/summary")
def get_distribution_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pipelines = db.query(Pipeline).all()
    loss_count = sum(1 for p in pipelines if p.status == "loss_detected")
    warning_count = sum(1 for p in pipelines if p.status == "warning")
    records = db.query(DistributionRecord).order_by(DistributionRecord.period_end.desc()).limit(100).all()
    total_dispatched = sum(r.dispatched_litres for r in records)
    total_received = sum(r.received_litres for r in records)
    total_loss = sum(max(0.0, r.water_loss_litres) for r in records)
    return {
        "total_pipelines": len(pipelines),
        "loss_detected_pipelines": loss_count,
        "warning_pipelines": warning_count,
        "total_dispatched_litres": round(total_dispatched, 2),
        "total_received_litres": round(total_received, 2),
        "total_loss_litres": round(total_loss, 2),
        "overall_loss_pct": round((total_loss / total_dispatched) * 100.0, 2) if total_dispatched > 0 else 0.0,
    }


@router.post("/nodes", status_code=status.HTTP_201_CREATED)
def create_node(
    payload: NodeCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    code = payload.code.strip().upper()
    if db.query(DistributionNode).filter(DistributionNode.code == code).first():
        raise HTTPException(status_code=400, detail=f"Node code '{code}' already exists.")
    node = DistributionNode(
        code=code,
        name=payload.name.strip(),
        node_type=payload.node_type,
        building_id=payload.building_id,
        tank_id=payload.tank_id,
        meter_id=payload.meter_id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        description=payload.description,
    )
    db.add(node)
    db.commit()
    db.refresh(node)
    return _node_to_dict(node)


@router.delete("/nodes/{node_id}")
def delete_node(
    node_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    node = db.query(DistributionNode).filter(DistributionNode.id == node_id).first()
    if not node:
        raise HTTPException(status_code=404, detail="Distribution node not found.")
    db.delete(node)
    db.commit()
    return {"message": "Distribution node deleted."}


@router.post("/pipelines", status_code=status.HTTP_201_CREATED)
def create_pipeline(
    payload: PipelineCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    code = payload.code.strip().upper()
    if db.query(Pipeline).filter(Pipeline.code == code).first():
        raise HTTPException(status_code=400, detail=f"Pipeline code '{code}' already exists.")
    if payload.from_node_id == payload.to_node_id:
        raise HTTPException(status_code=400, detail="Source and destination nodes must be different.")
    if not db.query(DistributionNode).filter(DistributionNode.id == payload.from_node_id).first():
        raise HTTPException(status_code=404, detail="Source node not found.")
    if not db.query(DistributionNode).filter(DistributionNode.id == payload.to_node_id).first():
        raise HTTPException(status_code=404, detail="Destination node not found.")

    pipeline = Pipeline(
        code=code,
        name=payload.name.strip(),
        from_node_id=payload.from_node_id,
        to_node_id=payload.to_node_id,
        length_meters=payload.length_meters,
        diameter_mm=payload.diameter_mm,
        material=payload.material,
        waypoints_json=json.dumps(payload.waypoints) if payload.waypoints else None,
        loss_threshold_pct=payload.loss_threshold_pct,
        loss_tolerance_litres=payload.loss_tolerance_litres,
        source_sensor_id=payload.source_sensor_id,
        dest_sensor_id=payload.dest_sensor_id,
        pressure_sensor_id=payload.pressure_sensor_id,
        status="no_data",
    )
    db.add(pipeline)
    db.commit()
    db.refresh(pipeline)
    return _pipeline_to_dict(pipeline)


@router.put("/pipelines/{pipeline_id}")
def update_pipeline(
    pipeline_id: int,
    payload: PipelineUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    pipeline = db.query(Pipeline).filter(Pipeline.id == pipeline_id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(pipeline, k, v)
    db.commit()
    db.refresh(pipeline)
    return _pipeline_to_dict(pipeline)


@router.delete("/pipelines/{pipeline_id}")
def delete_pipeline(
    pipeline_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    pipeline = db.query(Pipeline).filter(Pipeline.id == pipeline_id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found.")
    db.delete(pipeline)
    db.commit()
    return {"message": "Pipeline deleted."}


@router.post("/pipelines/{pipeline_id}/records", status_code=status.HTTP_201_CREATED)
def add_distribution_record(
    pipeline_id: int,
    payload: DistributionRecordCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pipeline = db.query(Pipeline).filter(Pipeline.id == pipeline_id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found.")

    try:
        rec, alert = record_pipeline_distribution(
            db=db,
            pipeline=pipeline,
            dispatched_litres=payload.dispatched_litres,
            received_litres=payload.received_litres,
            period_start=payload.period_start,
            period_end=payload.period_end,
            data_source=payload.data_source,
            notes=payload.notes,
            recorded_by=current_user.id,
            auto_alert=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    db.commit()
    db.refresh(rec)
    return {
        "record": {
            "id": rec.id,
            "pipeline_id": rec.pipeline_id,
            "pipeline_code": pipeline.code,
            "pipeline_name": pipeline.name,
            "period_start": rec.period_start,
            "period_end": rec.period_end,
            "dispatched_litres": rec.dispatched_litres,
            "received_litres": rec.received_litres,
            "water_loss_litres": rec.water_loss_litres,
            "water_loss_pct": rec.water_loss_pct,
            "status": rec.status,
            "data_source": rec.data_source,
            "notes": rec.notes,
        },
        "alert_generated": bool(alert),
        "alert_id": alert.id if alert else None,
    }


@router.get("/records")
def list_distribution_records(
    pipeline_id: Optional[int] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = db.query(DistributionRecord)
    if pipeline_id is not None:
        q = q.filter(DistributionRecord.pipeline_id == pipeline_id)
    if status_filter:
        q = q.filter(DistributionRecord.status == status_filter)
    rows = q.order_by(DistributionRecord.period_end.desc(), DistributionRecord.id.desc()).limit(limit).all()
    return [
        {
            "id": r.id,
            "pipeline_id": r.pipeline_id,
            "pipeline_code": r.pipeline.code if r.pipeline else None,
            "pipeline_name": r.pipeline.name if r.pipeline else None,
            "from_node_name": r.pipeline.from_node.name if r.pipeline and r.pipeline.from_node else None,
            "to_node_name": r.pipeline.to_node.name if r.pipeline and r.pipeline.to_node else None,
            "period_start": r.period_start,
            "period_end": r.period_end,
            "dispatched_litres": r.dispatched_litres,
            "received_litres": r.received_litres,
            "water_loss_litres": r.water_loss_litres,
            "water_loss_pct": r.water_loss_pct,
            "status": r.status,
            "data_source": r.data_source,
            "notes": r.notes,
        }
        for r in rows
    ]
