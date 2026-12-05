package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/database"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/events"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/handler"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/httpx"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/middleware"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	redispkg "github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/redis"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/repository"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/service"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const testJWTSecret = "integration-test-jwt-secret-min-32-chars"

func setupTestEnv(t *testing.T, rateLimitRPM int) (*pgxpool.Pool, *goredis.Client, *service.AuthService, http.Handler) {
	t.Helper()

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://stockflow:stockflow@localhost:5432/stockflow?sslmode=disable"
	}
	redisURL := os.Getenv("REDIS_URL")
	if redisURL == "" {
		redisURL = "redis://localhost:6379/0"
	}

	ctx := context.Background()
	pool, err := database.NewPool(ctx, dbURL)
	require.NoError(t, err, "postgres must be running for integration tests")
	t.Cleanup(pool.Close)

	redisClient, err := redispkg.NewClient(ctx, redisURL)
	require.NoError(t, err, "redis must be running for integration tests")
	t.Cleanup(func() { _ = redisClient.Close() })

	userRepo := repository.NewUserRepository(pool)
	authSvc := service.NewAuthService(userRepo, testJWTSecret, 24)
	catalogRepo := repository.NewCatalogRepository(pool)
	catalogCache := redispkg.NewCatalogCache(redisClient)
	publisher := events.NewStreamPublisher(redisClient)
	discardLogger := slog.New(slog.NewJSONHandler(io.Discard, nil))
	catalogSvc := service.NewCatalogService(catalogRepo, catalogCache, publisher, discardLogger)
	orderRepo := repository.NewOrderRepository(pool)
	idemStore := redispkg.NewIdempotencyStore(redisClient)
	orderSvc := service.NewOrderService(orderRepo, catalogCache, publisher, discardLogger)
	scope := "test-" + uuid.NewString()

	t.Cleanup(func() {
		keys, _ := redisClient.Keys(context.Background(), fmt.Sprintf("sf:rl:%s:*", scope)).Result()
		if len(keys) > 0 {
			_ = redisClient.Del(context.Background(), keys...).Err()
		}
	})

	router := handler.NewRouter(handler.RouterDeps{
		Logger:           discardLogger,
		Pool:             pool,
		Redis:            redisClient,
		AuthService:      authSvc,
		CatalogService:   catalogSvc,
		OrderService:     orderSvc,
		IdempotencyStore: idemStore,
		CORSOrigins:      []string{"*"},
		RateLimitRPM:     rateLimitRPM,
		RateScope:        scope,
	})

	return pool, redisClient, authSvc, router
}

func doJSONRequest(t *testing.T, baseURL, method, path, token string, body any) (int, http.Header, []byte) {
	t.Helper()
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		require.NoError(t, err)
		reader = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, baseURL+path, reader)
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := http.DefaultClient.Do(req)
	require.NoError(t, err)
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	require.NoError(t, err)
	return resp.StatusCode, resp.Header, raw
}

