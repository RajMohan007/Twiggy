import httpx
import pytest

from app.main import create_app


@pytest.fixture
async def client(db):
    app = create_app()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        yield c


async def token(c, **body):
    r = await c.post("/api/eval/token", json={"city": "Bengaluru", **body})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


async def test_auth_and_eval_token(client):
    assert (await client.get("/api/profile")).status_code == 401
    r = await client.get("/api/profile", headers={"Authorization": "Bearer junk"})
    assert r.status_code == 401 and r.headers["www-authenticate"] == "Bearer"
    h = await token(client, diet="veg", allergens=["Peanuts", "milk"], city="bengaluru", budget=300)
    p = (await client.get("/api/profile", headers=h)).json()
    assert p["diet"] == "veg" and p["allergens"] == ["dairy", "peanut"] and p["default_budget"] == 300 and p["address"]["city"] == "Bengaluru"
    assert (await client.post("/api/eval/token", json={"city": "Atlantis"})).status_code == 422
    assert (await client.post("/api/eval/token", json={"city": "Pune", "allergens": ["kryptonite"]})).status_code == 422


async def test_signup_login_profile(client):
    body = {"email": "a@b.co", "password": "secret1", "name": "A", "address": {"city": "Pune", "lat": 18.5, "lng": 73.8}, "diet": "jain"}
    assert (await client.post("/api/auth/signup", json=body)).status_code == 201
    assert (await client.post("/api/auth/signup", json=body)).status_code == 409
    assert (await client.post("/api/auth/login", json={"email": "a@b.co", "password": "bad"})).status_code == 401
    t = (await client.post("/api/auth/login", json={"email": "a@b.co", "password": "secret1"})).json()["token"]
    h = {"Authorization": f"Bearer {t}"}
    r = await client.put("/api/profile", json={"allergens": ["wheat"], "default_budget": 250}, headers=h)
    assert r.json()["allergens"] == ["gluten"] and r.json()["default_budget"] == 250


async def test_full_rest_flow_and_isolation(client, db):
    a, b = await token(client), await token(client)
    d = await db.dishes.find_one({"restaurant_id": "R001"})
    r = await client.post("/api/cart/items", json={"dish_id": d["id"], "quantity": 2}, headers=a)
    assert r.status_code == 200 and r.json()["total"] == d["price"] * 2
    assert (await client.get("/api/cart", headers=b)).json()["items"] == []
    pv = (await client.post("/api/orders/preview", headers=a)).json()
    assert (await client.post("/api/orders", json={"confirmation_id": "cnf_x"}, headers=a)).json()["error_code"] == "CONFIRMATION_INVALID"
    assert pv["requires_budget_ack"]  # 2 x 343 is over the default 500 budget
    r = await client.post("/api/orders", json={"confirmation_id": pv["confirmation_id"]}, headers=a)
    assert r.status_code == 409 and r.json()["error_code"] == "BUDGET_ACK_REQUIRED"
    o = (await client.post("/api/orders", json={"confirmation_id": pv["confirmation_id"], "budget_ack": True}, headers=a)).json()["order"]
    assert (await client.get(f"/api/orders/{o['id']}", headers=b)).status_code == 404
    assert (await client.post(f"/api/orders/{o['id']}/cancel", headers=b)).status_code == 404
    assert (await client.post(f"/api/orders/{o['id']}/cancel", headers=a)).json()["status"] == "CANCELLED"
    assert (await client.get("/api/orders", headers=a)).json()["orders"][0]["id"] == o["id"]
    m = (await client.get("/api/restaurants/R001/menu?veg_only=true", headers=a)).json()
    assert m["dishes"] and all(x["veg_type"] == "veg" for x in m["dishes"])
    assert (await client.get("/healthz")).json()["status"] == "ok"


async def test_signup_normalizes_name_and_phone(client):
    base = {"email": "p@q.co", "password": "secret1", "name": "rAHUL   kumar"}
    for bad in ["12345", "5123456789", "+91 98765 4321", "3245678ryiu"]:
        assert (await client.post("/api/auth/signup", json={**base, "phone": bad})).status_code == 422
    assert (await client.post("/api/auth/signup", json={**base, "email": "not-an-email", "phone": "9876543210"})).status_code == 422
    assert (await client.post("/api/auth/signup", json={**base, "phone": "91 98765-43210"})).status_code == 201
    t = (await client.post("/api/auth/login", json={"email": "p@q.co", "password": "secret1"})).json()["token"]
    p = (await client.get("/api/profile", headers={"Authorization": f"Bearer {t}"})).json()
    assert p["name"] == "Rahul Kumar" and p["phone"] == "+919876543210" and p["onboarded"] is False


async def test_order_for_someone_else_and_back(client):
    body = {"email": "r@s.co", "password": "secret1", "name": "R"}
    assert (await client.post("/api/auth/signup", json=body)).status_code == 201
    t = (await client.post("/api/auth/login", json=body)).json()["token"]
    h = {"Authorization": f"Bearer {t}"}
    home = {"line": "Flat 1, Indiranagar", "city": "Bengaluru", "lat": 12.97, "lng": 77.64}
    assert (await client.put("/api/profile", json={"address": home}, headers=h)).json()["home_address"] == home
    pune = {"line": "Flat 9, Baner", "city": "Pune", "lat": 18.56, "lng": 73.78}
    assert (await client.put("/api/profile", json={"address": pune, "address_for": "other"}, headers=h)).status_code == 422
    r = (await client.put("/api/profile", json={"address": pune, "address_for": "other", "recipient": {"name": "priya SHARMA", "phone": "98765 43210"}}, headers=h)).json()
    assert r["address"]["city"] == "Pune" and r["home_address"] == home and r["recipient"] == {"name": "Priya Sharma", "phone": "+919876543210"}
    r = (await client.put("/api/profile", json={"address": pune, "address_for": "explore"}, headers=h)).json()
    assert r["recipient"] is None and r["home_address"] == home


async def test_exploring_blocks_ordering(client):
    body = {"email": "x@y.co", "password": "secret1", "name": "X"}
    await client.post("/api/auth/signup", json=body)
    h = {"Authorization": "Bearer " + (await client.post("/api/auth/login", json=body)).json()["token"]}
    pune = {"line": "Baner, Pune", "city": "Pune", "lat": 18.56, "lng": 73.78}
    assert (await client.put("/api/profile", json={"address": pune, "address_for": "explore"}, headers=h)).json()["exploring"] is True
    r = await client.post("/api/orders/preview", json={}, headers=h)
    assert r.status_code == 409 and r.json()["error_code"] == "EXPLORING_ONLY"
    assert (await client.put("/api/profile", json={"address": pune, "address_for": "me"}, headers=h)).json()["exploring"] is False
