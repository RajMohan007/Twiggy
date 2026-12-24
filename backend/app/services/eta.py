"""ETA = prep + haversine(user, restaurant) / speed + handoff buffer. Constants live in config."""
import math

from ..config import get_settings


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p = math.radians
    a = math.sin(p(lat2 - lat1) / 2) ** 2 + math.cos(p(lat1)) * math.cos(p(lat2)) * math.sin(p(lng2 - lng1) / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(a))


def travel_minutes(km: float) -> float:
    s = get_settings()
    return km / s.eta_speed_kmph * 60 + s.eta_buffer_minutes


def eta_minutes(prep_minutes: float, km: float) -> int:
    return int(math.ceil(prep_minutes + travel_minutes(km)))
