"""Diet / allergen / budget rules. Pure functions: no I/O, enforced by the service layer for REST and MCP alike."""
import re
from dataclasses import dataclass, field
from typing import Any, Iterable

from ..errors import ServiceError

CANONICAL_ALLERGENS = ("dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish")
DIETS = ("veg", "jain", "eggetarian", "nonveg", "anything")

# Keys are letters-only, lower case. "nuts" maps to BOTH nut keys on purpose: a user who says "no nuts"
# is not distinguishing peanuts (a legume) from tree nuts, and over-excluding is the safe error.
_SYN: dict[str, tuple[str, ...]] = {}
for _canon, _words in {
    ("peanut",): "peanut peanuts groundnut groundnuts moongphali monkeynut",
    ("tree_nut",): "treenut treenuts almond almonds cashew cashews walnut walnuts pistachio pistachios hazelnut hazelnuts pecan kaju badam",
    ("peanut", "tree_nut"): "nut nuts nutallergy",
    ("dairy",): "dairy milk lactose cheese butter ghee curd yogurt yoghurt cream paneer whey",
    ("gluten",): "gluten wheat maida barley rye atta",
    ("soy",): "soy soya soybean soybeans soyabean",
    ("egg",): "egg eggs",
    ("shellfish",): "shellfish prawn prawns shrimp shrimps crab crabs lobster seafood crustacean crustaceans",
}.items():
    for _w in _words.split():
        _SYN[_w] = _canon
for _c in CANONICAL_ALLERGENS:
    _SYN[_c.replace("_", "")] = (_c,)

_NOISE = {"no", "free", "allergy", "allergic", "to", "allergen", "allergens", "intolerance", "intolerant", "without", "any"}


def normalize_allergen(word: str) -> set[str] | None:
    """Map a user word to canonical keys. None = unrecognised (never silently dropped by callers)."""
    parts = [p for p in re.split(r"[^a-z]+", (word or "").lower()) if p and p not in _NOISE]
    key = "".join(parts)
    if key in _SYN:
        return set(_SYN[key])
    if key.endswith("s") and key[:-1] in _SYN:
        return set(_SYN[key[:-1]])
    return None


def normalize_allergens(words: Iterable[str]) -> tuple[set[str], list[str]]:
    """Return (canonical keys, unrecognised words). Comma/'and' separated strings are split."""
    keys: set[str] = set()
    unknown: list[str] = []
    for w in words or []:
        for piece in re.split(r",|&|\band\b|/", str(w)):
            if not piece.strip():
                continue
            m = normalize_allergen(piece)
            if m is None:
                unknown.append(piece.strip())
            else:
                keys |= m
    return keys, unknown


def require_known_allergens(words: Iterable[str]) -> set[str]:
    keys, unknown = normalize_allergens(words)
    if unknown:
        raise ServiceError(
            "UNKNOWN_ALLERGEN",
            f"I don't recognise the allergen(s) {unknown}. Ask the user which of {list(CANONICAL_ALLERGENS)} they mean; "
            "do not drop the constraint.", status=422, unknown=unknown, supported=list(CANONICAL_ALLERGENS))
    return keys


def clean_custom_allergens(words: Iterable[str]) -> list[str]:
    """Free-text allergens the user typed: lower-case letters/spaces, 2-30 chars, deduped, max 10."""
    out: list[str] = []
    for w in words or []:
        c = re.sub(r"\s+", " ", re.sub(r"[^a-z ]", "", str(w).lower())).strip()
        if len(c) < 2 or len(c) > 30:
            raise ServiceError("INVALID_ALLERGEN", f"'{w}' isn't a valid allergen name (2-30 letters).", status=422)
        if c not in out:
            out.append(c)
    if len(out) > 10:
        raise ServiceError("INVALID_ALLERGEN", "At most 10 custom allergens.", status=422)
    return out


def diet_allows(diet: str, dish: dict[str, Any]) -> bool:
    vt = dish.get("veg_type")
    if diet == "veg":
        return vt == "veg"
    if diet == "jain":
        return bool(dish.get("jain_friendly")) and vt == "veg"
    if diet == "eggetarian":
        return vt in ("veg", "egg")
    return True


@dataclass
class Constraints:
    """Everything a dish must satisfy for this user in this session (profile + chat-stated)."""
    diets: list[str] = field(default_factory=lambda: ["nonveg"])
    allergens: set[str] = field(default_factory=set)
    custom: set[str] = field(default_factory=set)  # free-text allergens; the menu has no tags for them, so best-effort name match

    def reasons(self, dish: dict[str, Any]) -> list[dict[str, str]]:
        out = [{"code": "ALLERGEN", "detail": f"contains {a}"} for a in sorted(self.allergens & set(dish.get("allergens", [])))]
        name = str(dish.get("name", "")).lower()
        out += [{"code": "ALLERGEN", "detail": f"may contain {c} (your custom allergen, matched on dish name)"}
                for c in sorted(self.custom) if re.search(rf"\b{re.escape(c)}s?\b", name)]
        for d in self.diets:
            if not diet_allows(d, dish):
                out.append({"code": "DIET", "detail": f"not suitable for a {d} diet ({dish.get('veg_type')}"
                            + (", not Jain-friendly)" if d == "jain" and not dish.get("jain_friendly") else ")")})
                break
        return out

    def safe(self, dish: dict[str, Any]) -> bool:
        return not self.reasons(dish)


def build_constraints(user: dict[str, Any], extra_allergens: Iterable[str] = (), extra_diet: str | None = None,
                      session: dict[str, Any] | None = None) -> Constraints:
    """Profile + call extras + sticky session constraints stored on the cart. Chat-stated diets may only tighten."""
    allergens = set(require_known_allergens(user.get("allergens", [])))
    allergens |= require_known_allergens(extra_allergens or [])
    allergens |= set((session or {}).get("allergens", []))
    diets = [user.get("diet", "nonveg")]
    for d in (extra_diet, (session or {}).get("diet")):
        if d:
            if d not in DIETS:
                raise ServiceError("INVALID_DIET", f"diet must be one of {list(DIETS)}", status=422)
            if d not in ("nonveg", "anything") and d not in diets:
                diets.append(d)
    return Constraints(diets=diets, allergens=allergens, custom=set(user.get("custom_allergens") or []))


def violation_error(reasons_by_dish: list[tuple[dict[str, Any], list[dict[str, str]]]],
                    suggestions: list[dict[str, Any]] | None = None) -> ServiceError:
    allergen = any(r["code"] == "ALLERGEN" for _, rs in reasons_by_dish for r in rs)
    items = [{"dish_id": d["id"], "name": d["name"], "reasons": rs} for d, rs in reasons_by_dish]
    detail = "; ".join(f"{d['name']}: " + ", ".join(r["detail"] for r in rs) for d, rs in reasons_by_dish)
    return ServiceError("ALLERGEN_VIOLATION" if allergen else "DIET_VIOLATION",
                        f"Blocked for your profile/session constraints: {detail}.",
                        status=409, violations=items, suggestions=suggestions or [])


def budget_status(total: int, budget: int) -> dict[str, Any]:
    return {"budget": budget, "total": total, "over_budget": total > budget, "over_by": max(0, total - budget)}
