from datetime import date, datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator


# --- Auth & Users ---
class UserRegister(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=180)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        v = v.strip().lower()
        if "@" not in v or "." not in v.split("@")[-1]:
            raise ValueError("Invalid email address format")
        return v


class UserCreateByAdmin(UserRegister):
    role: Literal["admin", "staff"] = "staff"
    is_active: bool = True


class UserUpdateByAdmin(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=120)
    role: Optional[Literal["admin", "staff"]] = None
    is_active: Optional[bool] = None
    password: Optional[str] = Field(None, min_length=8, max_length=128)


class ProfileUpdate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=128)


class UserLogin(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class UserOut(BaseModel):
    id: int
    full_name: str
    email: str
    role: str
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- Buildings ---
BUILDING_TYPES = [
    "School",
    "College",
    "Office",
    "Residential Society",
    "Hospital",
    "Commercial Building",
    "Other",
]


class BuildingBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    address: str = Field(..., min_length=3, max_length=300)
    building_type: Literal[
        "School",
        "College",
        "Office",
        "Residential Society",
        "Hospital",
        "Commercial Building",
        "Other",
    ]
    floors: int = Field(..., ge=1, le=200)
    assigned_staff_id: Optional[int] = None
    daily_usage_limit: float = Field(..., gt=0, le=10_000_000)
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)


class BuildingCreate(BuildingBase):
    pass


class BuildingUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=150)
    address: Optional[str] = Field(None, min_length=3, max_length=300)
    building_type: Optional[
        Literal[
            "School",
            "College",
            "Office",
            "Residential Society",
            "Hospital",
            "Commercial Building",
            "Other",
        ]
    ] = None
    floors: Optional[int] = Field(None, ge=1, le=200)
    assigned_staff_id: Optional[int] = None
    daily_usage_limit: Optional[float] = Field(None, gt=0, le=10_000_000)
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)


class BuildingOut(BuildingBase):
    id: int
    created_at: datetime
    assigned_staff_name: Optional[str] = None
    meter_count: int = 0
    total_consumption: float = 0.0
    today_consumption: float = 0.0
    active_alerts: int = 0
    latest_score: Optional[float] = None

    model_config = {"from_attributes": True}


# --- Water Meters ---
class MeterBase(BaseModel):
    meter_number: str = Field(..., min_length=2, max_length=60)
    meter_name: str = Field(..., min_length=2, max_length=150)
    building_id: int
    installation_date: date
    meter_type: Literal["Cumulative", "Direct"] = "Cumulative"
    unit: Literal["L", "kL"] = "L"
    status: Literal["Active", "Inactive", "Maintenance"] = "Active"


class MeterCreate(MeterBase):
    pass


class MeterUpdate(BaseModel):
    meter_number: Optional[str] = Field(None, min_length=2, max_length=60)
    meter_name: Optional[str] = Field(None, min_length=2, max_length=150)
    building_id: Optional[int] = None
    installation_date: Optional[date] = None
    meter_type: Optional[Literal["Cumulative", "Direct"]] = None
    unit: Optional[Literal["L", "kL"]] = None
    status: Optional[Literal["Active", "Inactive", "Maintenance"]] = None


class MeterOut(MeterBase):
    id: int
    created_at: datetime
    building_name: Optional[str] = None
    latest_reading_value: Optional[float] = None
    latest_reading_date: Optional[date] = None
    total_consumption: float = 0.0

    model_config = {"from_attributes": True}


# --- Water Readings ---
class ReadingCreate(BaseModel):
    meter_id: int
    reading_value: float = Field(..., ge=0)
    reading_date: date
    remarks: Optional[str] = Field(None, max_length=500)
    is_reset: bool = False
    source: Literal["manual", "sensor", "import", "simulation"] = "manual"


class ReadingUpdate(BaseModel):
    reading_value: Optional[float] = Field(None, ge=0)
    reading_date: Optional[date] = None
    remarks: Optional[str] = Field(None, max_length=500)
    is_reset: Optional[bool] = None


class ReadingOut(BaseModel):
    id: int
    meter_id: int
    meter_number: Optional[str] = None
    meter_name: Optional[str] = None
    meter_type: Optional[str] = None
    meter_unit: Optional[str] = None
    building_id: Optional[int] = None
    building_name: Optional[str] = None
    reading_value: float
    consumption: float
    reading_date: date
    remarks: Optional[str] = None
    is_reset: bool
    source: str = "manual"
    recorded_by: Optional[int] = None
    recorded_by_name: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ImportRowError(BaseModel):
    row: int
    meter_number: Optional[str] = None
    reading_date: Optional[str] = None
    error: str


class ImportResult(BaseModel):
    total_rows: int
    imported_count: int
    failed_count: int
    errors: list[ImportRowError]
    alerts_generated: int = 0


# --- Alerts ---
class AlertOut(BaseModel):
    id: int
    building_id: int
    building_name: Optional[str] = None
    meter_id: Optional[int] = None
    meter_name: Optional[str] = None
    meter_number: Optional[str] = None
    device_id: Optional[int] = None
    sensor_id: Optional[int] = None
    tank_id: Optional[int] = None
    tank_name: Optional[str] = None
    pipeline_id: Optional[int] = None
    pipeline_name: Optional[str] = None
    event_key: Optional[str] = None
    alert_type: str
    severity: str
    description: str
    status: str
    resolution_notes: Optional[str] = None
    created_at: datetime
    resolved_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class AlertActionRequest(BaseModel):
    resolution_notes: Optional[str] = Field(None, max_length=500)


# --- Conservation Scores ---
class ConservationScoreOut(BaseModel):
    id: int
    building_id: int
    building_name: Optional[str] = None
    score: float
    category: str
    score_breakdown: dict[str, Any]
    suggestions: list[str]
    calculation_date: date

    model_config = {"from_attributes": True}


# --- Water Saving Tips ---
TIP_CATEGORIES = ["Home", "School", "Office", "Building Management", "General Conservation"]


class TipCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    description: str = Field(..., min_length=10, max_length=1500)
    category: Literal["Home", "School", "Office", "Building Management", "General Conservation"]


class TipUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=3, max_length=160)
    description: Optional[str] = Field(None, min_length=10, max_length=1500)
    category: Optional[
        Literal["Home", "School", "Office", "Building Management", "General Conservation"]
    ] = None


class TipOut(TipCreate):
    id: int
    created_at: datetime

    model_config = {"from_attributes": True}


# --- Settings ---
class SettingsUpdate(BaseModel):
    settings: dict[str, str]
