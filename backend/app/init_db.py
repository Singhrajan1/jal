import argparse
import getpass
import json
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.auth import hash_password
from app.config import settings
from app.database import Base, SessionLocal, engine
from app.models import ApplicationSetting, SensorTypeDefinition, User

DEFAULT_SETTINGS = {
    "sudden_increase_threshold_pct": "30",
    "possible_leakage_consecutive_days": "3",
    "missing_reading_days": "2",
    "high_usage_multiplier": "1.0",
    "preferred_unit": "L",
    "organization_name": "JalRakshak Smart Campus",
    "auto_evaluate_alerts": "true",
    "default_pipeline_loss_pct": "5",
    "default_pipeline_loss_tolerance_l": "20",
}

BUILTIN_SENSOR_TYPES = [
    {
        "type_key": "water_flow",
        "display_name": "Water Flow Sensor",
        "category": "flow",
        "default_unit": "L",
        "allowed_units": ["L", "kL", "L/min", "L/h", "m3"],
        "value_min": 0.0,
        "value_max": 10000000.0,
        "description": "Cumulative or instantaneous water flow rate sensor (e.g., YF-S201, turbine, electromagnetic).",
    },
    {
        "type_key": "water_level",
        "display_name": "Water Level Sensor",
        "category": "level",
        "default_unit": "%",
        "allowed_units": ["%", "L", "kL", "cm", "m"],
        "value_min": 0.0,
        "value_max": 10000000.0,
        "description": "Tank water level sensor reporting percentage fill, volume, or fluid height.",
    },
    {
        "type_key": "ultrasonic_distance",
        "display_name": "Ultrasonic Distance Sensor",
        "category": "level",
        "default_unit": "cm",
        "allowed_units": ["cm", "mm", "m"],
        "value_min": 0.0,
        "value_max": 2000.0,
        "description": "Top-mounted ultrasonic range sensor (e.g., HC-SR04, JSN-SR04T) measuring air gap to water surface.",
    },
    {
        "type_key": "water_pressure",
        "display_name": "Water Pressure Sensor",
        "category": "pressure",
        "default_unit": "bar",
        "allowed_units": ["bar", "psi", "kPa", "MPa"],
        "value_min": 0.0,
        "value_max": 200.0,
        "description": "Pipeline pressure transducer for detecting pressure drops and burst pipes.",
    },
    {
        "type_key": "leak_detection",
        "display_name": "Water Leakage Sensor",
        "category": "leak",
        "default_unit": "bool",
        "allowed_units": ["bool", "state", "%"],
        "value_min": 0.0,
        "value_max": 100.0,
        "description": "Moisture/flood contact sensor reporting 1 (leak detected) or 0 (dry), or wetness %.",
    },
    {
        "type_key": "water_quality",
        "display_name": "Water Quality Sensor",
        "category": "quality",
        "default_unit": "ppm",
        "allowed_units": ["ppm", "pH", "NTU", "uS/cm", "mg/L", "C"],
        "value_min": -20.0,
        "value_max": 20000.0,
        "description": "Quality probe such as TDS (ppm), pH, turbidity (NTU), conductivity, or temperature.",
    },
    {
        "type_key": "custom",
        "display_name": "Custom / Future Sensor",
        "category": "custom",
        "default_unit": "unit",
        "allowed_units": ["unit", "L", "kL", "%", "cm", "m", "bar", "psi", "pH", "ppm", "bool", "C"],
        "value_min": None,
        "value_max": None,
        "description": "Generic extensible sensor definition for future custom hardware gadgets.",
    },
]


