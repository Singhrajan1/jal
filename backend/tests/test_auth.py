def test_register_login_and_me(client):
    reg = client.post(
        "/api/auth/register",
        json={"full_name": "New Staff", "email": "newstaff@test.local", "password": "Password123"},
    )
    assert reg.status_code == 201
    data = reg.json()
    assert data["user"]["role"] == "staff"
    token = data["access_token"]

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "newstaff@test.local"

    # Duplicate email rejected
    dup = client.post(
        "/api/auth/register",
        json={"full_name": "Dup", "email": "newstaff@test.local", "password": "Password123"},
    )
    assert dup.status_code == 400


def test_login_failures_and_protected_routes(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/buildings").status_code == 401

    bad = client.post("/api/auth/login", json={"email": "nobody@test.local", "password": "wrong"})
    assert bad.status_code == 401


def test_role_based_authorization(client, users_and_tokens):
    staff_headers = users_and_tokens["staff1_headers"]
    admin_headers = users_and_tokens["admin_headers"]

    # Staff cannot create building, meter, tip, or update settings
    assert client.post(
        "/api/buildings",
        json={
            "name": "Unauthorized Bldg",
            "address": "123 Street",
            "building_type": "Office",
            "floors": 2,
            "daily_usage_limit": 2000,
        },
        headers=staff_headers,
    ).status_code == 403

    assert client.get("/api/users", headers=staff_headers).status_code == 403
    assert client.put("/api/settings", json={"settings": {"preferred_unit": "kL"}}, headers=staff_headers).status_code == 403

    # Admin succeeds
    res = client.post(
        "/api/buildings",
        json={
            "name": "Admin Bldg",
            "address": "123 Street",
            "building_type": "Office",
            "floors": 3,
            "assigned_staff_id": users_and_tokens["staff1"].id,
            "daily_usage_limit": 3000,
        },
        headers=admin_headers,
    )
    assert res.status_code == 201
    b_id = res.json()["id"]

    # Staff1 can see assigned building, Staff2 cannot
    assert client.get(f"/api/buildings/{b_id}", headers=staff_headers).status_code == 200
    assert client.get(f"/api/buildings/{b_id}", headers=users_and_tokens["staff2_headers"]).status_code == 403
