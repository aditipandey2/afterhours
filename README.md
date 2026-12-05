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
Create the database once:

```sql
CREATE DATABASE afterhours;
```

Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` and a unique `JWT_SECRET` of at least 32 characters. Then:

```bash
cd backend
npm install
npm run db:migrate
npm run dev
```

Migrations are applied in filename order and recorded in `schema_migrations`. The API will fail fast if PostgreSQL is unreachable or required secrets are missing.

## Mobile
```bash
cd frontend
npm install
cp .env.example .env
npm start
```

Set `EXPO_PUBLIC_API_URL` to the API URL reachable from your device:
- Android emulator: `http://10.0.2.2:4000/api`
- iOS simulator/web: `http://localhost:4000/api`
- Physical device: `http://<computer-LAN-IP>:4000/api`

## Implemented API
- Auth: register, login, current user
- Profile: read/update profile, list interests, replace interests
- Events: list/search/filter, details and attendee list, create, join/waitlist, leave/promote, complete, submit post-event feedback and mutual meet-again requests
- Social: browse/create/join/leave communities, event/community messages, connections, notifications/read state
- Health: PostgreSQL connectivity

Authenticated endpoints require `Authorization: Bearer <token>`. Social endpoints are under `/api/social`.

## Important
The old SQLite demo database has been removed from version control. No automatic import is performed; start with a clean PostgreSQL database. Never commit `.env`, production secrets, or database files.

For production, use managed PostgreSQL, TLS, backups, restricted CORS, HTTPS, monitoring, rate limiting, and a secret manager. This branch still requires automated test coverage and deployment-specific verification before public release.
