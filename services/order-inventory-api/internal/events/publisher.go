package events

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
)

const StockStreamKey = "sf:events:stock"

// StockEventItem describes one warehouse/SKU balance transition inside a domain event.
type StockEventItem struct {
	WarehouseID  string `json:"warehouse_id"`
	ProductID    string `json:"product_id"`
	Delta        int    `json:"delta"`
	BalanceAfter int    `json:"balance_after"`
	MinThreshold int    `json:"min_threshold"`
}

// StockEvent matches the canonical sf:events:stock payload schema in docs/API_CONTRACT.md.
type StockEvent struct {
	EventID     string           `json:"event_id"`
	EventType   string           `json:"event_type"`
	OccurredAt  string           `json:"occurred_at"`
	ReferenceID string           `json:"reference_id"`
	OrderNumber string           `json:"order_number,omitempty"`
	TotalAmount int64            `json:"total_amount,omitempty"`
	Items       []StockEventItem `json:"items"`
}

// StreamPublisher emits domain events to Redis Streams.
type StreamPublisher struct {
	client *goredis.Client
}

// NewStreamPublisher creates a Redis StreamPublisher.
func NewStreamPublisher(client *goredis.Client) *StreamPublisher {
	return &StreamPublisher{client: client}
}

// Publish writes an event payload onto sf:events:stock with capped length.
func (p *StreamPublisher) Publish(ctx context.Context, evt StockEvent) error {
	if p == nil || p.client == nil {
		return nil
	}
	if evt.EventID == "" {
		evt.EventID = uuid.NewString()
	}
	if evt.OccurredAt == "" {
		evt.OccurredAt = time.Now().UTC().Format(time.RFC3339)
	}
	raw, err := json.Marshal(evt)
	if err != nil {
		return fmt.Errorf("marshal stock event: %w", err)
	}
	return p.client.XAdd(ctx, &goredis.XAddArgs{
		Stream: StockStreamKey,
		MaxLen: 10000,
		Approx: true,
		Values: map[string]any{"payload": string(raw)},
	}).Err()
}
