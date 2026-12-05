.PHONY: up down ps migrate seed psql redis-cli

PG_USER ?= stockflow
PG_DB ?= stockflow

up:
	docker compose up -d postgres redis

down:
	docker compose down

ps:
	docker compose ps

migrate:
	docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(PG_DB) < migrations/001_initial_schema.sql

seed:
	docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(PG_DB) < migrations/002_seed_demo.sql

psql:
	docker compose exec postgres psql -U $(PG_USER) -d $(PG_DB)

redis-cli:
	docker compose exec redis redis-cli
