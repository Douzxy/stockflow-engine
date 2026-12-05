package middleware

import (
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/httpx"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	goredis "github.com/redis/go-redis/v9"
)

var fixedWindowScript = goredis.NewScript(`
local current = redis.call("INCR", KEYS[1])
if current == 1 then
    redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
end
return current
`)

// RateLimit enforces a Redis-backed fixed-window request quota per minute.
func RateLimit(redisClient *goredis.Client, logger *slog.Logger, scope string, maxPerMinute int) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if redisClient == nil || maxPerMinute <= 0 {
				next.ServeHTTP(w, r)
				return
			}

			identifier := resolveClientIdentifier(r)
			now := time.Now().UTC()
			bucket := now.Unix() / 60
			key := fmt.Sprintf("sf:rl:%s:%s:%d", scope, identifier, bucket)

			count, err := fixedWindowScript.Run(r.Context(), redisClient, []string{key}, 65).Int64()
			if err != nil {
				if logger != nil {
					logger.Warn("rate_limiter_error", "error", err.Error(), "scope", scope)
				}
				next.ServeHTTP(w, r)
				return
			}

			remaining := max(0, int64(maxPerMinute)-count)
			w.Header().Set("X-RateLimit-Limit", strconv.Itoa(maxPerMinute))
			w.Header().Set("X-RateLimit-Remaining", strconv.FormatInt(remaining, 10))

			if count > int64(maxPerMinute) {
				retryAfter := 60 - (now.Unix() % 60)
				w.Header().Set("Retry-After", strconv.FormatInt(retryAfter, 10))
				httpx.Error(
					w, r, http.StatusTooManyRequests, model.ErrCodeRateLimited,
					"Rate limit exceeded. Please retry later.",
					map[string]any{"retry_after_seconds": retryAfter},
				)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func resolveClientIdentifier(r *http.Request) string {
	if claims, ok := AuthClaimsFromContext(r.Context()); ok && claims.UserID != "" {
		return "user:" + claims.UserID
	}
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		first, _, _ := strings.Cut(xff, ",")
		if ip := strings.TrimSpace(first); ip != "" {
			return "ip:" + ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return "ip:" + host
	}
	return "ip:" + r.RemoteAddr
}
