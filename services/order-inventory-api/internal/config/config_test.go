package config_test

import (
	"testing"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/config"
	"github.com/jackc/pgx/v5/pgxpool"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCloudTLSConfigAndURIParsing(t *testing.T) {
	neonURL := "postgresql://user:pass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
	upstashURL := "rediss://default:secret-token@demo-endpoint.upstash.io:6379"

	t.Setenv("PORT", "10000")
	t.Setenv("DATABASE_URL", neonURL)
	t.Setenv("REDIS_URL", upstashURL)
	t.Setenv("JWT_SECRET", "render-cloud-jwt-secret-min-32-chars")

	cfg, err := config.Load()
	require.NoError(t, err)
	assert.Equal(t, "10000", cfg.Port)

	pgCfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	require.NoError(t, err)
	assert.NotNil(t, pgCfg.ConnConfig.TLSConfig, "Neon sslmode=require must configure TLS")

	redisOpts, err := goredis.ParseURL(cfg.RedisURL)
	require.NoError(t, err)
	assert.NotNil(t, redisOpts.TLSConfig, "Upstash rediss:// must configure TLS")
}
