package handler

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/httpx"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/middleware"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/model"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/repository"
	"github.com/douzxy/stockflow-engine/services/order-inventory-api/internal/service"
)

// AuthHandler serves authentication and user identity endpoints.
type AuthHandler struct {
	authSvc *service.AuthService
}

// NewAuthHandler constructs an AuthHandler.
func NewAuthHandler(authSvc *service.AuthService) *AuthHandler {
	return &AuthHandler{authSvc: authSvc}
}

// Register handles POST /api/v1/auth/register.
func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	var req model.RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, "Invalid JSON request body", nil)
		return
	}

	user, err := h.authSvc.Register(r.Context(), req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrValidation):
			httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, err.Error(), nil)
		case errors.Is(err, repository.ErrDuplicateEmail):
			httpx.Error(w, r, http.StatusConflict, model.ErrCodeDuplicateConflict, "Email is already registered", nil)
		default:
			httpx.Error(w, r, http.StatusInternalServerError, model.ErrCodeInternalError, "Failed to register user", nil)
		}
		return
	}

	httpx.Success(w, r, http.StatusCreated, user, nil)
}

// Login handles POST /api/v1/auth/login.
func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req model.LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.Error(w, r, http.StatusBadRequest, model.ErrCodeValidation, "Invalid JSON request body", nil)
		return
	}

	resp, err := h.authSvc.Login(r.Context(), req)
	if err != nil {
		if errors.Is(err, service.ErrInvalidCredentials) {
			httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Invalid email or password", nil)
			return
		}
		httpx.Error(w, r, http.StatusInternalServerError, model.ErrCodeInternalError, "Failed to authenticate", nil)
		return
	}

	httpx.Success(w, r, http.StatusOK, resp, nil)
}

// Me handles GET /api/v1/auth/me.
func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.AuthClaimsFromContext(r.Context())
	if !ok {
		httpx.Error(w, r, http.StatusUnauthorized, model.ErrCodeUnauthorized, "Authentication required", nil)
		return
	}

	user, err := h.authSvc.Me(r.Context(), claims.UserID)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			httpx.Error(w, r, http.StatusNotFound, model.ErrCodeNotFound, "User not found", nil)
			return
		}
		httpx.Error(w, r, http.StatusInternalServerError, model.ErrCodeInternalError, "Failed to fetch profile", nil)
		return
	}

	httpx.Success(w, r, http.StatusOK, user, nil)
}
