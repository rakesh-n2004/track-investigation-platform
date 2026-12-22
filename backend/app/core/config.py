from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "TRACK Investigation Platform API"
    ENVIRONMENT_MODE: str = "operational"
    DATABASE_URL: str
    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 480
    STORAGE_ROOT: str = "D:/PROJECTS/TRACK/storage"
    CORS_ORIGINS: str = "http://localhost:5173"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def originals_dir(self) -> Path:
        p = Path(self.STORAGE_ROOT) / "originals"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def derived_dir(self) -> Path:
        p = Path(self.STORAGE_ROOT) / "derived"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def reports_dir(self) -> Path:
        p = Path(self.STORAGE_ROOT) / "reports"
        p.mkdir(parents=True, exist_ok=True)
        return p


settings = Settings()