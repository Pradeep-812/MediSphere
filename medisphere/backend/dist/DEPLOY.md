# Deploying MediSphere

`dist/public` is the production frontend bundle; the backend in `backend/`
serves it automatically from the same origin (see STATIC_DIR).

## 1. Database
```
cp .env.example .env   # then edit values
cd backend
npx prisma migrate deploy   # first time: npx prisma migrate dev
```

## 2. Run
```
npm ci --omit=dev
npm start
```
The API listens on PORT (default 4000) and serves the SPA at `/`.

## Health check
```
curl http://localhost:4000/api/health
```

## Notes
- JWT_SECRET is mandatory in production (server refuses to boot without it).
- The AI gateway defaults to AI_SERVICE_URL; when unreachable, screening
  endpoints return an explicit honest "not connected" state.
- Reminders queue locally until a messaging provider is connected.