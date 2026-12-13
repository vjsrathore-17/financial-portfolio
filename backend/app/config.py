from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(ROOT / ".env", ".env"), extra="ignore")

    database_url: str = "postgresql+psycopg://portfolio:portfolio@localhost:5432/portfolio"
    secret_key: str = "dev-only-change-me"
    cookie_secure: bool = False
    access_token_minutes: int = 15
    refresh_token_days: int = 14
    access_cookie: str = "fp_access"
    refresh_cookie: str = "fp_refresh"


settings = Settings()
