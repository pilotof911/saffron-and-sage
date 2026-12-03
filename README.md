# Saffron & Sage — Restaurant Table Booking System

**Saffron & Sage** is a full-stack restaurant table reservation web application built with HTML5, CSS3, Vanilla JavaScript, a native Node.js HTTP server, Django 5.2 (served via Gunicorn + WhiteNoise in production), and MySQL 8.4, orchestrated locally with Docker Compose.

---

## Features

- **Editorial Restaurant Experience:** Responsive, accessible homepage with custom brand palette, `Instrument Serif` and `DM Sans` typography, and local visual/font assets.
- **Live Availability Checking (`Asia/Kolkata` / IST):** Checks remaining tables across daily lunch (`12:00`, `13:30`, `15:00`) and dinner (`17:30`, `19:00`, `20:30`) 90-minute service slots, up to 90 days ahead, filtering out past slots on the current IST day.
- **Smart Table Allocation:** Automatically assigns the smallest available suitable table for parties of 1–8 guests:
  - Table 1: 2 guests
  - Table 2: 2 guests
  - Table 3: 4 guests
  - Table 4: 4 guests
  - Table 5: 6 guests
  - Table 6: 8 guests
- **Double-Booking Prevention:** Protected at both the application layer (database transactions, row-level locking, and savepoint retries) and the database layer via a MySQL `UniqueConstraint` on `(date, time, table_number)`.
- **Server-Side API Security:** The Node.js server proxies `/api/availability` and `/api/reservations` to Django and attaches the `X-Booking-Key` header server-side so `BOOKING_API_KEY` is never exposed to browser JavaScript.
- **Staff Administration:** Built-in Django Admin interface (with WhiteNoise serving static assets even when `DJANGO_DEBUG=False`) where staff can inspect reservations, search by customer name/email/UUID reference, filter by date/time/table, and delete bookings to release tables.

---

## Project Structure

```text
.
├── backend/
│   ├── bookings/
│   │   ├── migrations/
│   │   │   ├── __init__.py
│   │   │   └── 0001_initial.py
│   │   ├── __init__.py
│   │   ├── admin.py
│   │   ├── apps.py
│   │   ├── constants.py
│   │   ├── forms.py
│   │   ├── models.py
│   │   ├── services.py
│   │   ├── tests.py
│   │   ├── urls.py
│   │   └── views.py
│   ├── .dockerignore
│   ├── Dockerfile
│   ├── manage.py
│   ├── requirements.txt
│   ├── settings.py
│   ├── urls.py
│   └── wsgi.py
├── frontend/
│   ├── public/
│   │   ├── fonts/
│   │   ├── images/
│   │   ├── booking.js
│   │   ├── index.html
│   │   └── styles.css
│   ├── tests/
│   │   └── server.test.mjs
│   ├── .dockerignore
│   ├── Dockerfile
│   ├── package.json
│   └── server.mjs
├── .env.example
├── .gitignore
├── compose.yaml
└── README.md
```

---

## Environment Variables Reference

Copy `.env.example` to `.env` for local Docker use, or set these variables in your hosting platform's environment settings for production. **Never commit `.env` or real secrets to Git.**

| Variable | Required | Local Default | Production Value / Purpose |
|---|---|---|---|
| `MYSQL_DATABASE` | Yes | `saffron_sage` | Name of the MySQL 8.4 database. |
| `MYSQL_USER` | Yes | `saffron_user` | MySQL application user. |
| `MYSQL_PASSWORD` | Yes | `change_me_...` | Strong password for `MYSQL_USER`. |
| `MYSQL_ROOT_PASSWORD` | Local Docker | `change_me_...` | Root password used only by the local Docker MySQL container. |
| `MYSQL_HOST` | Yes | `db` | Hostname of your MySQL server (managed DB host in production). |
| `MYSQL_PORT` | Yes | `3306` | MySQL TCP port. |
| `MYSQL_CONN_MAX_AGE` | Optional | `60` | Persistent MySQL connection lifetime in seconds. |
| `MYSQL_SSL_CA` | Optional | *(empty)* | Path to CA certificate file if managed MySQL requires TLS/SSL. |
| `DJANGO_SECRET_KEY` | Yes | `change_me_...` | Long random 50+ character secret. Required by Django when `DJANGO_DEBUG=False`. |
| `DJANGO_DEBUG` | Yes | `True` | Set `True` locally; **must be `False` in production**. |
| `DJANGO_ALLOWED_HOSTS` | Yes | `localhost,127.0.0.1,backend` | Comma-separated domain/hostnames serving Django (e.g., `api.yourdomain.com,backend`). |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | Prod HTTPS | `http://localhost:8000,http://127.0.0.1:8000` | Comma-separated origins with scheme for Django Admin CSRF checks (e.g., `https://api.yourdomain.com`). |
| `DJANGO_SECURE_HTTPS` | Prod HTTPS | `False` | Set `True` in production behind HTTPS to enforce secure cookies and HSTS. |
| `DJANGO_SECURE_SSL_REDIRECT` | Optional | `False` | Set `True` only if your host does not redirect HTTP to HTTPS at the edge (`/health` is exempt). |
| `DJANGO_SECURE_HSTS_SECONDS` | Optional | `31536000` | HSTS max-age in seconds when `DJANGO_SECURE_HTTPS=True`. |
| `DJANGO_USE_X_FORWARDED_HOST` | Optional | `False` (local) / `True` (prod) | Trusts `X-Forwarded-Host` from a reverse proxy when `True`. |
| `BOOKING_API_KEY` | Yes | `change_me_...` | Shared secret sent by Node.js in `X-Booking-Key` and verified by Django. |
| `DJANGO_URL` | Yes | `http://backend:8000` | Base URL where Node.js reaches Django (e.g., `https://api.yourdomain.com` or private service URL). |
| `PORT` | Yes | `3000` | Port the Node.js server listens on (`0.0.0.0:$PORT`). Usually assigned automatically by hosting platforms. |
| `BACKEND_PORT` | Local Docker | `8000` | Port Gunicorn binds inside `compose.yaml` so it does not collide with `PORT=3000`. |
| `GUNICORN_WORKERS` | Optional | `2` | Gunicorn worker processes in `backend/Dockerfile`. |
| `GUNICORN_THREADS` | Optional | `4` | Gunicorn threads per worker in `backend/Dockerfile`. |

