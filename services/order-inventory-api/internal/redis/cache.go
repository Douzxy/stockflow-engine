package redis

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"time"

	goredis "github.com/redis/go-redis/v9"
)

const (
	productVersionKey = "sf:cache:products:version"
	productListTTL    = 60 * time.Second
	productDetailTTL  = 120 * time.Second
)

// CatalogCache wraps versioned product listing keys and per-product detail cache keys.
type CatalogCache struct {
	client *goredis.Client
}

// NewCatalogCache builds a Redis-backed CatalogCache.
func NewCatalogCache(client *goredis.Client) *CatalogCache {
	return &CatalogCache{client: client}
}

// ListKey builds a deterministic cache key scoped by version, search, category, page, and limit.
func (c *CatalogCache) ListKey(ctx context.Context, search, category string, page, limit int) string {
	ver := "1"
	if c != nil && c.client != nil {
		if v, err := c.client.Get(ctx, productVersionKey).Result(); err == nil && v != "" {
			ver = v
		}
	}
	raw := fmt.Sprintf("s=%s|c=%s|p=%d|l=%d", search, category, page, limit)
	sum := sha256.Sum256([]byte(raw))
	return fmt.Sprintf("sf:cache:products:list:v%s:%s", ver, hex.EncodeToString(sum[:8]))
}

// DetailKey returns the cache key for a product detail response.
func (c *CatalogCache) DetailKey(productID string) string {
	return "sf:cache:product:" + productID
}

// Get retrieves a cached JSON payload if present.
func (c *CatalogCache) Get(ctx context.Context, key string) ([]byte, bool) {
	if c == nil || c.client == nil {
		return nil, false
	}
	val, err := c.client.Get(ctx, key).Bytes()
	if err != nil || len(val) == 0 {
		return nil, false
	}
	return val, true
}

// SetList caches a product listing JSON payload for 60s.
func (c *CatalogCache) SetList(ctx context.Context, key string, payload []byte) {
	if c == nil || c.client == nil {
		return
	}
	_ = c.client.Set(ctx, key, payload, productListTTL).Err()
}

// SetDetail caches a product detail JSON payload for 120s.
func (c *CatalogCache) SetDetail(ctx context.Context, productID string, payload []byte) {
	if c == nil || c.client == nil {
		return
	}
	_ = c.client.Set(ctx, c.DetailKey(productID), payload, productDetailTTL).Err()
}

// InvalidateCatalog bumps the list cache version and deletes affected product detail entries.
func (c *CatalogCache) InvalidateCatalog(ctx context.Context, productIDs ...string) {
	if c == nil || c.client == nil {
		return
	}
	pipe := c.client.Pipeline()
	pipe.Incr(ctx, productVersionKey)
	if len(productIDs) > 0 {
		keys := make([]string, 0, len(productIDs))
		for _, id := range productIDs {
			if id != "" {
				keys = append(keys, c.DetailKey(id))
			}
		}
		if len(keys) > 0 {
			pipe.Del(ctx, keys...)
		}
	}
	_, _ = pipe.Exec(ctx)
}
