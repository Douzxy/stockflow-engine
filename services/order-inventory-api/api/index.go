package api

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"sync"
	"time"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/config"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/database"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/events"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/handler"
	redispkg "github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/redis"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/repository"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/service"
)

var (
	initOnce   sync.Once
	appHandler http.Handler
	initErr    error
)

func initRouter() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))

	cfg, err := config.Load()
	if err != nil {
		logger.Error("config_load_failed", "error", err.Error())
		initErr = err
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	pool, err := database.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		logger.Error("postgres_init_failed", "error", err.Error())
		initErr = err
		return
	}

	redisClient, err := redispkg.NewClient(ctx, cfg.RedisURL)
	if err != nil {
		logger.Error("redis_init_failed", "error", err.Error())
		pool.Close()
		initErr = err
		return
	}

	userRepo := repository.NewUserRepository(pool)
	authSvc := service.NewAuthService(userRepo, cfg.JWTSecret, cfg.JWTTTLHours)
	catalogRepo := repository.NewCatalogRepository(pool)
	catalogCache := redispkg.NewCatalogCache(redisClient)
	publisher := events.NewStreamPublisher(redisClient)
	catalogSvc := service.NewCatalogService(catalogRepo, catalogCache, publisher, logger)
	orderRepo := repository.NewOrderRepository(pool)
	idemStore := redispkg.NewIdempotencyStore(redisClient)
	orderSvc := service.NewOrderService(orderRepo, catalogCache, publisher, logger)

	appHandler = handler.NewRouter(handler.RouterDeps{
		Logger:           logger,
		Pool:             pool,
		Redis:            redisClient,
		AuthService:      authSvc,
		CatalogService:   catalogSvc,
		OrderService:     orderSvc,
		IdempotencyStore: idemStore,
		CORSOrigins:      cfg.CORSOrigins,
		RateLimitRPM:     cfg.RateLimitRPM,
		RateScope:        "api",
	})
}

// Handler is the Vercel Go serverless entry point forwarding all routes to Chi.
func Handler(w http.ResponseWriter, r *http.Request) {
	initOnce.Do(initRouter)
	if initErr != nil || appHandler == nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"error": map[string]string{
				"code":    "INIT_ERROR",
				"message": "service initialization failed",
			},
		})
		return
	}
	appHandler.ServeHTTP(w, r)
}
