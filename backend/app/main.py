from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.app_settings import router as app_settings_router
from app.api.auth import router as auth_router
from app.api.availability_reminders import router as availability_reminders_router
from app.api.audit_logs import router as audit_logs_router
from app.api.branch_audits import router as branch_audits_router
from app.api.branch_manager_staff import router as branch_manager_staff_router
from app.api.branches import router as branches_router
from app.api.dashboard import router as dashboard_router
from app.api.health import router as health_router
from app.api.hire_requests import router as hire_requests_router
from app.api.inventory import router as inventory_router
from app.api.notifications import router as notifications_router
from app.api.operations_manager import router as operations_manager_router
from app.api.ops_roster import router as ops_roster_router
from app.api.operations_history import router as operations_history_router
from app.api.operations_overview import router as operations_overview_router
from app.api.roster import router as roster_router
from app.api.roster import staff_router as staff_roster_router
from app.api.search import router as search_router
from app.api.stock import router as stock_router
from app.api.staff_availability import router as staff_availability_router
from app.api.staff_attendance import router as staff_attendance_router
from app.api.staff_me import router as staff_me_router
from app.api.store_status import router as store_status_router
from app.api.users import router as users_router
from app.api.alexa import router as alexa_router, skill_router as alexa_skill_router
from app.api.workwear_requests import router as workwear_requests_router
from app.api.mcp_oauth import router as mcp_oauth_router
from app.core.config import settings
from app.mcp_server import alexa_mcp, build_alexa_asgi_app, build_mcp_asgi_app, build_oauth_routes, mcp
from app.services.availability_reminder_scheduler import (
    start_availability_reminder_scheduler,
    stop_availability_reminder_scheduler,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    start_availability_reminder_scheduler()
    try:
        async with mcp.session_manager.run(), alexa_mcp.session_manager.run():
            yield
    finally:
        await stop_availability_reminder_scheduler()

app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

settings.UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=settings.UPLOADS_DIR), name="uploads")

# MCP endpoint for Claude and the Alexa agent (see app/mcp_server.py).
mcp_asgi_app = build_mcp_asgi_app()
app.mount("/mcp", mcp_asgi_app, name="mcp")
# Alexa: voice tools only, Alexa tokens (every active user).
app.mount("/alexa/mcp", build_alexa_asgi_app(), name="alexa_mcp")
# OAuth sign-in for /mcp (claude.ai and Claude Desktop custom connectors): /authorize, /token,
# /register, /revoke and the /.well-known metadata, from the MCP SDK.
app.router.routes.extend(build_oauth_routes())


@app.middleware("http")
async def _mcp_without_trailing_slash(request, call_next):
    # Serve /mcp as well as /mcp/ (MCP clients use the URL exactly as configured).
    if request.scope["path"] in ("/mcp", "/alexa/mcp"):
        request.scope["path"] += "/"
        request.scope["raw_path"] = request.scope["path"].encode()
    return await call_next(request)

app.include_router(health_router)
app.include_router(app_settings_router)
app.include_router(auth_router)
app.include_router(branches_router)
app.include_router(dashboard_router)
app.include_router(users_router)
app.include_router(alexa_router)
app.include_router(alexa_skill_router)
app.include_router(store_status_router)
app.include_router(staff_availability_router)
app.include_router(staff_attendance_router)
app.include_router(staff_me_router)
app.include_router(operations_overview_router)
app.include_router(audit_logs_router)
app.include_router(operations_manager_router)
app.include_router(ops_roster_router)
app.include_router(operations_history_router)
app.include_router(branch_audits_router)
app.include_router(branch_manager_staff_router)
app.include_router(notifications_router)
app.include_router(hire_requests_router)
app.include_router(availability_reminders_router)
app.include_router(workwear_requests_router)
app.include_router(roster_router)
app.include_router(staff_roster_router)
app.include_router(inventory_router)
app.include_router(search_router)
app.include_router(stock_router)
app.include_router(mcp_oauth_router)


# Web app (Azure): serve the built React app for every path the API does not own.
# Registered last, so API routes and mounts always win.
_API_PREFIXES = (
    "api", "alexa", "mcp", "uploads", "health", "docs", "redoc", "openapi.json",
    ".well-known", "authorize", "token", "register", "revoke",
)
_frontend_dist = settings.FRONTEND_DIST_DIR
if _frontend_dist is not None and (_frontend_dist / "index.html").is_file():
    _frontend_root = _frontend_dist.resolve()

    @app.get("/{full_path:path}", include_in_schema=False)
    def _serve_frontend(full_path: str):
        if full_path.split("/", 1)[0] in _API_PREFIXES:
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = (_frontend_root / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(_frontend_root):
            return FileResponse(candidate)
        # React Router paths (/staff/stock, /login, ...) all load index.html.
        return FileResponse(_frontend_root / "index.html", headers={"Cache-Control": "no-cache"})
