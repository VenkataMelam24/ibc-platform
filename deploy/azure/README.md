# IBC on Azure: one-month test deploy

One App Service (Linux, Python 3.13, B1) runs the API **and** serves the web app on the same
URL. One PostgreSQL Flexible Server (B1ms, free for 12 months on a free account) holds a
**fresh test database**. Main laptop data is never copied.

```
https://<APP>.azurewebsites.net/            -> web app (React)
https://<APP>.azurewebsites.net/api/...     -> API
https://<APP>.azurewebsites.net/alexa/skill -> Alexa skill endpoint
```

`/mcp` (Claude) and `/alexa/mcp` answer only hosts listed in `MCP_ALLOWED_HOSTS`. Leave it unset
to keep them closed. To let users add IBC to claude.ai / Claude Desktop (OAuth sign-in, see
`docs/MCP_AND_CLOUD.md`), set it to the app host:

```bash
az webapp config appsettings set -g $RG -n $APP --output none --settings \
  MCP_ALLOWED_HOSTS="${APP}.azurewebsites.net"
```

The OAuth endpoints (`/authorize`, `/token`, `/register`, `/.well-known/...`) use
`FRONTEND_BASE_URL` as their public address, so nothing else needs setting.

## 0. One-time setup on the laptop

```bash
brew install azure-cli
az login
```

Choose names. The app and DB names must be unique across Azure, so add a short suffix:

```bash
RG=ibc-test-rg
LOC=germanywestcentral          # if a create fails on the free account, try westeurope
APP=ibc-test-<suffix>
DB=ibc-test-db-<suffix>
```

## 1. Budget alert (do this first)

Portal → **Cost Management → Budgets → Add**. Set the amount to 20 (€/$) and alerts at 50%
and 100% to your email.

## 2. Database

Pick a long DB password with **letters and digits only**, so it needs no URL escaping. Type
it only in your own terminal.

```bash
read -s DBPASS            # type the password, press Enter (nothing is shown)
az group create -n $RG -l $LOC
az postgres flexible-server create -g $RG -n $DB -l $LOC \
  --tier Burstable --sku-name Standard_B1ms --storage-size 32 --version 16 \
  --admin-user ibcadmin --admin-password "$DBPASS" \
  --public-access 0.0.0.0 --database-name ibc
```

`--public-access 0.0.0.0` lets Azure services, including the app, reach the DB. Nothing else
can.

## 3. App Service

```bash
az appservice plan create -g $RG -n ibc-test-plan -l $LOC --is-linux --sku B1
az webapp create -g $RG -p ibc-test-plan -n $APP --runtime "PYTHON:3.13"
az webapp config set -g $RG -n $APP --always-on true \
  --startup-file "bash scripts/start_azure.sh"
```

App settings. These are the secrets, and they live only in Azure:

```bash
SECRET=$(python3 -c 'import secrets;print(secrets.token_urlsafe(48))')
read -s ANTHROPIC_KEY     # the IBC key from console.anthropic.com
az webapp config appsettings set -g $RG -n $APP --output none --settings \
  SCM_DO_BUILD_DURING_DEPLOYMENT=false \
  APP_ENV=production \
  DATABASE_URL="postgresql+psycopg://ibcadmin:${DBPASS}@${DB}.postgres.database.azure.com:5432/ibc?sslmode=require" \
  SECRET_KEY="$SECRET" \
  FRONTEND_DIST_DIR=web \
  UPLOADS_DIR=/home/uploads \
  FRONTEND_BASE_URL="https://${APP}.azurewebsites.net" \
  CORS_ORIGINS="https://${APP}.azurewebsites.net" \
  OCR_PROVIDER=ocrspace \
  ALEXA_SKILL_ID=amzn1.ask.skill.11b3d8b8-93fa-4317-a89a-7f07cb272340 \
  ALEXA_VERIFY_SIGNATURE=true \
  ANTHROPIC_API_KEY="$ANTHROPIC_KEY"
```

`--output none` keeps the values out of the terminal. Add `OCR_SPACE_API_KEY` the same way if
invoice OCR is needed.

Email (invites and password reset codes go out from the IBC Gmail with an app password). Type the
app password only in your own terminal:

```bash
read -s SMTP_PASS         # the Gmail app password
az webapp config appsettings set -g $RG -n $APP --output none --settings \
  SMTP_USERNAME=theindianbiryanicompany@gmail.com \
  SMTP_PASSWORD="$SMTP_PASS"
```

Without these, invites still show the link and code to the admin, but **forgot password sends
nothing** (with `APP_ENV=production` the code is never shown on screen, so nobody can reset
someone else's password).

## 4. Deploy the code

Push to the `dev` branch: GitHub Actions (`.github/workflows/deploy-azure.yml`) builds the web
app, installs the Python packages into the zip on Linux/Python 3.13, and deploys it. Azure does no
build (`SCM_DO_BUILD_DURING_DEPLOYMENT=false`). Do not deploy a zip built on the Mac: its Python
packages are for macOS.

On every start, `scripts/start_azure.sh` runs the DB migrations. It refuses to start if
`SECRET_KEY` or `DATABASE_URL` is missing.

Check it:

```bash
curl https://$APP.azurewebsites.net/health
az webapp log tail -g $RG -n $APP      # live logs, Ctrl+C to stop
```

## 5. First Super Admin (fresh DB, once)

Portal → the App Service → **SSH** → **Go**, then:

```bash
cd /home/site/wwwroot
IBC_ADMIN_EMAIL=you@example.com IBC_ADMIN_PASSWORD='a-strong-password' \
  python scripts/create_cloud_admin.py
```

Then log in at `https://<APP>.azurewebsites.net` and create branches and users in the app.

## 6. Alexa

Alexa developer console → skill **IBC** → **Build → Endpoint**:

1. Select **HTTPS**.
2. Set the Default Region to `https://<APP>.azurewebsites.net/alexa/skill`.
3. Set the certificate to **"My development endpoint is a sub-domain of a domain that has a
   wildcard certificate from a certificate authority"**.
4. Click **Save Endpoints**.

Then go to **Test** (Development) and type `open i b c kitchen`. Enter the code it says under
**Profile → Connect Alexa** in the web app.

## Updating

Change code, then run step 4 again.

## After the month

```bash
az group delete -n $RG        # deletes the app, DB and everything in the group
```

## Known limits of this test setup

- Uploads go to `/home/uploads`, which is persistent App Service storage. The 1 GB on B1 is
  plenty for testing.
- `poppler` is not on App Service, so **PDF** invoice OCR fails. Image invoices work.
- `/docs` (the API schema page) is public. It holds no data.
