# PMSystem Backend

This backend folder now contains the first-pass database layer for the
transmission-line collaborative O&M system:

- `app/models/`: SQLAlchemy 2.0 declarative models
- `app/repositories/`: async repository base class and worker proximity query
- `alembic/`: database migration scripts
- `app/main.py`: FastAPI application entrypoint
- `sql/init_extensions.sql`: PostgreSQL extension initialization script

Suggested initialization flow:

```bash
pip install -r requirements.txt
alembic upgrade head
python -m app.main
```

If you want to expose the API to phones on the same LAN, keep the backend bound
to `0.0.0.0` and point the mobile app to your computer's LAN IP:

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

To replace demo data with the expanded Jinan transmission-line dataset:

```bash
python scripts/seed_jinan_data.py
```

If PostgreSQL is started through `docker-compose.yml`, you can use:

```bash
docker compose up -d db
docker compose run --rm init-db
```

If you already created tables before Alembic was added, run this once to mark
the current schema as managed:

```bash
alembic stamp head
```

The backend database settings support both a full URL and split fields:

- `PMSYSTEM_DATABASE_URL`
- `PMSYSTEM_DB_USER`
- `PMSYSTEM_DB_PASSWORD`
- `PMSYSTEM_DB_HOST`
- `PMSYSTEM_DB_PORT`
- `PMSYSTEM_DB_NAME`

## Multi-agent workflow

Hazard uploads now trigger the embedded LangGraph workflow:

```text
Agent A risk assessment -> Agent B knowledge retrieval -> Agent C dispatch
```

Work-order feedback triggers Agent D review, which either closes the order or
routes back to Agent A/B for re-analysis.

Agent settings:

- `PMSYSTEM_AGENT_MODE=auto|mock|llm`
- `PMSYSTEM_LLM_API_KEY`
- `PMSYSTEM_LLM_BASE_URL`
- `PMSYSTEM_LLM_MODEL`

`auto` uses the LLM when an API key is configured and otherwise falls back to
deterministic mock outputs for local demos. Run a database-backed smoke test:

```bash
python scripts/smoke_agent_workflow.py
```
