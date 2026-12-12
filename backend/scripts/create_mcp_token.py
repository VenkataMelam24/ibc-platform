"""Create (or revoke) an MCP access token for one user.

The token lets Claude or the Alexa agent act as that user through /mcp. It is shown once.
Keep it out of code and chat: put it in your MCP client's config or an environment variable.

Usage (from the backend folder):
    .venv/bin/python scripts/create_mcp_token.py manager@ibc.com "claude-desktop"
    .venv/bin/python scripts/create_mcp_token.py manager@ibc.com --revoke            # all tokens
    .venv/bin/python scripts/create_mcp_token.py manager@ibc.com "alexa" --revoke     # one name
    .venv/bin/python scripts/create_mcp_token.py manager@ibc.com "alexa" --out token.txt
    .venv/bin/python scripts/create_mcp_token.py staff02@ibc.com "kitchen" --kind alexa  # voice tools only

Claude tokens (default) work at /mcp and need Claude access (super admin, or turned on by one).
Alexa tokens work at /alexa/mcp for every active user, with the voice tools only.
"""

from pathlib import Path
import argparse
import os
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.append(str(BACKEND_DIR))

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.user import User
from app.services.mcp_token_service import McpAccessDisabled, create_mcp_token, revoke_mcp_tokens


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("email")
    parser.add_argument("name", nargs="?", default="default")
    parser.add_argument("--revoke", action="store_true")
    parser.add_argument("--kind", choices=["claude", "alexa"], default="claude")
    parser.add_argument("--out", help="write the token to this file (mode 600) instead of printing")
    args = parser.parse_args()

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == args.email))
        if user is None:
            raise SystemExit(f"No user {args.email}")
        if args.revoke:
            name = None if args.name == "default" and "--revoke" in sys.argv[2:3] else args.name
            print(f"Revoked {revoke_mcp_tokens(db, user, name)} token(s) for {args.email}")
            return
        try:
            token = create_mcp_token(db, user, args.name, kind=args.kind.upper())
        except McpAccessDisabled as exc:
            raise SystemExit(str(exc)) from None

    if args.out:
        out = Path(args.out)
        out.write_text(token + "\n")
        os.chmod(out, 0o600)
        print(f"Token for {args.email} ({args.name}) written to {out}")
    else:
        print(f"Token for {args.email} ({args.name}), shown once:\n{token}")


if __name__ == "__main__":
    main()
