package handler

import (
	"log/slog"
	"net/http"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/middleware"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	redispkg "github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/redis"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/service"
	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"
)

// RouterDeps bundles all dependencies needed by HTTP handlers and middleware.
type RouterDeps struct {
	Logger           *slog.Logger
	Pool             *pgxpool.Pool
	Redis            *goredis.Client
	AuthService      *service.AuthService
	CatalogService   *service.CatalogService
	OrderService     *service.OrderService
	IdempotencyStore *redispkg.IdempotencyStore
	CORSOrigins      []string
	RateLimitRPM     int
	RateScope        string
}

// NewRouter constructs the Chi router with middleware and API v1 routes.
func NewRouter(deps RouterDeps) http.Handler {
	r := chi.NewRouter()

	scope := deps.RateScope
	if scope == "" {
		scope = "global"
	}

	r.Use(chimw.Recoverer)
	r.Use(middleware.RequestID)
	if deps.Logger != nil {
		r.Use(middleware.StructuredLogger(deps.Logger))
	}
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins: deps.CORSOrigins,
		AllowedMethods: []string{"GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders: []string{"Accept", "Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"},
		ExposedHeaders: []string{"X-Request-ID", "X-Cache", "X-Idempotency-Replayed", "X-RateLimit-Limit", "X-RateLimit-Remaining", "Retry-After"},
		MaxAge:         300,
	}))

	healthHandler := NewHealthHandler(deps.Pool, deps.Redis)
	authHandler := NewAuthHandler(deps.AuthService)
	catalogHandler := NewCatalogHandler(deps.CatalogService)
	orderHandler := NewOrderHandler(deps.OrderService, deps.IdempotencyStore)

	r.Get("/healthz", healthHandler.Healthz)
	r.Get("/readyz", healthHandler.Readyz)
	r.Get("/openapi.yaml", OpenAPISpec)
	r.Get("/docs", SwaggerUI)

	r.Route("/api/v1", func(api chi.Router) {
		api.Use(middleware.RateLimit(deps.Redis, deps.Logger, scope, deps.RateLimitRPM))

		api.Post("/auth/register", authHandler.Register)
		api.Post("/auth/login", authHandler.Login)

		api.Group(func(protected chi.Router) {
			protected.Use(middleware.AuthRequired(deps.AuthService))
			protected.Get("/auth/me", authHandler.Me)

			if deps.CatalogService != nil {
				protected.Get("/warehouses", catalogHandler.ListWarehouses)
				protected.Get("/products", catalogHandler.ListProducts)
				protected.Get("/products/{id}", catalogHandler.GetProduct)

				protected.Group(func(admin chi.Router) {
					admin.Use(middleware.RequireRole(model.RoleAdmin))
					admin.Post("/warehouses", catalogHandler.CreateWarehouse)
					admin.Post("/products", catalogHandler.CreateProduct)
					admin.Patch("/products/{id}", catalogHandler.UpdateProduct)
					admin.Post("/stocks/adjust", catalogHandler.AdjustStock)
				})
			}

			if deps.OrderService != nil {
				protected.Post("/orders", orderHandler.CreateOrder)
				protected.Get("/orders", orderHandler.ListOrders)
				protected.Get("/orders/{id}", orderHandler.GetOrder)

				protected.Group(func(admin chi.Router) {
					admin.Use(middleware.RequireRole(model.RoleAdmin))
					admin.Post("/transfers", orderHandler.CreateTransfer)
				})
			}
		})
	})

	return r
}
