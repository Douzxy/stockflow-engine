package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/httpx"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"
)

// HealthHandler serves Kubernetes/Render liveness and readiness probes.
type HealthHandler struct {
	pool  *pgxpool.Pool
	redis *goredis.Client
}

// NewHealthHandler constructs a HealthHandler.
func NewHealthHandler(pool *pgxpool.Pool, redis *goredis.Client) *HealthHandler {
	return &HealthHandler{pool: pool, redis: redis}
}

// Healthz reports process liveness without external calls.
func (h *HealthHandler) Healthz(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// Readyz verifies live PostgreSQL and Redis connectivity.
func (h *HealthHandler) Readyz(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	checks := map[string]string{
		"postgres": "ok",
		"redis":    "ok",
	}
	healthy := true

	if h.pool == nil || h.pool.Ping(ctx) != nil {
		checks["postgres"] = "unavailable"
		healthy = false
	}
	if h.redis == nil || h.redis.Ping(ctx).Err() != nil {
		checks["redis"] = "unavailable"
		healthy = false
	}

	status := http.StatusOK
	overall := "ready"
	if !healthy {
		status = http.StatusServiceUnavailable
		overall = "degraded"
	}

	httpx.JSON(w, status, map[string]any{
		"status": overall,
		"checks": checks,
	})
}
