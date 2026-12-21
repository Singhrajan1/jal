import argparse
import os
import random
import secrets
from datetime import date, timedelta
from app.auth import hash_password
from app.config import settings
from app.database import Base, SessionLocal, engine
from app.init_db import ensure_default_settings, ensure_initial_admin
from app.models import (
    Alert,
    Building,
    ConservationScore,
    User,
    WaterMeter,
    WaterReading,
    WaterSavingTip,
)
from app.services.alerts import evaluate_all_alerts
from app.services.conservation import compute_building_conservation
from app.services.readings import recalculate_meter_consumptions

DEMO_TIPS = [
    (
        "Repair Dripping Taps Promptly",
        "A single dripping tap can waste over 15 to 20 litres of water per day. Inspect washers and cartridges monthly across restrooms and kitchens.",
        "Home",
    ),
    (
        "Install Low-Flow Aerators on Faucets",
        "Faucet aerators mix air into the water stream, reducing flow rates by 30-50% while maintaining strong washing pressure.",
        "Office",
    ),
    (
        "Monitor Overhead Tank Overflow Valves",
        "Faulty float valves in rooftop tanks often cause silent overnight overflow. Check ball-cock valves and install mechanical overflow cutoffs.",
        "Building Management",
    ),
    (
        "Use Dual-Flush Cisterns in Restrooms",
        "Dual-flush toilets save up to 40% of flushing water by offering a half-flush option for liquid waste in high-footfall campus washrooms.",
        "School",
    ),
    (
        "Schedule Weekly Plumbing Line Inspections",
        "Walk wet-zones, underground sumps, and garden irrigation pipes weekly to detect damp patches, corroded joints, or weeping valves early.",
        "Building Management",
    ),
    (
        "Turn Off Taps During Handwashing",
        "Encourage students and staff with clear basin signage to turn off taps while lathering soap, saving 6-8 litres per wash.",
        "School",
    ),
    (
        "Reuse RO Reject Water Safely",
        "Channel drinking-water RO reject water into separate storage drums for floor mopping, toilet flushing, or landscape watering.",
        "General Conservation",
    ),
    (
        "Water Campus Gardens Early Morning",
        "Irrigate lawns and planters before 8:00 AM or after 6:00 PM to minimize evaporation loss and improve soil absorption.",
        "General Conservation",
    ),
    (
        "Log Daily Meter Readings at a Fixed Hour",
        "Recording cumulative meter readings at the same time every morning creates clean baselines and exposes overnight leakage quickly.",
        "Office",
    ),
    (
        "Run Full Loads in Washers & Dishwashers",
        "Operate laundry and pantry appliances only with full loads and use eco-rinse cycles to save thousands of litres monthly.",
        "Home",
    ),
]


