# CS618-recipe_sharing

Course project: a MERN (MongoDB, Express, React, Node.js) real-time social recipe sharing app.

**Current features**

- Sign up and log in (bcrypt-hashed passwords, JWT sessions)
- Create, view, edit, and delete your own recipes: title, description, ingredient list
  (quantity + name, reorderable), instructions, image URL with live preview, and tags
- Ownership enforced on the server: only a recipe's author can edit or delete it
- Recipe feed with search (title, ingredient, tag), tag filter, sorting, and pagination
- User pages listing each author's recipes
- Live feed updates over Socket.IO when anyone creates, edits, or deletes a recipe
- When a recipe is added, everyone with the app open gets a real-time popup with its
  title, author, and a link to view it
- Signed-in users can like and unlike recipes; the like count shows on every recipe card
  and on the recipe page
- Recipe lists (the main feed and each user's page) sort by likes, alphabetically, or
  by most recent, in either direction; recipes with the same number of likes are listed
  alphabetically
- Star ratings are built but hidden for now: set `ratings: true` in
  `frontend/src/features.js` to show them again (the API and data are unchanged)
- Comment on recipes; only a comment's author can delete it
- Likes, ratings, and comments update live for everyone viewing the recipe or the feed
- Direct messages between users: inbox with unread counts, threaded conversations,
  read receipts, user search to start a conversation, and a Message button on profiles
- Notifications when someone likes, rates, or comments on your recipe, stored so you
  see them later; undoing an action (unlike, deleting a comment) removes its notification
- Live pop-up alerts and unread badges in the nav for new messages and notifications
- View counts on recipes (the author's own visits and repeat visits within 30 minutes
  don't count)
- Analytics built on MongoDB aggregation pipelines and charted with Victory:
  - Whole site: totals, daily activity, trending and most-liked recipes, top-rated
    recipes, top cooks, and popular tags
  - My recipes: views and likes per day, ratings received, per-recipe breakdown, and
    the people who like your recipes most
  - Per recipe (author only): views, likes, and comments per day, rating spread, and
    like rate
  - 7, 30, or 90-day ranges, bucketed by day in the viewer's timezone, refreshing live

## Structure

```
backend/    Express 5 + Mongoose REST API and Socket.IO server
  src/models     Mongoose schemas
  src/services   business logic (ownership checks live here)
  src/routes     thin Express routers
  tests/         node:test + supertest against an in-memory MongoDB
frontend/   React 19 + Vite client (React Router, TanStack Query, socket.io-client)
docker-compose.yml   mongo + backend + frontend (nginx)
.github/workflows    CI: backend tests, frontend build, Docker smoke test
```

## Local development

Requires Node.js 22+ and a MongoDB instance (local, Docker, or Atlas).

```bash
# start just MongoDB in Docker (optional, if not using Atlas)
docker compose up -d mongo

# backend on http://localhost:3001
cd backend
cp .env.example .env   # set DATABASE_URL and JWT_SECRET
npm install
npm run dev
npm test               # backend tests (downloads a MongoDB binary on first run)

# frontend on http://localhost:5173 (proxies /api and /socket.io to the backend)
cd frontend
npm install
npm run dev
```

## Docker

```bash
cp .env.example .env   # set JWT_SECRET; optional: DOCKERHUB_USER, DATABASE_URL
docker compose up --build
```

App: http://localhost:8080 · API: http://localhost:3001/api/v1/health

To publish images to Docker Hub:

```bash
docker login
docker compose build
docker compose push backend frontend
```

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `main` and on pull requests:

- **Backend tests**: `npm ci` and `npm test` against an in-memory MongoDB
- **Frontend build**: `npm ci` and `npm run build`
- **Docker**: builds both images, starts the compose stack, and checks that the API
  reports a healthy database through nginx and that the app is served

## API

All routes are under `/api/v1`. Errors are returned as `{ error, fields? }`, where
`fields` maps form fields to messages for validation errors.
🔒 = requires `Authorization: Bearer <token>`.

| Method | Path               | Description                                                   |
| ------ | ------------------ | ------------------------------------------------------------- |
| GET    | `/health`          | Health check                                                  |
| POST   | `/auth/signup`     | Create an account → `{ user, token }`                         |
| POST   | `/auth/login`      | Log in → `{ user, token }`                                    |
| GET    | `/auth/me`         | 🔒 Current user                                               |
| GET    | `/users?q=`        | Search users                                                  |
| GET    | `/users/:id`       | Public profile                                                |
| PATCH  | `/users/me`        | 🔒 Update display name, bio, avatar URL                       |
| GET    | `/recipes`         | List: `q`, `tag`, `author`, `sort` (likes, title, recent, views, rating), `order` (asc, desc), `page`, `limit` |
| GET    | `/recipes/:id`     | Get one (with a token, includes `viewer: { liked, rating }`)  |
| POST   | `/recipes`         | 🔒 Create                                                     |
| PATCH  | `/recipes/:id`     | 🔒 Update (author only)                                       |
| DELETE | `/recipes/:id`     | 🔒 Delete (author only; also removes its likes, ratings, comments, views) |
| PUT    | `/recipes/:id/like`     | 🔒 Like (idempotent)                                     |
| DELETE | `/recipes/:id/like`     | 🔒 Unlike                                                |
| PUT    | `/recipes/:id/rating`   | 🔒 Rate `{ value: 1-5 }`; replaces your previous rating  |
| DELETE | `/recipes/:id/rating`   | 🔒 Remove your rating                                    |
| GET    | `/recipes/:id/comments` | Newest first; `before` (ISO date), `limit`               |
| POST   | `/recipes/:id/comments` | 🔒 Add `{ body }`                                        |
| DELETE | `/comments/:id`         | 🔒 Delete (comment author only)                          |
| POST   | `/recipes/:id/views`    | Record a view (token optional) → `{ counted, stats? }`   |
| GET    | `/recipes/:id/analytics`| 🔒 Daily views, likes, comments; rating spread (author only) |
| GET    | `/analytics/site`       | Site-wide totals, rankings, tags, daily activity         |
| GET    | `/analytics/me`         | 🔒 Totals and daily series for your recipes              |
| GET    | `/messages`             | 🔒 Conversations: partner, last message, unread count    |
| GET    | `/messages/unread`      | 🔒 `{ count }` of unread messages                        |
| GET    | `/messages/:userId`     | 🔒 Thread with a user (oldest first); `before`, `limit`  |
| POST   | `/messages/:userId`     | 🔒 Send `{ body }`                                       |
| POST   | `/messages/:userId/read`| 🔒 Mark that user's messages to you as read              |
| GET    | `/notifications`        | 🔒 Newest first; `before`, `limit`                       |
| GET    | `/notifications/unread` | 🔒 `{ count }` of unread notifications                   |
| POST   | `/notifications/read`   | 🔒 Mark read: `{ ids }` for specific ones, `{}` for all  |

Recipe lists default to `sort=recent`. Without `order`, likes, recent, views, and rating
sort descending and title sorts A–Z. Ties are broken by title (A–Z, ignoring case), then
by newest. The older values `newest`, `oldest`, and `popular` still work.

Analytics endpoints take `days` (1–365, default 30) and `tz` (an IANA timezone such as
`America/New_York`, default UTC); daily series are zero-filled, oldest first.

Socket.IO events (server → client):

- Broadcast: `recipe:created` (`{ recipeId, title, author }`), `recipe:updated`, `recipe:deleted`, `recipe:stats`
  (`{ recipeId, stats }` after any like, rating, comment, or counted view)
- Per recipe room: `comment:created`, `comment:deleted`. Join with
  `recipe:join` / `recipe:leave` (client → server, recipe id)

- Private (signed-in user's room): `message:new` (`{ message, sender }`), `message:read`,
  `notification:new` (`{ notification }`), `notification:changed`

Clients pass `auth: { token }` when connecting to join their private room.
