# ADR-003: Redis Streams Over Kafka/RabbitMQ & Upstash Free-Tier Readiness

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

`order-inventory-api` must notify `analytics-service` asynchronously whenever stock mutates so low-stock alerts are evaluated out-of-band without slowing down checkout latency. We also require the system to run comfortably on local laptops (Docker Compose) AND free cloud tiers (Upstash Redis 500K commands/month limit, Render Free web services).

## Decision

Use **Redis 7 Streams** (`sf:events:stock` + consumer group `analytics-workers`) instead of deploying Apache Kafka or RabbitMQ.
- Locally: runs inside the single `redis:7-alpine` container already used for caching, rate limiting, and idempotency.
- Cloud: connects over standard `rediss://` TLS directly to Upstash Redis Free Tier.
- Consumer configuration: defaults to blocking `XREADGROUP BLOCK 5000` locally and `STREAM_BLOCK_MS=15000` on Upstash free tier, with `STREAM_WORKER_ENABLED` toggle and exponential retry backoff.

## Consequences

- **Positive:** Halves infrastructure memory footprint (~4 containers total locally), eliminates extra broker dependencies, and natively supports free-tier cloud deployment on Upstash.
- **Negative:** Stream retention is bounded (`MAXLEN ~ 10000`) rather than indefinite Kafka log storage; persistent audit history remains stored safely in PostgreSQL `stock_mutations`.