def run_safe_migrations() -> None:
    """Safely add newly introduced nullable/defaulted columns on existing SQLite tables without data loss."""
    if not settings.DATABASE_URL.startswith("sqlite"):
        return

    column_additions: dict[str, list[tuple[str, str]]] = {
        "buildings": [
            ("latitude", "FLOAT"),
            ("longitude", "FLOAT"),
        ],
        "water_readings": [
            ("source", "VARCHAR(30) NOT NULL DEFAULT 'manual'"),
        ],
        "alerts": [
            ("device_id", "INTEGER REFERENCES iot_devices(id) ON DELETE SET NULL"),
            ("sensor_id", "INTEGER REFERENCES iot_sensors(id) ON DELETE SET NULL"),
            ("tank_id", "INTEGER REFERENCES water_tanks(id) ON DELETE SET NULL"),
            ("pipeline_id", "INTEGER REFERENCES pipelines(id) ON DELETE SET NULL"),
            ("event_key", "VARCHAR(160)"),
        ],
    }

    with engine.begin() as conn:
        for table_name, cols in column_additions.items():
            existing_rows = conn.execute(text(f"PRAGMA table_info({table_name})")).fetchall()
            if not existing_rows:
                continue
            existing_cols = {row[1] for row in existing_rows}
            for col_name, col_def in cols:
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}"))


def ensure_default_sensor_types(db: Session) -> None:
    for spec in BUILTIN_SENSOR_TYPES:
        existing = (
            db.query(SensorTypeDefinition)
            .filter(SensorTypeDefinition.type_key == spec["type_key"])
            .first()
        )
        if not existing:
            db.add(
                SensorTypeDefinition(
                    type_key=spec["type_key"],
                    display_name=spec["display_name"],
                    category=spec["category"],
                    default_unit=spec["default_unit"],
                    allowed_units_json=json.dumps(spec["allowed_units"]),
                    value_min=spec["value_min"],
                    value_max=spec["value_max"],
                    description=spec["description"],
                    is_builtin=True,
                )
            )
    db.commit()


def ensure_default_settings(db: Session) -> None:
    for key, value in DEFAULT_SETTINGS.items():
        existing = db.query(ApplicationSetting).filter(ApplicationSetting.setting_key == key).first()
        if not existing:
            db.add(ApplicationSetting(setting_key=key, setting_value=value))
    db.commit()


def ensure_initial_admin(
    db: Session,
    name: str | None = None,
    email: str | None = None,
    password: str | None = None,
) -> User | None:
    existing_admin = db.query(User).filter(User.role == "admin").first()
    if existing_admin:
        return existing_admin

    admin_email = (email or settings.INITIAL_ADMIN_EMAIL).strip().lower()
    admin_name = (name or settings.INITIAL_ADMIN_NAME).strip()
    admin_password = password or settings.INITIAL_ADMIN_PASSWORD

    if not admin_password:
        return None

    admin_user = User(
        full_name=admin_name,
        email=admin_email,
        hashed_password=hash_password(admin_password),
        role="admin",
        is_active=True,
    )
    db.add(admin_user)
    db.commit()
    db.refresh(admin_user)
    return admin_user


def init_database(interactive_admin: bool = False) -> None:
    Base.metadata.create_all(bind=engine)
    run_safe_migrations()
    db = SessionLocal()
    try:
        ensure_default_settings(db)
        ensure_default_sensor_types(db)
        admin = ensure_initial_admin(db)
        if admin is None and interactive_admin:
            print("No administrator account found and INITIAL_ADMIN_PASSWORD is not set.")
            email = input(f"Admin email [{settings.INITIAL_ADMIN_EMAIL}]: ").strip() or settings.INITIAL_ADMIN_EMAIL
            name = input(f"Admin full name [{settings.INITIAL_ADMIN_NAME}]: ").strip() or settings.INITIAL_ADMIN_NAME
            pw = getpass.getpass("Enter initial admin password (min 8 chars): ")
            if len(pw) < 8:
                raise ValueError("Password must be at least 8 characters.")
            admin = ensure_initial_admin(db, name=name, email=email, password=pw)
        if admin:
            print(f"Database initialized. Admin ready: {admin.email}")
        else:
            print("Database tables & default settings initialized (no admin seeded because INITIAL_ADMIN_PASSWORD is unset).")
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Initialize JalRakshak SQLite database")
    parser.add_argument("--interactive", action="store_true", help="Prompt for initial admin password if not in env")
    args = parser.parse_args()
    init_database(interactive_admin=args.interactive)