def seed_demo_data(reset: bool = False, admin_password: str | None = None, staff_password: str | None = None) -> None:
    if reset:
        Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        ensure_default_settings(db)

        if db.query(Building).count() > 0 and not reset:
            print("Demo data already present. Use --reset to reseed from scratch.")
            return

        resolved_admin_pw = admin_password or settings.INITIAL_ADMIN_PASSWORD or os.getenv("DEMO_ADMIN_PASSWORD", "")
        generated_admin_pw = False
        if not resolved_admin_pw:
            resolved_admin_pw = secrets.token_urlsafe(12)
            generated_admin_pw = True

        admin = ensure_initial_admin(
            db,
            name=settings.INITIAL_ADMIN_NAME,
            email=settings.INITIAL_ADMIN_EMAIL,
            password=resolved_admin_pw,
        )
        if not admin:
            admin = db.query(User).filter(User.role == "admin").first()

        resolved_staff_pw = staff_password or os.getenv("DEMO_STAFF_PASSWORD", "") or resolved_admin_pw

        def get_or_create_staff(full_name: str, email: str) -> User:
            u = db.query(User).filter(User.email == email).first()
            if u:
                return u
            u = User(
                full_name=full_name,
                email=email,
                hashed_password=hash_password(resolved_staff_pw),
                role="staff",
                is_active=True,
            )
            db.add(u)
            db.flush()
            return u

        staff1 = get_or_create_staff("Aarav Sharma (Facility Staff)", "aarav.staff@jalrakshak.local")
        staff2 = get_or_create_staff("Priya Nair (Campus Staff)", "priya.staff@jalrakshak.local")

        # Create 6 realistic DEMO buildings
        buildings_spec = [
            {
                "name": "[DEMO] Vidya Mandir High School",
                "address": "Sector 14, Green Park Campus",
                "building_type": "School",
                "floors": 4,
                "assigned_staff_id": staff1.id,
                "daily_usage_limit": 6000.0,
            },
            {
                "name": "[DEMO] FutureX Engineering College",
                "address": "Block A, Innovation Knowledge Hub",
                "building_type": "College",
                "floors": 6,
                "assigned_staff_id": staff1.id,
                "daily_usage_limit": 12000.0,
            },
            {
                "name": "[DEMO] JalSagar Residential Society",
                "address": "Plot 42, Riverview Enclave",
                "building_type": "Residential Society",
                "floors": 10,
                "assigned_staff_id": staff2.id,
                "daily_usage_limit": 15000.0,
            },
            {
                "name": "[DEMO] City Care Hospital",
                "address": "18 Medical Square Road",
                "building_type": "Hospital",
                "floors": 5,
                "assigned_staff_id": staff2.id,
                "daily_usage_limit": 14000.0,
            },
            {
                "name": "[DEMO] AquaTech Office Tower",
                "address": "Tech Park Phase II, Suite 100",
                "building_type": "Office",
                "floors": 8,
                "assigned_staff_id": staff1.id,
                "daily_usage_limit": 8000.0,
            },
            {
                "name": "[DEMO] Central Civic Library",
                "address": "5 Heritage Boulevard",
                "building_type": "Commercial Building",
                "floors": 3,
                "assigned_staff_id": staff2.id,
                "daily_usage_limit": 3500.0,
            },
        ]

        buildings: list[Building] = []
        for spec in buildings_spec:
            b = Building(**spec)
            db.add(b)
            buildings.append(b)
        db.flush()

        today_dt = date.today()
        install_dt = today_dt - timedelta(days=90)

        # Create 8 meters across the 6 buildings
        meters_spec = [
            ("WM-SCH-01", "School Main Sump Meter", buildings[0].id, "Cumulative", "L", "Active"),
            ("WM-COL-01", "Academic Block Supply", buildings[1].id, "Cumulative", "L", "Active"),
            ("WM-COL-02", "Hostel Wing Meter", buildings[1].id, "Cumulative", "kL", "Active"),
            ("WM-RES-01", "Society Overhead Tank A", buildings[2].id, "Cumulative", "L", "Active"),
            ("WM-RES-02", "Society Overhead Tank B", buildings[2].id, "Cumulative", "L", "Active"),
            ("WM-HSP-01", "Hospital Main Line", buildings[3].id, "Cumulative", "kL", "Active"),
            ("WM-OFC-01", "Office Tower Main Meter", buildings[4].id, "Cumulative", "L", "Active"),
            ("WM-LIB-01", "Library Direct Flow Meter", buildings[5].id, "Direct", "L", "Active"),
        ]

        meters: list[WaterMeter] = []
        for num, name, b_id, mtype, unit, mstatus in meters_spec:
            m = WaterMeter(
                meter_number=num,
                meter_name=name,
                building_id=b_id,
                installation_date=install_dt,
                meter_type=mtype,
                unit=unit,
                status=mstatus,
            )
            db.add(m)
            meters.append(m)
        db.flush()

        rng = random.Random(2026)
        start_dt = today_dt - timedelta(days=34)

        def seed_cumulative_series(
            meter: WaterMeter,
            start_odometer: float,
            daily_consumptions_litres: list[float],
            dates_list: list[date],
            recorder_id: int,
        ):
            mult = 1000.0 if meter.unit == "kL" else 1.0
            current_val = start_odometer
            # Baseline day
            db.add(
                WaterReading(
                    meter_id=meter.id,
                    reading_value=round(current_val, 2),
                    consumption=0.0,
                    reading_date=dates_list[0] - timedelta(days=1),
                    remarks="[DEMO] Baseline meter reading",
                    recorded_by=recorder_id,
                )
            )
            for dt, cons_l in zip(dates_list, daily_consumptions_litres):
                current_val += cons_l / mult
                db.add(
                    WaterReading(
                        meter_id=meter.id,
                        reading_value=round(current_val, 2),
                        consumption=0.0,
                        reading_date=dt,
                        remarks="[DEMO] Daily morning log",
                        recorded_by=recorder_id,
                    )
                )

        all_35_dates = [start_dt + timedelta(days=i) for i in range(35)]

        # 1. School (conservative & improving: 4800 -> 4100 L/day, limit 6000)
        sch_vals = [
            round(4800 - (i * 20) + rng.uniform(-220, 220), 0)
            for i in range(35)
        ]
        seed_cumulative_series(meters[0], 125000.0, sch_vals, all_35_dates, staff1.id)

        # 2. College Academic (normal ~5800) + Hostel (normal ~4.2 kL, with sudden +65% spike today!)
        col1_vals = [round(5800 + rng.uniform(-400, 400), 0) for _ in range(35)]
        col1_vals[-1] = 8900.0  # spike today
        seed_cumulative_series(meters[1], 340000.0, col1_vals, all_35_dates, staff1.id)

        col2_vals = [round(4200 + rng.uniform(-300, 300), 0) for _ in range(35)]
        col2_vals[-1] = 7400.0  # combined college today = 16,300 L > 12,000 limit and > +60% vs prior 7d avg!
        seed_cumulative_series(meters[2], 410.0, col2_vals, all_35_dates, staff1.id)

        # 3. Residential Society (normal ~12,800 total, but last 4 consecutive days > 15,000 limit -> possible_leakage + high_usage!)
        res1_vals = [round(6800 + rng.uniform(-350, 350), 0) for _ in range(35)]
        res2_vals = [round(6000 + rng.uniform(-300, 300), 0) for _ in range(35)]
        for idx in range(-4, 0):
            res1_vals[idx] = 9400.0 + (idx + 4) * 200
            res2_vals[idx] = 8300.0 + (idx + 4) * 150
        seed_cumulative_series(meters[3], 510000.0, res1_vals, all_35_dates, staff2.id)
        seed_cumulative_series(meters[4], 420000.0, res2_vals, all_35_dates, staff2.id)

        # 4. Hospital (well managed ~10,800 L/day vs 14,000 limit)
        hsp_vals = [round(10800 + rng.uniform(-600, 500), 0) for _ in range(35)]
        seed_cumulative_series(meters[5], 880.0, hsp_vals, all_35_dates, staff2.id)

        # 5. Office Tower (stops 4 days ago -> triggers missing_readings alert!)
        ofc_dates = all_35_dates[:-4]
        ofc_vals = [round(5900 + rng.uniform(-350, 350), 0) for _ in range(len(ofc_dates))]
        seed_cumulative_series(meters[6], 210000.0, ofc_vals, ofc_dates, staff1.id)

        # 6. Library (Direct meter ~2400 L/day vs 3500 limit)
        for dt in all_35_dates:
            val = round(2400 + rng.uniform(-250, 250), 0)
            db.add(
                WaterReading(
                    meter_id=meters[7].id,
                    reading_value=val,
                    consumption=val,
                    reading_date=dt,
                    remarks="[DEMO] Direct flow log",
                    recorded_by=staff2.id,
                )
            )

        db.flush()
        for m in meters:
            recalculate_meter_consumptions(db, m)
        db.commit()

        # Seed practical water-saving tips
        if db.query(WaterSavingTip).count() == 0:
            for title, desc, cat in DEMO_TIPS:
                db.add(WaterSavingTip(title=title, description=desc, category=cat))
            db.commit()

        # Evaluate rule-based alerts from seeded readings
        evaluate_all_alerts(db, reference_date=today_dt)

        # Compute historical conservation scores (last 14 days) so historical score charts render immediately
        for offset in range(13, -1, -1):
            calc_dt = today_dt - timedelta(days=offset)
            for b in buildings:
                compute_building_conservation(db, b, reference_date=calc_dt, persist=True)
        db.commit()

        print("JalRakshak DEMO data seeded successfully!")
        print(f"  Admin email: {admin.email}")
        if generated_admin_pw:
            print(f"  Generated Admin password: {resolved_admin_pw}")
        print(f"  Staff 1 email: {staff1.email}")
        print(f"  Staff 2 email: {staff2.email}")
        print(f"  Buildings: {db.query(Building).count()}, Meters: {db.query(WaterMeter).count()}, "
              f"Readings: {db.query(WaterReading).count()}, Alerts: {db.query(Alert).count()}, "
              f"Scores: {db.query(ConservationScore).count()}")
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed realistic DEMO data for JalRakshak")
    parser.add_argument("--reset", action="store_true", help="Drop and recreate all tables before seeding")
    parser.add_argument("--admin-password", type=str, default=None, help="Initial admin password")
    parser.add_argument("--staff-password", type=str, default=None, help="Demo staff password")
    args = parser.parse_args()
    seed_demo_data(reset=args.reset, admin_password=args.admin_password, staff_password=args.staff_password)
