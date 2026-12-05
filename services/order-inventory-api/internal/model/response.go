package model

// Canonical API error codes matching docs/API_CONTRACT.md.
const (
	ErrCodeValidation            = "VALIDATION_ERROR"
	ErrCodeMissingIdempotencyKey = "MISSING_IDEMPOTENCY_KEY"
	ErrCodeUnauthorized          = "UNAUTHORIZED"
	ErrCodeForbidden             = "FORBIDDEN"
	ErrCodeNotFound              = "NOT_FOUND"
	ErrCodeDuplicateConflict     = "DUPLICATE_CONFLICT"
	ErrCodeInsufficientStock     = "INSUFFICIENT_STOCK"
	ErrCodeIdempotencyInFlight   = "IDEMPOTENCY_IN_FLIGHT"
	ErrCodeIdempotencyConflict   = "IDEMPOTENCY_CONFLICT"
	ErrCodeRateLimited           = "RATE_LIMITED"
	ErrCodeInternalError         = "INTERNAL_ERROR"
)

// Meta holds pagination and tracing metadata for success responses.
type Meta struct {
	Page      *int   `json:"page,omitempty"`
	Limit     *int   `json:"limit,omitempty"`
	Total     *int64 `json:"total,omitempty"`
	RequestID string `json:"request_id,omitempty"`
}

// SuccessEnvelope wraps every successful JSON API response.
type SuccessEnvelope struct {
	Data any   `json:"data"`
	Meta *Meta `json:"meta,omitempty"`
}

// ErrorBody represents the structured error object in failed responses.
type ErrorBody struct {
	Code      string `json:"code"`
	Message   string `json:"message"`
	RequestID string `json:"request_id,omitempty"`
	Details   any    `json:"details,omitempty"`
}

// ErrorEnvelope wraps every failed JSON API response.
type ErrorEnvelope struct {
	Error ErrorBody `json:"error"`
}
