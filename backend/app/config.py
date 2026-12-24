"""Application settings (env-driven) and tunable constants."""
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", str(ROOT / ".env")), extra="ignore")

    # Infrastructure. "mongomock://" runs an in-memory DB (dev/tests only).
    mongo_url: str = "mongomock://"
    mongo_db: str = "twiggy"
    jwt_secret: str = "dev-secret-change-me"
    jwt_algorithm: str = "HS256"
    jwt_ttl_hours: int = 72
    cors_origins: str = "http://localhost:5173,http://localhost:3000"
    data_dir: str = str(ROOT / "data")
    seed_on_start: bool = True
    port: int = 8000
    internal_mcp_url: str = ""  # default: http://127.0.0.1:$PORT/mcp (Genie calls its own MCP endpoint)

    # ETA model: eta = prep + haversine_km / speed * 60 + buffer.
    # Calibrated so ~1/3 of dishes arrive within 30 min for a user at a city centroid.
    eta_speed_kmph: float = 30.0
    eta_buffer_minutes: float = 3.0

    # Guardrails.
    high_value_threshold: int = 2000
    default_budget: int = 500
    confirmation_ttl_seconds: int = 600
    place_order_per_minute: int = 5
    duplicate_order_window_seconds: int = 30
    max_line_quantity: int = 20
    delivery_fee: int = 0

    # Simulator: seconds per lifecycle step, divided by sim_speed.
    sim_speed: float = 1.0
    sim_step_seconds: str = "20,45,60,60"  # PLACED->ACCEPTED->PREPARING->OUT_FOR_DELIVERY->DELIVERED

    # LLM (any OpenAI-compatible endpoint). Examples in .env.example.
    llm_base_url: str = "https://api.groq.com/openai/v1"
    llm_api_key: str = ""
    llm_model: str = "llama-3.3-70b-versatile"
    llm_timeout_seconds: float = 60.0
    agent_max_steps: int = 12
    agent_turn_timeout_seconds: float = 120.0
    # Cost table, USD per 1M tokens (input, output). Estimates only.
    llm_price_in_per_m: float = 0.59
    llm_price_out_per_m: float = 0.79

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def step_seconds(self) -> list[float]:
        return [float(x) for x in self.sim_step_seconds.split(",")]


@lru_cache
def get_settings() -> Settings:
    return Settings()
