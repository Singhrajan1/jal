import argparse
import getpass
from sqlalchemy.orm import Session
from app.auth import hash_password
from app.config import settings
from app.database import Base, SessionLocal, engine
from app.models import ApplicationSetting, User

DEFAULT_SETTINGS = {
    "sudden_increase_threshold_pct": "30",
    "possible_leakage_consecutive_days": "3",
    "missing_reading_days": "2",
    "high_usage_multiplier": "1.0",
    "preferred_unit": "L",
    "organization_name": "JalRakshak Smart Campus",
    "auto_evaluate_alerts": "true",
}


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
    db = SessionLocal()
    try:
        ensure_default_settings(db)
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
