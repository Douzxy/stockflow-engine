FROM golang:1.26-alpine AS builder

WORKDIR /src

# Download modules first for clean Docker layer caching
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/order-inventory-api ./cmd/api

FROM alpine:3.21

RUN apk add --no-cache ca-certificates tzdata && \
    addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app
COPY --from=builder /out/order-inventory-api /app/order-inventory-api

USER appuser

EXPOSE 8080

CMD ["/app/order-inventory-api"]
