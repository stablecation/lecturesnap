# Shared fixtures: Clerk token minting (secret loaded from backend/.env, never printed), test users, JPEG helper
import io
import os
import time

import pytest
import requests
from dotenv import dotenv_values

BASE_URL = dotenv_values("/app/frontend/.env")["REACT_APP_BACKEND_URL"].rstrip("/")
API = f"{BASE_URL}/api"
_SECRET = dotenv_values("/app/backend/.env").get("CLERK_SECRET_KEY")
CLERK = "https://api.clerk.com/v1"
UA = {"User-Agent": "lecturesnap-tests"}
USER_A = "user_3LUpaIo0cyjNJa7LZISUdDaVY9c"
USER_B_EMAIL = "student2+clerk_test@example.com"
USER_B_PASS = "Test-pass-67890!"


def _h():
    return {"Authorization": f"Bearer {_SECRET}", **UA}


class TokenMinter:
    def __init__(self, user_id):
        r = requests.post(f"{CLERK}/sessions", json={"user_id": user_id}, headers=_h(), timeout=30)
        r.raise_for_status()
        self.sid = r.json()["id"]
        self._tok, self._t = None, 0

    def token(self):
        if not self._tok or time.time() - self._t > 40:
            r = requests.post(f"{CLERK}/sessions/{self.sid}/tokens", headers=_h(), json={}, timeout=30)
            r.raise_for_status()
            self._tok, self._t = r.json()["jwt"], time.time()
        return self._tok

    def headers(self):
        return {"Authorization": f"Bearer {self.token()}"}


def ensure_user_b():
    r = requests.get(f"{CLERK}/users", params={"email_address": USER_B_EMAIL}, headers=_h(), timeout=30)
    r.raise_for_status()
    if r.json():
        return r.json()[0]["id"]
    r = requests.post(f"{CLERK}/users", headers=_h(), timeout=30,
                      json={"email_address": [USER_B_EMAIL], "password": USER_B_PASS, "first_name": "Second"})
    r.raise_for_status()
    return r.json()["id"]


@pytest.fixture(scope="session")
def user_a():
    if not _SECRET:
        pytest.skip("no clerk secret")
    return TokenMinter(USER_A)


@pytest.fixture(scope="session")
def user_b():
    return TokenMinter(ensure_user_b())


@pytest.fixture(scope="session")
def ext_key(user_a):
    r = requests.get(f"{API}/extension/key", headers=user_a.headers(), timeout=30)
    assert r.status_code == 200
    return r.json()["token"]


def make_jpeg(color=(30, 60, 30), size=(320, 180)):
    from PIL import Image, ImageDraw
    im = Image.new("RGB", size, color)
    ImageDraw.Draw(im).text((20, 20), "x^2 + y^2 = z^2", fill=(255, 255, 255))
    b = io.BytesIO()
    im.save(b, "JPEG")
    return b.getvalue()
