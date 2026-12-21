from typing import Any, Optional
from sqlalchemy.orm import Session
from app.models import (
    Alert,
    Building,
    ConservationScore,
    User,
    WaterMeter,
    WaterReading,
)
from app.services.readings import recalculate_meter_consumptions

DEMO_PREFIX = "[DEMO]"
DEMO_STAFF_EMAILS = (
    "aarav.staff@jalrakshak.local",
    "priya.staff@jalrakshak.local",
)


def detect_demo_data(
    db: Session,
    authorized_building_ids: Optional[list[int]] = None,
    include_staff_count: bool = True,
) -> dict[str, Any]:
    """Count sample/demo records separately from real user-provided records."""
    b_query = db.query(Building)
    if authorized_building_ids is not None:
        if not authorized_building_ids:
            return {
                "has_demo_data": False,
                "demo_buildings": 0,
                "demo_meters": 0,
                "demo_readings": 0,
                "demo_alerts": 0,
                "demo_scores": 0,
                "demo_staff_users": 0,
                "real_buildings": 0,
                "real_meters": 0,
                "real_readings": 0,
            }
        b_query = b_query.filter(Building.id.in_(authorized_building_ids))

    all_buildings = b_query.all()
    demo_building_ids = [b.id for b in all_buildings if (b.name or "").startswith(DEMO_PREFIX)]
    real_building_ids = [b.id for b in all_buildings if not (b.name or "").startswith(DEMO_PREFIX)]

    demo_meters = 0
    demo_alerts = 0
    demo_scores = 0
    demo_meter_ids: list[int] = []
    if demo_building_ids:
        demo_meter_ids = [
            row[0]
            for row in db.query(WaterMeter.id)
            .filter(WaterMeter.building_id.in_(demo_building_ids))
            .all()
        ]
        demo_meters = len(demo_meter_ids)
        demo_alerts = (
            db.query(Alert)
            .filter(Alert.building_id.in_(demo_building_ids))
            .count()
        )
        demo_scores = (
            db.query(ConservationScore)
            .filter(ConservationScore.building_id.in_(demo_building_ids))
            .count()
        )

    real_meter_ids: list[int] = []
    if real_building_ids:
        real_meter_ids = [
            row[0]
            for row in db.query(WaterMeter.id)
            .filter(WaterMeter.building_id.in_(real_building_ids))
            .all()
        ]

    demo_readings_in_demo_buildings = (
        db.query(WaterReading)
        .filter(WaterReading.meter_id.in_(demo_meter_ids))
        .count()
        if demo_meter_ids
        else 0
    )
    demo_readings_in_real_buildings = (
        db.query(WaterReading)
        .filter(
            WaterReading.meter_id.in_(real_meter_ids),
            WaterReading.remarks.like(f"{DEMO_PREFIX}%"),
        )
        .count()
        if real_meter_ids
        else 0
    )
    real_readings = (
        db.query(WaterReading)
        .filter(
            WaterReading.meter_id.in_(real_meter_ids),
            (WaterReading.remarks.is_(None))
            | (~WaterReading.remarks.like(f"{DEMO_PREFIX}%")),
        )
        .count()
        if real_meter_ids
        else 0
    )

    demo_staff_users = 0
    if include_staff_count:
        demo_staff_users = (
            db.query(User)
            .filter(User.email.in_(DEMO_STAFF_EMAILS), User.role == "staff")
            .count()
        )

    demo_readings = demo_readings_in_demo_buildings + demo_readings_in_real_buildings
    has_demo = bool(demo_building_ids or demo_readings_in_real_buildings)

    return {
        "has_demo_data": has_demo,
        "demo_buildings": len(demo_building_ids),
        "demo_meters": demo_meters,
        "demo_readings": demo_readings,
        "demo_alerts": demo_alerts,
        "demo_scores": demo_scores,
        "demo_staff_users": demo_staff_users,
        "real_buildings": len(real_building_ids),
        "real_meters": len(real_meter_ids),
        "real_readings": real_readings,
    }


def clear_demo_data(
    db: Session,
    current_admin_id: int,
    remove_demo_staff: bool = False,
) -> dict[str, int]:
    """Safely remove ONLY sample/demo records while preserving all real user records."""
    demo_buildings = (
        db.query(Building)
        .filter(Building.name.like(f"{DEMO_PREFIX}%"))
        .all()
    )
    demo_building_ids = [b.id for b in demo_buildings]

    removed_meters = 0
    removed_readings = 0
    removed_alerts = 0
    removed_scores = 0

    if demo_building_ids:
        demo_meter_ids = [
            row[0]
            for row in db.query(WaterMeter.id)
            .filter(WaterMeter.building_id.in_(demo_building_ids))
            .all()
        ]
        removed_meters = len(demo_meter_ids)
        if demo_meter_ids:
            removed_readings += (
                db.query(WaterReading)
                .filter(WaterReading.meter_id.in_(demo_meter_ids))
                .count()
            )
        removed_alerts = (
            db.query(Alert)
            .filter(Alert.building_id.in_(demo_building_ids))
            .count()
        )
        removed_scores = (
            db.query(ConservationScore)
            .filter(ConservationScore.building_id.in_(demo_building_ids))
            .count()
        )
        for b in demo_buildings:
            db.delete(b)
        db.flush()

    # Also clean any stray readings explicitly tagged [DEMO] on real meters
    stray_demo_readings = (
        db.query(WaterReading)
        .filter(WaterReading.remarks.like(f"{DEMO_PREFIX}%"))
        .all()
    )
    affected_meters: dict[int, WaterMeter] = {}
    for r in stray_demo_readings:
        if r.meter:
            affected_meters[r.meter.id] = r.meter
        db.delete(r)
        removed_readings += 1
    db.flush()

    for meter in affected_meters.values():
        recalculate_meter_consumptions(db, meter)

    removed_demo_staff = 0
    skipped_demo_staff = 0
    if remove_demo_staff:
        staff_candidates = (
            db.query(User)
            .filter(
                User.email.in_(DEMO_STAFF_EMAILS),
                User.role == "staff",
                User.id != current_admin_id,
            )
            .all()
        )
        for u in staff_candidates:
            assigned_real = (
                db.query(Building)
                .filter(Building.assigned_staff_id == u.id)
                .count()
            )
            if assigned_real == 0:
                db.delete(u)
                removed_demo_staff += 1
            else:
                skipped_demo_staff += 1

    db.commit()

    return {
        "removed_buildings": len(demo_building_ids),
        "removed_meters": removed_meters,
        "removed_readings": removed_readings,
        "removed_alerts": removed_alerts,
        "removed_scores": removed_scores,
        "removed_demo_staff": removed_demo_staff,
        "skipped_demo_staff": skipped_demo_staff,
    }
