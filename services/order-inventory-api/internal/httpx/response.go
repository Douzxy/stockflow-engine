package httpx

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
)

type ctxKey string

const requestIDKey ctxKey = "request_id"

// WithRequestID stores a request correlation ID in context.
func WithRequestID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, requestIDKey, id)
}

// RequestID retrieves the correlation ID from context.
func RequestID(ctx context.Context) string {
	if v, ok := ctx.Value(requestIDKey).(string); ok {
		return v
	}
	return ""
}

// JSON writes a JSON payload with explicit HTTP status.
func JSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

// Success writes the canonical {data, meta} success envelope.
func Success(w http.ResponseWriter, r *http.Request, status int, data any, meta *model.Meta) {
	if meta == nil {
		meta = &model.Meta{}
	}
	if meta.RequestID == "" {
		meta.RequestID = RequestID(r.Context())
	}
	JSON(w, status, model.SuccessEnvelope{
		Data: data,
		Meta: meta,
	})
}

// Error writes the canonical {error: {code, message, request_id, details}} error envelope.
func Error(w http.ResponseWriter, r *http.Request, status int, code, message string, details any) {
	JSON(w, status, model.ErrorEnvelope{
		Error: model.ErrorBody{
			Code:      code,
			Message:   message,
			RequestID: RequestID(r.Context()),
			Details:   details,
		},
	})
}
