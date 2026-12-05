package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/config"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/database"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/events"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/handler"
	redispkg "github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/redis"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/repository"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/service"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))

	cfg, err := config.Load()
	if err != nil {
		logger.Error("config_load_failed", "error", err.Error())
		os.Exit(1)
	}

	rootCtx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := database.NewPool(rootCtx, cfg.DatabaseURL)
	if err != nil {
		logger.Error("postgres_init_failed", "error", err.Error())
		os.Exit(1)
	}
	defer pool.Close()

	redisClient, err := redispkg.NewClient(rootCtx, cfg.RedisURL)
	if err != nil {
		logger.Error("redis_init_failed", "error", err.Error())
		os.Exit(1)
	}
	defer func() { _ = redisClient.Close() }()

	userRepo := repository.NewUserRepository(pool)
	authSvc := service.NewAuthService(userRepo, cfg.JWTSecret, cfg.JWTTTLHours)
	catalogRepo := repository.NewCatalogRepository(pool)
	catalogCache := redispkg.NewCatalogCache(redisClient)
	publisher := events.NewStreamPublisher(redisClient)
	catalogSvc := service.NewCatalogService(catalogRepo, catalogCache, publisher, logger)
	orderRepo := repository.NewOrderRepository(pool)
	idemStore := redispkg.NewIdempotencyStore(redisClient)
	orderSvc := service.NewOrderService(orderRepo, catalogCache, publisher, logger)

	router := handler.NewRouter(handler.RouterDeps{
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

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("server_starting", "addr", srv.Addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	select {
	case <-rootCtx.Done():
		logger.Info("shutdown_signal_received")
	case err := <-errCh:
		logger.Error("server_error", "error", err.Error())
		os.Exit(1)
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful_shutdown_failed", "error", err.Error())
		os.Exit(1)
	}
	logger.Info("server_stopped")
}
