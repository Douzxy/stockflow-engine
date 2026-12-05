from dataclasses import dataclass
from typing import Annotated

import jwt
from fastapi import Depends, Header, Request

from analytics.envelope import APIError


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: str
    email: str
    role: str


def get_current_user(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> AuthenticatedUser:
    if not authorization:
        raise APIError(401, "UNAUTHORIZED", "Missing Authorization header")

    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise APIError(401, "UNAUTHORIZED", "Invalid Authorization header format")

    secret: str = request.app.state.settings.jwt_secret
    try:
        payload = jwt.decode(parts[1].strip(), secret, algorithms=["HS256"])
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
