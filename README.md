# Saffron & Sage — Restaurant Table Booking System

**Saffron & Sage** is a full-stack restaurant table reservation web application built with HTML5, CSS3, Vanilla JavaScript, a native Node.js HTTP server, Django 5.2, and MySQL 8.4, orchestrated locally with Docker Compose.

> **Important Note:** The Docker Compose configuration in this repository is intended for **local development and academic demonstration**. Before deploying publicly, configure production WSGI serving (such as Gunicorn behind HTTPS/TLS), set `DJANGO_DEBUG=False`, configure production `DJANGO_ALLOWED_HOSTS`, and use strong unique secrets.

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
- **Staff Administration:** Built-in Django Admin interface where staff can inspect reservations, search by customer name/email/UUID reference, filter by date/time/table, and delete bookings to release tables.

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
│   ├── Dockerfile
│   ├── package.json
│   └── server.mjs
├── .env.example
├── .gitignore
├── compose.yaml
└── README.md
```

---

## 1. Prerequisites

Before running this project locally, make sure you have:

- **Git** (to clone or manage the repository)
- **Docker** and **Docker Compose** (included together in Docker Desktop on Windows and macOS, or via Docker Engine + Compose plugin on Linux)
- A modern web browser (Chrome, Edge, Firefox, or Safari)

You do **not** need to install Python, Django, Node.js, or MySQL directly on your computer if you run the project with Docker Compose.

---

## 2. How to Install Docker

- **Windows / macOS:** Download and install **Docker Desktop** from <https://www.docker.com/products/docker-desktop/>. After installation, open Docker Desktop and wait until the status bar shows **Engine running**.
- **Linux (Ubuntu/Debian):** Follow the official Docker Engine installation guide at <https://docs.docker.com/engine/install/>, which includes the `docker compose` plugin.

Verify Docker is working in your terminal:

```bash
docker --version
docker compose version
```

---

## 3. Configure Environment Variables (`.env`)

Copy the example environment file to `.env`:

```bash
cp .env.example .env
```

*(On Windows PowerShell, you can also run `Copy-Item .env.example .env`.)*

Open `.env` in a text editor and replace the placeholder passwords and secret keys with your own values:

- `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`: Database credentials used by MySQL 8.4 and Django.
- `DJANGO_SECRET_KEY`: A long random secret string for Django cryptographic signing.
- `DJANGO_DEBUG`: Keep `True` for local development.
- `DJANGO_ALLOWED_HOSTS`: Comma-separated hostnames (keep `localhost,127.0.0.1,backend` for local Docker).
- `BOOKING_API_KEY`: A secret shared between the Node.js server and Django backend (`X-Booking-Key`).
- `DJANGO_URL`: Internal Docker URL for Django (`http://backend:8000`).
- `PORT`: Port for the Node.js frontend server (`3000`).

> **Security reminder:** Never commit `.env` to Git. It is already excluded in `.gitignore`.

---

## 4. Start the Application

From the project root directory (where `compose.yaml` is located), build and start all containers in the background:

```bash
docker compose up --build -d
```

Docker Compose will:
1. Start the **MySQL 8.4** container (`db`) and wait until it is healthy.
2. Build and start the **Django** backend (`backend`), automatically applying database migrations (`python manage.py migrate`).
3. Build and start the **Node.js** frontend server (`frontend`).

Check running containers:

```bash
docker compose ps
```

---

## 5. Access the Website

Open your browser and visit:

- **Saffron & Sage Website:** <http://localhost:3000>

From here you can choose a date (today through 90 days ahead in IST), pick a party size (1–8 guests), check available seating slots, enter customer details, and receive a unique UUID reservation reference.

---

## 6. Access Django Admin

Restaurant staff can manage reservations through the Django administration portal at:

- **Django Admin:** <http://localhost:8000/admin/>

Inside Django Admin under **Saffron & Sage Reservations → Reservations**, staff can:
- View all reservations with allocated table numbers and guest counts
- Search by customer name, email address, or reservation UUID reference
- Filter by reservation date, time slot, and table number
- Delete reservations to release a table immediately

---

## 7. Create an Administrator Account

Before logging into Django Admin for the first time, create a superuser account:

```bash
docker compose exec backend python manage.py createsuperuser
```

Follow the prompts to enter a username, email address, and password, then sign in at <http://localhost:8000/admin/>.

---

## 8. Stop the Application

To stop and remove the running containers while **keeping** your saved database reservations:

```bash
docker compose down
```

---

## 9. How Database Persistence Works

MySQL stores all tables and reservation records inside a named Docker volume (`mysql_data`), mounted at `/var/lib/mysql` inside the `db` container.

- Running `docker compose down` stops the containers **without** deleting `mysql_data`, so all reservations and admin users remain intact when you start the project again.
- Only running `docker compose down -v` removes the named volume and wipes the database clean.

---

## Running Automated Tests

With containers running:

```bash
# One-time grant so Django can create its temporary test_* database in MySQL
docker compose exec db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "GRANT ALL PRIVILEGES ON \`test_%\`.* TO '\''$MYSQL_USER'\''@'\''%'\''; FLUSH PRIVILEGES;"'

# Run Django backend & MySQL reservation/concurrency/admin tests
docker compose exec backend python manage.py test

# Run Node.js native HTTP server tests (from the frontend/ folder)
cd frontend && npm test
```
