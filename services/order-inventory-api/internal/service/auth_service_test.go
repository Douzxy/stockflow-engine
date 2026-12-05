package service_test

import (
	"context"
	"testing"
	"time"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/repository"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/service"
	"github.com/golang-jwt/jwt/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type fakeUserStore struct {
	byEmail map[string]model.User
	byID    map[string]model.User
}

func newFakeUserStore() *fakeUserStore {
	return &fakeUserStore{
		byEmail: make(map[string]model.User),
		byID:    make(map[string]model.User),
	}
}

func (f *fakeUserStore) Create(_ context.Context, email, passwordHash, fullName, role string) (model.User, error) {
	if _, exists := f.byEmail[email]; exists {
		return model.User{}, repository.ErrDuplicateEmail
	}
	u := model.User{
		ID:           "00000000-0000-0000-0000-000000000099",
		Email:        email,
		PasswordHash: passwordHash,
		FullName:     fullName,
		Role:         role,
		CreatedAt:    time.Now().UTC(),
	}
	f.byEmail[email] = u
	f.byID[u.ID] = u
	return u, nil
}

func (f *fakeUserStore) FindByEmail(_ context.Context, email string) (model.User, error) {
	u, ok := f.byEmail[email]
	if !ok {
		return model.User{}, repository.ErrNotFound
	}
	return u, nil
}

func (f *fakeUserStore) FindByID(_ context.Context, id string) (model.User, error) {
	u, ok := f.byID[id]
	if !ok {
		return model.User{}, repository.ErrNotFound
	}
	return u, nil
}

func TestAuthService_RegisterValidationAndDefaultRole(t *testing.T) {
	store := newFakeUserStore()
	svc := service.NewAuthService(store, "unit-test-secret-minimum-32-chars!!", 24)
	ctx := context.Background()

	_, err := svc.Register(ctx, model.RegisterRequest{Email: "bad-email", Password: "password123", FullName: "Test"})
	require.ErrorIs(t, err, service.ErrValidation)

	_, err = svc.Register(ctx, model.RegisterRequest{Email: "ok@stockflow.dev", Password: "short", FullName: "Test"})
	require.ErrorIs(t, err, service.ErrValidation)

	_, err = svc.Register(ctx, model.RegisterRequest{Email: "ok@stockflow.dev", Password: "password123", FullName: "   "})
	require.ErrorIs(t, err, service.ErrValidation)

	user, err := svc.Register(ctx, model.RegisterRequest{
		Email:    "  User@StockFlow.dev ",
		Password: "password123",
		FullName: "Test Staff",
	})
	require.NoError(t, err)
	assert.Equal(t, "user@stockflow.dev", user.Email)
	assert.Equal(t, model.RoleStaff, user.Role)
	assert.NotEmpty(t, user.PasswordHash)
}

func TestAuthService_TokenSignAndValidation(t *testing.T) {
	store := newFakeUserStore()
	secret := "unit-test-secret-minimum-32-chars!!"
	svc := service.NewAuthService(store, secret, 2)

	u := model.User{
		ID:    "11111111-1111-1111-1111-111111111111",
		Email: "user@stockflow.dev",
		Role:  model.RoleAdmin,
	}

	token, err := svc.SignToken(u)
	require.NoError(t, err)

	claims, err := svc.ParseToken(token)
	require.NoError(t, err)
	assert.Equal(t, u.ID, claims.UserID)
	assert.Equal(t, u.Email, claims.Email)
	assert.Equal(t, model.RoleAdmin, claims.Role)

	// Reject token signed with wrong secret
	otherSvc := service.NewAuthService(store, "different-secret-minimum-32-chars!!", 2)
	_, err = otherSvc.ParseToken(token)
	require.ErrorIs(t, err, service.ErrInvalidToken)

	// Reject expired token
	expired := jwt.NewWithClaims(jwt.SigningMethodHS256, service.AuthClaims{
		UserID: u.ID,
		Email:  u.Email,
		Role:   u.Role,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   u.ID,
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(-5 * time.Minute)),
		},
	})
	expiredStr, err := expired.SignedString([]byte(secret))
	require.NoError(t, err)
	_, err = svc.ParseToken(expiredStr)
	require.ErrorIs(t, err, service.ErrInvalidToken)

	// Reject alg=none token
	noneToken := jwt.NewWithClaims(jwt.SigningMethodNone, service.AuthClaims{
		UserID: u.ID,
		Email:  u.Email,
		Role:   model.RoleAdmin,
	})
	noneStr, err := noneToken.SignedString(jwt.UnsafeAllowNoneSignatureType)
	require.NoError(t, err)
	_, err = svc.ParseToken(noneStr)
	require.ErrorIs(t, err, service.ErrInvalidToken)
}