---

## Local Development Guide (Docker Compose)

### 1. Prerequisites
- **Git**
- **Docker** and **Docker Compose** (via [Docker Desktop](https://www.docker.com/products/docker-desktop/) on Windows/macOS, or Docker Engine + Compose plugin on Linux)

Verify Docker is running:

```bash
docker --version
docker compose version
```

### 2. Configure `.env`

```bash
cp .env.example .env
```

*(On Windows PowerShell: `Copy-Item .env.example .env`.)*  
Open `.env` and replace placeholder passwords/keys with local values. Keep `DJANGO_DEBUG=True` and `DJANGO_SECURE_HTTPS=False` for local HTTP access.

### 3. Start the Stack

```bash
docker compose up --build -d
```

This starts:
- `db`: MySQL 8.4 (internal network only, not exposed to host ports) with persistent `mysql_data` volume
- `backend`: Django 5.2 + Gunicorn + WhiteNoise bound locally to `127.0.0.1:8000`
- `frontend`: Node.js HTTP server bound to `3000`

### 4. Access Website & Django Admin

- **Website:** <http://localhost:3000>
- **Django Admin:** <http://localhost:8000/admin/>

Create an administrator account (first time only):

```bash
docker compose exec backend python manage.py createsuperuser
```

### 5. Stop & Database Persistence

```bash
docker compose down
```

MySQL data is stored in the named `mysql_data` Docker volume, so `docker compose down` preserves all reservations and admin accounts. Only `docker compose down -v` deletes the volume.

---

## Production Deployment Guide

The repository is structured as two stateless application containers (`frontend` and `backend`) backed by a managed **MySQL 8.4** database:

1. **Provision a Managed MySQL 8.4 Database**
   - Create a database (e.g., `saffron_sage`) and a dedicated non-root user.
   - Ensure the database is **not publicly accessible** from the open internet (restrict to your backend service's private network/VPC or firewall allowlist, and enable TLS via `MYSQL_SSL_CA` if required).
2. **Deploy the Backend Service (`backend/Dockerfile`)**
   - Build from the `backend/` context.
   - Set environment variables:
     - `DJANGO_DEBUG=False`
     - `DJANGO_SECRET_KEY=<50+ character random string>`
     - `DJANGO_ALLOWED_HOSTS=<your-backend-domain>,<internal-host>`
     - `DJANGO_CSRF_TRUSTED_ORIGINS=https://<your-backend-domain>`
     - `DJANGO_SECURE_HTTPS=True`
     - `DJANGO_USE_X_FORWARDED_HOST=True`
     - `BOOKING_API_KEY=<strong random secret>`
     - `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_HOST`, `MYSQL_PORT` (and `MYSQL_SSL_CA` if applicable)
   - On startup, the container automatically runs `python manage.py migrate --noinput` and starts Gunicorn (`0.0.0.0:$PORT`, or `$BACKEND_PORT`).
   - WhiteNoise serves Django Admin static files directly from `/app/staticfiles`.
   - Health check endpoint: `GET /health` (returns HTTP `200`).
   - Run `python manage.py createsuperuser` once via your host's console/exec shell to create your staff admin login.
3. **Deploy the Frontend Service (`frontend/Dockerfile`)**
   - Build from the `frontend/` context.
   - Set environment variables:
     - `DJANGO_URL=https://<your-backend-domain>` (or your platform's private internal URL to the backend)
     - `BOOKING_API_KEY=<exact same secret as backend>`
     - `PORT` (automatically provided by platforms such as Render, Railway, Fly.io, or Cloud Run; defaults to `3000`)
   - Health check endpoint: `GET /health` (returns HTTP `200`).
4. **Verify Production Security Checklist**
   - Confirm `DJANGO_DEBUG=False`
   - Confirm HTTPS is active on both public domains (`frontend` and `backend` Admin)
   - Confirm `BOOKING_API_KEY` is never placed in client-side files
   - Confirm MySQL is not publicly reachable without authentication/firewall rules

---

## Running Automated Tests

With Docker Compose running:

```bash
# One-time grant so Django can create its temporary test_* database in MySQL
docker compose exec db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "GRANT ALL PRIVILEGES ON \`test_%\`.* TO '\''$MYSQL_USER'\''@'\''%'\''; FLUSH PRIVILEGES;"'

# Run Django backend & MySQL reservation/concurrency/admin tests
docker compose exec backend python manage.py test

# Run Django production deployment checks
docker compose exec -e DJANGO_DEBUG=False -e DJANGO_SECURE_HTTPS=True backend python manage.py check --deploy

# Run Node.js native HTTP server tests (from the frontend/ folder)
cd frontend && npm test
```
