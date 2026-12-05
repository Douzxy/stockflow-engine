from dataclasses import dataclass
from typing import Annotated

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from analytics.envelope import APIError

_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: str
    email: str
    role: str


def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> AuthenticatedUser:
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise APIError(401, "UNAUTHORIZED", "Missing or invalid Authorization header")

    secret: str = request.app.state.settings.jwt_secret
    try:
        payload = jwt.decode(credentials.credentials.strip(), secret, algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise APIError(401, "UNAUTHORIZED", "Invalid or expired token") from exc

    user_id = payload.get("sub")
    email = payload.get("email", "")
    role = payload.get("role", "")
    if not user_id or not role:
        raise APIError(401, "UNAUTHORIZED", "Token missing required claims")

    return AuthenticatedUser(user_id=str(user_id), email=str(email), role=str(role))


def require_admin(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    if user.role != "admin":
        raise APIError(403, "FORBIDDEN", "Admin role required for this action")
    return user
