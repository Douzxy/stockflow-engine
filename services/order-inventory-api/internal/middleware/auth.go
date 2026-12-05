package middleware

import (
	"context"
	"net/http"
	"slices"
	"strings"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/httpx"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/service"
)

type authCtxKey string

const claimsContextKey authCtxKey = "auth_claims"

// AuthClaimsFromContext extracts authenticated JWT claims from the request context.
func AuthClaimsFromContext(ctx context.Context) (service.AuthClaims, bool) {
	c, ok := ctx.Value(claimsContextKey).(service.AuthClaims)
	return c, ok
}

// WithAuthClaims stores AuthClaims into context (exported for unit tests).
func WithAuthClaims(ctx context.Context, claims service.AuthClaims) context.Context {
	return context.WithValue(ctx, claimsContextKey, claims)
}

// AuthRequired verifies the Bearer JWT token and populates AuthClaims in context.
func AuthRequired(authSvc *service.AuthService) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			rawHeader := strings.TrimSpace(r.Header.Get("Authorization"))
			if rawHeader == "" {
				httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Missing Authorization header", nil)
				return
			}

			parts := strings.SplitN(rawHeader, " ", 2)
			if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || strings.TrimSpace(parts[1]) == "" {
				httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Invalid Authorization header format", nil)
				return
			}

			claims, err := authSvc.ParseToken(strings.TrimSpace(parts[1]))
			if err != nil {
				httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Invalid or expired token", nil)
				return
			}

			next.ServeHTTP(w, r.WithContext(WithAuthClaims(r.Context(), claims)))
		})
	}
}

// RequireRole allows access only if the authenticated user holds one of the allowed roles.
func RequireRole(allowedRoles ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := AuthClaimsFromContext(r.Context())
			if !ok {
				httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Authentication required", nil)
				return
			}
			if !slices.Contains(allowedRoles, claims.Role) {
				httpx.Error(w, r, http.StatusForbidden, model.ErrCodeForbidden, "Insufficient permissions for this resource", nil)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
