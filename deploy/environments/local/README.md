# Local stack

The whole application runs in Docker.
Settings are in [.env.local](.env.local). Run the commands from this folder.

## All services

Build and start.

```bash
  docker compose -f ../../compose.yaml --env-file .env.local --profile local up -d --build
```

Show the state.

```bash
  docker compose -f ../../compose.yaml --env-file .env.local --profile local ps --all
```

Stop and remove the containers; data is kept.

```bash
  docker compose -f ../../compose.yaml --env-file .env.local --profile local down
```

Remove the containers and the data.

```bash
  docker compose -f ../../compose.yaml --env-file .env.local --profile local down -v
```

## Frontend

Start.

```bash
  docker compose -f ../../compose.yaml --env-file .env.local --profile local up -d --build --no-deps frontend
```

Restart with a new container.

```bash
  docker compose -f ../../compose.yaml --env-file .env.local --profile local up -d --no-deps --force-recreate frontend
```

Logs.

```bash
  docker compose -f ../../compose.yaml --env-file .env.local --profile local logs -f frontend
```

Stop.

```bash
  docker compose -f ../../compose.yaml --env-file .env.local --profile local stop frontend
```

Remove the container.

```bash
  docker compose -f ../../compose.yaml --env-file .env.local --profile local rm -sf frontend
```
