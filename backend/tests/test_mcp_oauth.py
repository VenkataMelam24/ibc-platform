"""OAuth sign-in for /mcp (claude.ai / Claude Desktop custom connectors), end to end over HTTP:
register -> authorize -> consent in the web app -> token -> /mcp -> refresh -> revoke/disconnect."""

import base64
import hashlib
import secrets
import unittest
import uuid
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
from sqlalchemy import delete, select

from app.core.security import create_access_token
from app.db.session import SessionLocal
from app.main import app
from app.models.audit_log import AuditLog
from app.models.mcp_access_token import McpAccessToken
from app.models.mcp_oauth import McpOAuthClient
from app.models.user import User, UserRole, UserStatus
from tests.test_stock_ledger import _database_available

REDIRECT = "https://claude.ai/api/mcp/auth_callback"
MCP_HEADERS = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}


def _pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    return verifier, challenge


@unittest.skipUnless(_database_available(), "local Postgres not available")
class McpOAuthTests(unittest.TestCase):
    """Runs against the local database through the real app (the OAuth provider opens its own
    sessions, so this test creates its own users and clients and deletes them afterwards)."""

    @classmethod
    def setUpClass(cls) -> None:
        # The MCP session manager runs once per process, so all tests share one client.
        cls.http = TestClient(app, base_url="http://localhost:8000")
        cls.http.__enter__()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.http.__exit__(None, None, None)

    def setUp(self) -> None:
        self.client_ids: list[str] = []
        self.user_ids: list[uuid.UUID] = []
        self.manager = self._user(UserRole.BRANCH_MANAGER, mcp_enabled=True)

    def tearDown(self) -> None:
        with SessionLocal() as db:
            if self.client_ids:
                db.execute(delete(McpOAuthClient).where(McpOAuthClient.client_id.in_(self.client_ids)))
            if self.user_ids:
                db.execute(delete(AuditLog).where(AuditLog.actor_user_id.in_(self.user_ids)))
                db.execute(delete(User).where(User.id.in_(self.user_ids)))
            db.commit()

    # helpers -----------------------------------------------------------------

    def _user(self, role: UserRole, mcp_enabled: bool) -> User:
        with SessionLocal() as db:
            user = User(
                full_name="OAuth Test",
                email=f"oauth-test-{uuid.uuid4().hex[:10]}@example.test",
                role=role,
                status=UserStatus.ACTIVE,
                is_active=True,
                mcp_enabled=mcp_enabled,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            self.user_ids.append(user.id)
            return user

    def _web(self, user: User) -> dict[str, str]:
        jwt = create_access_token({"sub": str(user.id), "role": user.role.value, "email": user.email})
        return {"Authorization": f"Bearer {jwt}"}

    def _register(self) -> dict:
        response = self.http.post(
            "/register",
            json={
                "client_name": "Claude",
                "redirect_uris": [REDIRECT],
                "grant_types": ["authorization_code", "refresh_token"],
                "response_types": ["code"],
                "token_endpoint_auth_method": "none",
            },
        )
        self.assertEqual(response.status_code, 201, response.text)
        info = response.json()
        self.client_ids.append(info["client_id"])
        return info

    def _authorize(self, client_id: str, challenge: str, state: str = "s123") -> str:
        response = self.http.get(
            "/authorize",
            params={
                "response_type": "code",
                "client_id": client_id,
                "redirect_uri": REDIRECT,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "state": state,
                "scope": "ibc",
                "resource": "http://localhost:8000/mcp",
            },
            follow_redirects=False,
        )
        self.assertEqual(response.status_code, 302, response.text)
        location = response.headers["location"]
        self.assertTrue(location.startswith("http://localhost:5173/oauth/consent?request="), location)
        return parse_qs(urlparse(location).query)["request"][0]

    def _sign_in(self, user: User) -> tuple[dict, dict]:
        """The whole browser part: returns (client registration, token response)."""
        client = self._register()
        verifier, challenge = _pkce()
        request_id = self._authorize(client["client_id"], challenge)
        info = self.http.get(f"/api/oauth/consent/{request_id}", headers=self._web(user))
        self.assertEqual(info.status_code, 200, info.text)
        self.assertEqual(info.json()["client_name"], "Claude")
        self.assertEqual(info.json()["redirect_host"], "claude.ai")
        decided = self.http.post(f"/api/oauth/consent/{request_id}", json={"approve": True}, headers=self._web(user))
        self.assertEqual(decided.status_code, 200, decided.text)
        query = parse_qs(urlparse(decided.json()["redirect_url"]).query)
        self.assertEqual(query["state"], ["s123"])
        token = self.http.post(
            "/token",
            data={
                "grant_type": "authorization_code",
                "code": query["code"][0],
                "redirect_uri": REDIRECT,
                "client_id": client["client_id"],
                "code_verifier": verifier,
                "resource": "http://localhost:8000/mcp",
            },
        )
        self.assertEqual(token.status_code, 200, token.text)
        return client, token.json()

    def _tools(self, access_token: str):
        return self.http.post(
            "/mcp",
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
            headers={**MCP_HEADERS, "Authorization": f"Bearer {access_token}"},
        )

    # tests -------------------------------------------------------------------

    def test_discovery_metadata(self) -> None:
        unauth = self.http.post("/mcp", json={}, headers=MCP_HEADERS)
        self.assertEqual(unauth.status_code, 401)
        self.assertIn(
            'resource_metadata="http://localhost:8000/.well-known/oauth-protected-resource/mcp"',
            unauth.headers["www-authenticate"],
        )
        resource = self.http.get("/.well-known/oauth-protected-resource/mcp").json()
        self.assertEqual(resource["resource"], "http://localhost:8000/mcp")
        self.assertEqual(resource["authorization_servers"], ["http://localhost:8000/"])
        self.assertEqual(self.http.get("/.well-known/oauth-protected-resource").json(), resource)
        server = self.http.get("/.well-known/oauth-authorization-server").json()
        self.assertEqual(server["authorization_endpoint"], "http://localhost:8000/authorize")
        self.assertEqual(server["registration_endpoint"], "http://localhost:8000/register")
        self.assertEqual(server["code_challenge_methods_supported"], ["S256"])

    def test_full_sign_in_then_mcp_refresh_and_disconnect(self) -> None:
        client, token = self._sign_in(self.manager)
        self.assertTrue(token["access_token"].startswith("ibc_mcp_"))
        self.assertEqual(token["expires_in"], 3600)

        tools = self._tools(token["access_token"])
        self.assertEqual(tools.status_code, 200, tools.text)
        names = {tool["name"] for tool in tools.json()["result"]["tools"]}
        self.assertIn("add_item_to_branch_cart", names)

        # The code is single use.
        with SessionLocal() as db:
            row = db.scalar(select(McpAccessToken).where(McpAccessToken.oauth_client_id == client["client_id"]))
            self.assertEqual(row.user_id, self.manager.id)
            self.assertEqual(row.name, "Claude")

        refreshed = self.http.post(
            "/token",
            data={"grant_type": "refresh_token", "refresh_token": token["refresh_token"], "client_id": client["client_id"]},
        )
        self.assertEqual(refreshed.status_code, 200, refreshed.text)
        new = refreshed.json()
        self.assertNotEqual(new["access_token"], token["access_token"])
        # Rotation: the old access and refresh tokens stop working.
        self.assertEqual(self._tools(token["access_token"]).status_code, 401)
        reuse = self.http.post(
            "/token",
            data={"grant_type": "refresh_token", "refresh_token": token["refresh_token"], "client_id": client["client_id"]},
        )
        self.assertEqual(reuse.status_code, 400)
        self.assertEqual(self._tools(new["access_token"]).status_code, 200)

        connections = self.http.get("/api/oauth/connections", headers=self._web(self.manager)).json()
        self.assertEqual([c["client_id"] for c in connections], [client["client_id"]])
        gone = self.http.delete(f"/api/oauth/connections/{client['client_id']}", headers=self._web(self.manager))
        self.assertEqual(gone.status_code, 204)
        self.assertEqual(self._tools(new["access_token"]).status_code, 401)
        self.assertEqual(self.http.get("/api/oauth/connections", headers=self._web(self.manager)).json(), [])

        with SessionLocal() as db:
            actions = set(db.scalars(select(AuditLog.action).where(AuditLog.actor_user_id == self.manager.id)))
        self.assertTrue({"mcp.oauth.allow", "mcp.oauth.disconnect"} <= actions)

    def test_code_cannot_be_used_twice_or_without_the_right_verifier(self) -> None:
        client = self._register()
        verifier, challenge = _pkce()
        request_id = self._authorize(client["client_id"], challenge)
        decided = self.http.post(
            f"/api/oauth/consent/{request_id}", json={"approve": True}, headers=self._web(self.manager)
        )
        code = parse_qs(urlparse(decided.json()["redirect_url"]).query)["code"][0]
        form = {"grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT, "client_id": client["client_id"]}
        wrong = self.http.post("/token", data={**form, "code_verifier": secrets.token_urlsafe(48)})
        self.assertEqual(wrong.status_code, 400)
        ok = self.http.post("/token", data={**form, "code_verifier": verifier})
        self.assertEqual(ok.status_code, 200, ok.text)
        again = self.http.post("/token", data={**form, "code_verifier": verifier})
        self.assertEqual(again.status_code, 400)
        # The consent link cannot be answered twice either.
        twice = self.http.post(f"/api/oauth/consent/{request_id}", json={"approve": True}, headers=self._web(self.manager))
        self.assertEqual(twice.status_code, 410)

    def test_deny_and_claude_access_off(self) -> None:
        client = self._register()
        _, challenge = _pkce()
        request_id = self._authorize(client["client_id"], challenge)
        denied = self.http.post(
            f"/api/oauth/consent/{request_id}", json={"approve": False}, headers=self._web(self.manager)
        ).json()
        self.assertEqual(parse_qs(urlparse(denied["redirect_url"]).query)["error"], ["access_denied"])

        off = self._user(UserRole.BRANCH_MANAGER, mcp_enabled=False)
        request_id = self._authorize(client["client_id"], challenge)
        info = self.http.get(f"/api/oauth/consent/{request_id}", headers=self._web(off)).json()
        self.assertFalse(info["allowed"])
        result = self.http.post(f"/api/oauth/consent/{request_id}", json={"approve": True}, headers=self._web(off)).json()
        self.assertEqual(parse_qs(urlparse(result["redirect_url"]).query)["error"], ["access_denied"])

    def test_turning_claude_access_off_stops_oauth_tokens(self) -> None:
        _, token = self._sign_in(self.manager)
        self.assertEqual(self._tools(token["access_token"]).status_code, 200)
        with SessionLocal() as db:
            db.get(User, self.manager.id).mcp_enabled = False
            db.commit()
        self.assertEqual(self._tools(token["access_token"]).status_code, 401)

    def test_unregistered_redirect_and_plain_http_are_refused(self) -> None:
        client = self._register()
        _, challenge = _pkce()
        bad = self.http.get(
            "/authorize",
            params={
                "response_type": "code",
                "client_id": client["client_id"],
                "redirect_uri": "https://evil.example/callback",
                "code_challenge": challenge,
                "code_challenge_method": "S256",
            },
            follow_redirects=False,
        )
        self.assertEqual(bad.status_code, 400)
        http_redirect = self.http.post(
            "/register",
            json={"client_name": "x", "redirect_uris": ["http://evil.example/cb"], "token_endpoint_auth_method": "none"},
        )
        self.assertEqual(http_redirect.status_code, 400)


if __name__ == "__main__":
    unittest.main()