func TestIntegration_HealthAuthAndDuplicateRegister(t *testing.T) {
	pool, _, _, router := setupTestEnv(t, 120)
	srv := httptest.NewServer(router)
	defer srv.Close()

	// 1. Health & Readiness
	status, headers, _ := doJSONRequest(t, srv.URL, http.MethodGet, "/healthz", "", nil)
	assert.Equal(t, http.StatusOK, status)
	assert.NotEmpty(t, headers.Get("X-Request-ID"))

	status, _, body := doJSONRequest(t, srv.URL, http.MethodGet, "/readyz", "", nil)
	assert.Equal(t, http.StatusOK, status)
	assert.Contains(t, string(body), `"ready"`)

	status, _, specBody := doJSONRequest(t, srv.URL, http.MethodGet, "/openapi.yaml", "", nil)
	assert.Equal(t, http.StatusOK, status)
	assert.Contains(t, string(specBody), "openapi: 3.0.3")

	status, _, docsBody := doJSONRequest(t, srv.URL, http.MethodGet, "/docs", "", nil)
	assert.Equal(t, http.StatusOK, status)
	assert.Contains(t, string(docsBody), "SwaggerUIBundle")

	// 2. Register new staff account (even if client sends unexpected role field)
	email := fmt.Sprintf("it-%s@stockflow.dev", uuid.NewString())
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), "DELETE FROM users WHERE email = $1", email)
	})

	regPayload := map[string]any{
		"email":     email,
		"password":  "SecretPass123",
		"full_name": "Integration Staff",
		"role":      "admin", // must be ignored; always assigned staff
	}
	status, _, regBody := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/auth/register", "", regPayload)
	require.Equal(t, http.StatusCreated, status, string(regBody))

	var regEnv struct {
		Data model.User `json:"data"`
	}
	require.NoError(t, json.Unmarshal(regBody, &regEnv))
	assert.Equal(t, email, regEnv.Data.Email)
	assert.Equal(t, model.RoleStaff, regEnv.Data.Role)

	// 3. Duplicate registration -> 409 DUPLICATE_CONFLICT
	status, _, dupBody := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/auth/register", "", regPayload)
	assert.Equal(t, http.StatusConflict, status)
	var errEnv model.ErrorEnvelope
	require.NoError(t, json.Unmarshal(dupBody, &errEnv))
	assert.Equal(t, model.ErrCodeDuplicateConflict, errEnv.Error.Code)

	// 4. Wrong password -> 401 UNAUTHORIZED
	status, _, _ = doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/auth/login", "", model.LoginRequest{
		Email:    email,
		Password: "wrong-password",
	})
	assert.Equal(t, http.StatusUnauthorized, status)

	// 5. Login succeeds for new staff AND seeded admin account
	status, _, loginBody := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/auth/login", "", model.LoginRequest{
		Email:    email,
		Password: "SecretPass123",
	})
	require.Equal(t, http.StatusOK, status)

	var loginEnv struct {
		Data model.AuthResponse `json:"data"`
	}
	require.NoError(t, json.Unmarshal(loginBody, &loginEnv))
	require.NotEmpty(t, loginEnv.Data.AccessToken)

	// Seeded admin account login check
	status, _, adminLoginBody := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/auth/login", "", model.LoginRequest{
		Email:    "admin@stockflow.dev",
		Password: "admin123456",
	})
	require.Equal(t, http.StatusOK, status, string(adminLoginBody))

	// 6. /auth/me requires valid JWT
	status, _, _ = doJSONRequest(t, srv.URL, http.MethodGet, "/api/v1/auth/me", "", nil)
	assert.Equal(t, http.StatusUnauthorized, status)

	status, _, meBody := doJSONRequest(t, srv.URL, http.MethodGet, "/api/v1/auth/me", loginEnv.Data.AccessToken, nil)
	require.Equal(t, http.StatusOK, status)
	var meEnv struct {
		Data model.User `json:"data"`
	}
	require.NoError(t, json.Unmarshal(meBody, &meEnv))
	assert.Equal(t, email, meEnv.Data.Email)
}

func TestIntegration_RBACMiddleware(t *testing.T) {
	_, _, authSvc, _ := setupTestEnv(t, 120)

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.With(middleware.AuthRequired(authSvc), middleware.RequireRole(model.RoleAdmin)).Get("/admin-only", func(w http.ResponseWriter, r *http.Request) {
		httpx.Success(w, r, http.StatusOK, map[string]string{"access": "granted"}, nil)
	})

	srv := httptest.NewServer(r)
	defer srv.Close()

	staffToken, err := authSvc.SignToken(model.User{ID: uuid.NewString(), Email: "s@stockflow.dev", Role: model.RoleStaff})
	require.NoError(t, err)
	adminToken, err := authSvc.SignToken(model.User{ID: uuid.NewString(), Email: "a@stockflow.dev", Role: model.RoleAdmin})
	require.NoError(t, err)

	status, _, body := doJSONRequest(t, srv.URL, http.MethodGet, "/admin-only", staffToken, nil)
	assert.Equal(t, http.StatusForbidden, status)
	var errEnv model.ErrorEnvelope
	require.NoError(t, json.Unmarshal(body, &errEnv))
	assert.Equal(t, model.ErrCodeForbidden, errEnv.Error.Code)

	status, _, _ = doJSONRequest(t, srv.URL, http.MethodGet, "/admin-only", adminToken, nil)
	assert.Equal(t, http.StatusOK, status)
}

func TestIntegration_RedisRateLimiter(t *testing.T) {
	_, _, _, router := setupTestEnv(t, 3)
	srv := httptest.NewServer(router)
	defer srv.Close()

	for i := 1; i <= 3; i++ {
		status, hdr, _ := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/auth/login", "", model.LoginRequest{
			Email:    "nonexistent@stockflow.dev",
			Password: "wrongpassword",
		})
		assert.Equal(t, http.StatusUnauthorized, status, "request %d should pass rate limiter", i)
		assert.Equal(t, "3", hdr.Get("X-RateLimit-Limit"))
	}

	// 4th request in same minute must hit 429 RATE_LIMITED
	status, hdr, body := doJSONRequest(t, srv.URL, http.MethodPost, "/api/v1/auth/login", "", model.LoginRequest{
		Email:    "nonexistent@stockflow.dev",
		Password: "wrongpassword",
	})
	assert.Equal(t, http.StatusTooManyRequests, status)
	assert.NotEmpty(t, hdr.Get("Retry-After"))
	var errEnv model.ErrorEnvelope
	require.NoError(t, json.Unmarshal(body, &errEnv))
	assert.Equal(t, model.ErrCodeRateLimited, errEnv.Error.Code)
}
