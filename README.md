# QuizChef

QuizChef is an open-source, self-hostable platform for creating, hosting, and playing live quizzes.

## Repository layout

```text
backend/   Java 21 Spring Boot modular monolith
frontend/  React single-page application
docker/    Dockerfiles and container configuration
docs/      Product, architecture, and engineering documentation
scripts/   Reserved for project automation
```

The backend is organized by feature. `app` is the only executable module; feature modules expose `api`, `application`, `domain`, and `infrastructure` layers as functionality is introduced.

## Quick start with Docker

The only prerequisite is Docker with the Compose plugin.

```bash
git clone https://github.com/amanminz/quizchef.git
cd quizchef
docker compose up
```

This builds and starts the complete development environment:

| Service       | URL                                          | Notes                             |
| ------------- | -------------------------------------------- | --------------------------------- |
| Frontend      | http://localhost:3000                        | React app served by nginx         |
| Backend       | http://localhost:8080                        | Spring Boot API                   |
| Swagger UI    | http://localhost:8080/swagger-ui/index.html  | API documentation                 |
| OpenAPI JSON  | http://localhost:8080/v3/api-docs            | Machine-readable API spec         |
| Health        | http://localhost:8080/actuator/health        | Application readiness             |
| PostgreSQL    | localhost:5432                               | Database `quizchef`               |
| MinIO API     | http://localhost:9000                        | Object storage                    |
| MinIO Console | http://localhost:9001                        | Login `quizchef` / `quizchef-local` |

Database migrations run automatically at backend startup via Flyway. The `quizchef-media` bucket is created automatically in MinIO.

The stack is defined in `compose.yml` (environment-agnostic services and health checks) plus `compose.override.yml` (local development concerns such as host port publishing and the frontend's API base URL), which Docker Compose merges automatically.

nginx proxies `/api` and `/ws` through to the backend, so the browser and the API share one origin — the same thing the Vite dev server does for `npm run dev`. That means the app works whatever address you open it on: `localhost:3000`, `127.0.0.1:3000`, a WSL address, or your machine's LAN address from a phone on the same network (useful for testing a real session with real devices).

The proxy is `docker/frontend/site-extra/local-api-proxy.conf`; `compose.override.yml` mounts that whole directory over the `/etc/nginx/site-extra/` the server block includes (a directory rather than a single file — individual file bind mounts are unreliable on Docker Desktop with WSL). The image ships that directory empty, so production — where the frontend and backend are separate Railway services with no shared network — renders exactly the server block it always did and uses a build-time `VITE_API_BASE_URL` instead.

`scripts/verify-local-compose.sh` checks this wiring without starting anything.

If you ever build the frontend image with a `VITE_*` value, remember Vite inlines those at build time: the value is baked into the bundle, so change them with a rebuild rather than a restart.

```bash
docker compose up -d --build frontend
```

Stop the environment with `docker compose down`. Add `-v` to also delete the PostgreSQL and MinIO volumes.

## Environment variables

All variables have working local defaults, so no configuration is required for a first run. To customize, copy the template and edit it:

```bash
cp .env.example .env
```

| Variable             | Default          | Purpose                          |
| -------------------- | ---------------- | -------------------------------- |
| `POSTGRES_DB`        | `quizchef`       | Database name                    |
| `POSTGRES_USER`      | `quizchef`       | Database user                    |
| `POSTGRES_PASSWORD`  | `quizchef`       | Database password                |
| `POSTGRES_PORT`      | `5432`           | Host port for PostgreSQL         |
| `MINIO_ROOT_USER`    | `quizchef`       | MinIO root user / access key     |
| `MINIO_ROOT_PASSWORD`| `quizchef-local` | MinIO root password / secret key |
| `MINIO_BUCKET`       | `quizchef-media` | Media bucket name                |
| `MINIO_PORT`         | `9000`           | Host port for the MinIO API      |
| `MINIO_CONSOLE_PORT` | `9001`           | Host port for the MinIO console  |
| `BACKEND_PORT`       | `8080`           | Host port for the backend        |
| `FRONTEND_PORT`      | `3000`           | Host port for the frontend       |
| `JWT_SECRET`         | dev-only default | JWT signing secret (min. 32 chars) |
| `JWT_AUDIENCE`       | unset            | Optional JWT audience claim, asserted when set |

The backend itself is configured through Spring profiles (`local`, `dev`, `test`, `prod`) in `backend/app/src/main/resources/`. Outside Docker it reads `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET`, `JWT_SECRET`, `JWT_ACCESS_TOKEN_TTL`, and `JWT_CLOCK_SKEW`; the `local` profile provides defaults matching the Compose stack. The `dev` and `prod` profiles require these variables to be set — no secrets are committed.

Running the backend tests requires Docker: the integration tests start a disposable PostgreSQL via Testcontainers.

## Local development without Docker

Prerequisites: Java 21 and Node.js 20 or later.

Start only the infrastructure services in Docker:

```bash
docker compose up postgres minio minio-init
```

Then run the backend and frontend natively:

```bash
./gradlew -p backend :app:bootRun
```

```bash
cd frontend
npm ci
npm run dev
```

The backend defaults to the `local` profile, which points at `localhost:5432` and `localhost:9000`.

## Dev container

The repository includes a [Dev Container](https://containers.dev) configuration in `.devcontainer/`. Open the folder in VS Code (or GitHub Codespaces) and choose **Reopen in Container** to get a ready-made environment with Java 21, Node.js 20, Gradle, and Docker.

## Build

```bash
./gradlew -p backend build
cd frontend && npm ci && npm run build
```

On Windows, use `gradlew.bat` for the backend command.

## Production Deployment

Production deployment infrastructure lives alongside the existing local Docker setup:

- `docker-compose.prod.yml` builds only the backend and frontend images and expects managed PostgreSQL plus external S3-compatible object storage.
- `.env.production.example` documents the required production variables without committing secrets.
- `railway.toml` and `docker/frontend/railway.toml` provide Railway Dockerfile, health check, and restart settings for the backend and frontend services.

See [docs/deployment/RAILWAY_DEPLOYMENT.md](docs/deployment/RAILWAY_DEPLOYMENT.md) for the Railway setup, required variables, DNS, health checks, rollback, and troubleshooting guide.

## Documentation

Read the project documentation before contributing:

1. `docs/product/PRODUCT_REQUIREMENTS.md`
2. `docs/architecture/ARCHITECTURE.md`
3. `docs/development/CODING_STANDARDS.md`
4. `docs/development/AI_GUIDELINES.md`
