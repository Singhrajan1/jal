import os
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ["SECRET_KEY"] = "test-secret-key-for-jalrakshak-unit-tests-12345"

from app.auth import hash_password
from app.database import Base, get_db
from app.init_db import ensure_default_sensor_types, ensure_default_settings
from app.main import app
from app.models import User


@pytest.fixture()
def db_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _pragma(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    db = TestingSessionLocal()
    ensure_default_settings(db)
    ensure_default_sensor_types(db)
    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_session):
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def users_and_tokens(db_session, client):
    admin = User(
        full_name="Test Admin",
        email="admin@test.local",
        hashed_password=hash_password("AdminPass123!"),
        role="admin",
        is_active=True,
    )
    staff1 = User(
        full_name="Test Staff One",
        email="staff1@test.local",
        hashed_password=hash_password("StaffPass123!"),
        role="staff",
        is_active=True,
    )
    staff2 = User(
        full_name="Test Staff Two",
        email="staff2@test.local",
        hashed_password=hash_password("StaffPass123!"),
        role="staff",
        is_active=True,
    )
    db_session.add_all([admin, staff1, staff2])
    db_session.commit()
    db_session.refresh(admin)
    db_session.refresh(staff1)
    db_session.refresh(staff2)

    def get_token(email: str, password: str) -> str:
        res = client.post("/api/auth/login", json={"email": email, "password": password})
        assert res.status_code == 200
        return res.json()["access_token"]

    return {
        "admin": admin,
        "staff1": staff1,
        "staff2": staff2,
        "admin_headers": {"Authorization": f"Bearer {get_token('admin@test.local', 'AdminPass123!')}"},
        "staff1_headers": {"Authorization": f"Bearer {get_token('staff1@test.local', 'StaffPass123!')}"},
        "staff2_headers": {"Authorization": f"Bearer {get_token('staff2@test.local', 'StaffPass123!')}"},
    }
