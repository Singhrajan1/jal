"""Water distribution loss calculation and pipeline status evaluation service."""

from datetime import datetime, timezone
from typing import Optional
from sqlalchemy.orm import Session
from app.models import Alert, DistributionRecord, Pipeline
from app.services.realtime import event_bus


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def calculate_water_loss(
    dispatched_litres: float,
    received_litres: float,
    loss_threshold_pct: float = 5.0,
    loss_tolerance_litres: float = 20.0,
) -> dict[str, float | str]:
    """Compute exact dispatched-vs-received water loss and status.

    Formula:
        Water Loss = Dispatched Water - Received Water
        Water Loss Percentage = (Water Loss / Dispatched Water) * 100
    """
    if dispatched_litres < 0 or received_litres < 0:
        raise ValueError("Dispatched and received quantities cannot be negative.")

    if dispatched_litres == 0:
        if received_litres == 0:
            return {"water_loss_litres": 0.0, "water_loss_pct": 0.0, "status": "normal"}
        return {
            "water_loss_litres": round(-received_litres, 2),
            "water_loss_pct": 0.0,
            "status": "invalid",
        }

    loss_litres = dispatched_litres - received_litres
    loss_pct = (loss_litres / dispatched_litres) * 100.0

    # Within measurement tolerance? Treat as normal regardless of tiny % on small volumes
    if loss_litres <= loss_tolerance_litres:
        status = "normal"
    elif loss_pct >= loss_threshold_pct:
        status = "loss_detected"
    elif loss_pct >= loss_threshold_pct * 0.6:
        status = "warning"
    else:
        status = "normal"

    return {
        "water_loss_litres": round(loss_litres, 2),
        "water_loss_pct": round(loss_pct, 2),
        "status": status,
    }


def record_pipeline_distribution(
    db: Session,
    pipeline: Pipeline,
    dispatched_litres: float,
    received_litres: float,
    period_start: Optional[datetime] = None,
    period_end: Optional[datetime] = None,
    data_source: str = "manual",
    notes: Optional[str] = None,
    recorded_by: Optional[int] = None,
    auto_alert: bool = True,
) -> tuple[DistributionRecord, Optional[Alert]]:
    """Save a distribution comparison record, update pipeline status, and raise loss alert if needed."""
    end_ts = period_end or _utcnow()
    start_ts = period_start or end_ts

    calc = calculate_water_loss(
        dispatched_litres=dispatched_litres,
        received_litres=received_litres,
        loss_threshold_pct=pipeline.loss_threshold_pct,
        loss_tolerance_litres=pipeline.loss_tolerance_litres,
    )

    rec = DistributionRecord(
        pipeline_id=pipeline.id,
        period_start=start_ts,
        period_end=end_ts,
        dispatched_litres=round(dispatched_litres, 2),
        received_litres=round(received_litres, 2),
        water_loss_litres=float(calc["water_loss_litres"]),
        water_loss_pct=float(calc["water_loss_pct"]),
        status=str(calc["status"]),
        data_source=data_source,
        notes=notes,
        recorded_by=recorded_by,
    )
    db.add(rec)
    pipeline.status = str(calc["status"])
    db.flush()

    created_alert: Optional[Alert] = None
    target_building_id = (
        (pipeline.to_node.building_id if pipeline.to_node else None)
        or (pipeline.from_node.building_id if pipeline.from_node else None)
    )
    if auto_alert and calc["status"] == "loss_detected" and target_building_id:
        event_key = f"pipeline:{pipeline.id}:pipeline_loss"
        existing = (
            db.query(Alert)
            .filter(Alert.event_key == event_key, Alert.status.in_(["New", "Acknowledged"]))
            .first()
        )
        if not existing:
            severity = "critical" if float(calc["water_loss_pct"]) >= pipeline.loss_threshold_pct * 2 else "high"
            created_alert = Alert(
                building_id=target_building_id,
                pipeline_id=pipeline.id,
                event_key=event_key,
                alert_type="pipeline_loss",
                severity=severity,
                description=(
                    f"Unusual water loss detected on pipeline '{pipeline.name}' ({pipeline.code}): "
                    f"Dispatched {dispatched_litres:,.0f} L vs Received {received_litres:,.0f} L "
                    f"(Loss: {calc['water_loss_litres']:,.0f} L / {calc['water_loss_pct']:.1f}%, "
                    f"threshold {pipeline.loss_threshold_pct:.1f}%). Inspect pipeline segment for leakage or valve bypass."
                ),
                status="New",
            )
            db.add(created_alert)
            db.flush()

    event_bus.publish(
        "distribution_recorded",
        {
            "pipeline_id": pipeline.id,
            "pipeline_code": pipeline.code,
            "pipeline_name": pipeline.name,
            "dispatched_litres": rec.dispatched_litres,
            "received_litres": rec.received_litres,
            "water_loss_litres": rec.water_loss_litres,
            "water_loss_pct": rec.water_loss_pct,
            "status": rec.status,
            "data_source": rec.data_source,
            "period_end": rec.period_end.isoformat(),
        },
        building_id=target_building_id,
    )

    if created_alert:
        event_bus.publish(
            "alert_created",
            {
                "id": created_alert.id,
                "building_id": created_alert.building_id,
                "pipeline_id": pipeline.id,
                "event_key": created_alert.event_key,
                "alert_type": created_alert.alert_type,
                "severity": created_alert.severity,
                "description": created_alert.description,
                "status": created_alert.status,
                "created_at": created_alert.created_at.isoformat() if created_alert.created_at else _utcnow().isoformat(),
            },
            building_id=created_alert.building_id,
        )

    return rec, created_alert
