import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    APP_NAME: str = os.getenv("APP_NAME", "JalRakshak")
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{(BASE_DIR / 'jalrakshak.db').as_posix()}")
    SECRET_KEY: str = os.getenv("SECRET_KEY", "dev-insecure-key-replace-in-env-file-for-production")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "720"))
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
        if origin.strip()
    ]
    INITIAL_ADMIN_NAME: str = os.getenv("INITIAL_ADMIN_NAME", "System Administrator")
    INITIAL_ADMIN_EMAIL: str = os.getenv("INITIAL_ADMIN_EMAIL", "admin@jalrakshak.local")
    INITIAL_ADMIN_PASSWORD: str = os.getenv("INITIAL_ADMIN_PASSWORD", "")

    # Optional AI Assistant Configuration (backend-only; never expose keys to frontend)
    AI_PROVIDER: str = os.getenv("AI_PROVIDER", "auto").strip().lower()  # auto | gemini | openai | none
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "").strip()
    OPENAI_BASE_URL: str = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").strip().rstrip("/")
    OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()
    AI_TIMEOUT_SECONDS: float = float(os.getenv("AI_TIMEOUT_SECONDS", "15"))

    # IoT Telemetry & Hardware Communication Configuration
    IOT_RATE_LIMIT_PER_MINUTE: int = int(os.getenv("IOT_RATE_LIMIT_PER_MINUTE", "120"))
    IOT_DELAYED_THRESHOLD_SECONDS: int = int(os.getenv("IOT_DELAYED_THRESHOLD_SECONDS", "3600"))
    DEVICE_OFFLINE_MULTIPLIER: float = float(os.getenv("DEVICE_OFFLINE_MULTIPLIER", "2.0"))

    # Optional MQTT Broker Integration (hardware-independent; disabled unless configured)
    MQTT_ENABLED: bool = os.getenv("MQTT_ENABLED", "false").strip().lower() in ("true", "1", "yes")
    MQTT_BROKER_HOST: str = os.getenv("MQTT_BROKER_HOST", "").strip()
    MQTT_BROKER_PORT: int = int(os.getenv("MQTT_BROKER_PORT", "1883"))
    MQTT_USERNAME: str = os.getenv("MQTT_USERNAME", "").strip()
    MQTT_PASSWORD: str = os.getenv("MQTT_PASSWORD", "").strip()
    MQTT_USE_TLS: bool = os.getenv("MQTT_USE_TLS", "false").strip().lower() in ("true", "1", "yes")
    MQTT_TOPIC_PREFIX: str = os.getenv("MQTT_TOPIC_PREFIX", "jalrakshak/devices").strip().rstrip("/")

    # Map Provider (defaults to Leaflet + OpenStreetMap; extensible for Google Maps later)
    MAP_PROVIDER: str = os.getenv("MAP_PROVIDER", "leaflet_osm").strip().lower()
    GOOGLE_MAPS_API_KEY: str = os.getenv("GOOGLE_MAPS_API_KEY", "").strip()


settings = Settings()
