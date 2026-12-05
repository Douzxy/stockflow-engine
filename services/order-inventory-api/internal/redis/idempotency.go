package redis

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	goredis "github.com/redis/go-redis/v9"
)

const idempotencyTTL = 24 * time.Hour

var (
	ErrIdempotencyInFlight = errors.New("request with this Idempotency-Key is currently processing")
	ErrIdempotencyConflict = errors.New("Idempotency-Key was already used with a different request payload")
)

type idempotencyRecord struct {
	Status      string `json:"status"` // "processing" | "done"
	RequestHash string `json:"request_hash"`
	HTTPStatus  int    `json:"http_status,omitempty"`
	Body        []byte `json:"body,omitempty"`
}

// IdempotencyStore manages Redis-backed request deduplication for POST /api/v1/orders.
type IdempotencyStore struct {
	client *goredis.Client
}

// NewIdempotencyStore builds an IdempotencyStore.
func NewIdempotencyStore(client *goredis.Client) *IdempotencyStore {
	return &IdempotencyStore{client: client}
}

func (s *IdempotencyStore) Key(userID, idemKey string) string {
	return fmt.Sprintf("sf:idem:%s:%s", userID, idemKey)
}

// HashBody computes a SHA-256 hex digest of raw request bytes.
func HashBody(raw []byte) string {
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}

// Begin attempts to acquire an idempotency lock or replay a completed response.
// Returns (cachedStatus, cachedBody, replayed, error).
func (s *IdempotencyStore) Begin(ctx context.Context, userID, idemKey, reqHash string) (int, []byte, bool, error) {
	if s == nil || s.client == nil {
		return 0, nil, false, nil
	}
	key := s.Key(userID, idemKey)
	procBytes, err := json.Marshal(idempotencyRecord{
		Status:      "processing",
		RequestHash: reqHash,
	})
	if err != nil {
		return 0, nil, false, err
	}

	acquired, err := s.client.SetNX(ctx, key, procBytes, idempotencyTTL).Result()
	if err != nil {
		return 0, nil, false, fmt.Errorf("idempotency setnx: %w", err)
	}
	if acquired {
		return 0, nil, false, nil
	}

	existingRaw, err := s.client.Get(ctx, key).Bytes()
	if err != nil {
		if errors.Is(err, goredis.Nil) {
			return 0, nil, false, ErrIdempotencyInFlight
		}
		return 0, nil, false, fmt.Errorf("idempotency get: %w", err)
	}

	var rec idempotencyRecord
	if err := json.Unmarshal(existingRaw, &rec); err != nil {
		return 0, nil, false, ErrIdempotencyInFlight
	}
	if rec.RequestHash != reqHash {
		return 0, nil, false, ErrIdempotencyConflict
	}
	if rec.Status == "processing" {
		return 0, nil, false, ErrIdempotencyInFlight
	}
	return rec.HTTPStatus, rec.Body, true, nil
}

// Complete persists the final serialized HTTP response for future retries.
func (s *IdempotencyStore) Complete(ctx context.Context, userID, idemKey, reqHash string, httpStatus int, body []byte) {
	if s == nil || s.client == nil {
		return
	}
	raw, err := json.Marshal(idempotencyRecord{
		Status:      "done",
		RequestHash: reqHash,
		HTTPStatus:  httpStatus,
		Body:        body,
	})
	if err != nil {
		return
	}
	_ = s.client.Set(ctx, s.Key(userID, idemKey), raw, idempotencyTTL).Err()
}

// Release removes the processing lock when a transaction fails before completion so the client may retry.
func (s *IdempotencyStore) Release(ctx context.Context, userID, idemKey string) {
	if s == nil || s.client == nil {
		return
	}
	_ = s.client.Del(ctx, s.Key(userID, idemKey)).Err()
}
