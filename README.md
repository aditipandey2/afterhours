# AfterHours

The social autopilot for the real world.

## MVP
AfterHours helps people discover activities, join experiences, meet people, and continue those connections through communities and chat.

## Stack
- Mobile: Expo + React Native + TypeScript
- Backend: Node.js + Express + TypeScript
- Database: PostgreSQL
- API: REST
- Authentication: signed bearer tokens
- Package manager: npm

## Prerequisites
- Node.js 22+
- PostgreSQL 15+
- npm
- Expo Go or a simulator/emulator

## Database setup
Create a local PostgreSQL database:

```sql
CREATE DATABASE afterhours;
```

Copy `backend/.env.example` to `backend/.env` and set:
- `DATABASE_URL` to your PostgreSQL connection string
- `JWT_SECRET` to a unique random secret of at least 32 characters
- `CORS_ORIGIN` to the frontend development origins, comma-separated

Run migrations from the backend directory:

```bash
cd backend
npm install
npm run db:migrate
npm run dev
```

The migration runner is safe to rerun. It records applied migration filenames in `schema_migrations`. The API does not create or seed a local database automatically.

## API
- `GET /api/health` — database connectivity
- `POST /api/auth/register` — create an account
- `POST /api/auth/login` — sign in
- `GET /api/auth/me` — authenticated account
- `GET /api/profile/me` — profile and interests
- `PATCH /api/profile/me` — update profile fields
- `GET /api/profile/interests` — available interests
- `PUT /api/profile/me/interests` — replace selected interests
- `GET /api/events` — discover upcoming experiences
- `GET /api/events/:id` — event details and attendees
- `POST /api/events` — create an event (host is automatically joined)
- `POST /api/events/:id/join` — join or enter the waitlist
- `DELETE /api/events/:id/membership` — leave and promote the next waitlisted member

Authenticated endpoints require `Authorization: Bearer <token>`.

## Mobile API URL
Set `EXPO_PUBLIC_API_URL` in `frontend/.env` to a URL reachable from the device:
- Android emulator: `http://10.0.2.2:4000/api`
- iOS simulator/web: `http://localhost:4000/api`
- Physical device: `http://<computer-LAN-IP>:4000/api`

## Production notes
Use managed PostgreSQL, TLS, a strong secret manager, restricted CORS origins, HTTPS, backups, monitoring, and a deployment-specific health check. Do not use demo credentials or wildcard CORS in production.
