# Helper (not a test): look up Clerk users / mint sign-in tickets without printing the secret
import sys
import requests
from dotenv import dotenv_values

S = dotenv_values("/app/backend/.env").get("CLERK_SECRET_KEY")
H = {"Authorization": f"Bearer {S}", "User-Agent": "lecturesnap-tests"}
C = "https://api.clerk.com/v1"

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "find":
        r = requests.get(f"{C}/users", params={"email_address": sys.argv[2]}, headers=H, timeout=30)
        for u in r.json():
            print(u["id"], [(e["email_address"], (e.get("verification") or {}).get("status")) for e in u["email_addresses"]])
    elif cmd == "ticket":
        r = requests.post(f"{C}/sign_in_tokens", json={"user_id": sys.argv[2], "expires_in_seconds": 3600}, headers=H, timeout=30)
        print(r.json()["token"])
