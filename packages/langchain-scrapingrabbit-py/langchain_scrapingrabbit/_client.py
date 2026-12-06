"""A thin GET client for api.scrapingrabbit.com/v1.

The key only ever goes in the x-api-key header, never the URL, and is never included in an error message.
"""

from __future__ import annotations

import os
from typing import Any, Optional

import httpx

from langchain_scrapingrabbit._endpoints import ENDPOINTS

DEFAULT_BASE_URL = "https://api.scrapingrabbit.com/v1"
DEFAULT_TIMEOUT = 60.0


class ScrapingRabbitError(Exception):
    """An API refusal or transport failure. ``code`` is the API's error code (e.g. PAYMENT_REQUIRED) when sent."""

    def __init__(self, message: str, status: Optional[int] = None, code: Optional[str] = None) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


def find_endpoint(name: str) -> dict[str, Any]:
    """Look up an endpoint by name (``youtube_transcript``) or path (``/youtube/transcript``)."""
    for endpoint in ENDPOINTS:
        if endpoint["name"] == name or endpoint["path"] == name:
            return endpoint
    known = ", ".join(e["name"] for e in ENDPOINTS)
    raise ValueError(f'Unknown ScrapingRabbit endpoint "{name}". Known: {known}')


def _query(endpoint: dict[str, Any], params: dict[str, Any]) -> dict[str, str]:
    query: dict[str, str] = {}
    for param in endpoint["params"]:
        value = params.get(param["name"])
        if value is None or value == "":
            if param["required"]:
                raise ScrapingRabbitError(f'{endpoint["name"]} needs "{param["name"]}"', code="INVALID_PARAMETERS")
            continue
        query[param["name"]] = str(value)
    return query


def _data_or_raise(response: httpx.Response) -> Any:
    try:
        body = response.json()
    except ValueError:
        body = None
    if not response.is_success or not isinstance(body, dict) or body.get("success") is False:
        code = body.get("code") if isinstance(body, dict) else None
        reason = (body.get("message") if isinstance(body, dict) else None) or f"HTTP {response.status_code}"
        message = _with_next_step(f"{code}: {reason}" if code else reason, response)
        raise ScrapingRabbitError(message, response.status_code, code)
    return body.get("data")


def _with_next_step(message: str, response: httpx.Response) -> str:
    """Adds what to do next for rate limits and timeouts. Failed calls are not charged."""
    if response.status_code == 429:
        retry_after = response.headers.get("retry-after")
        return f"{message} Retry after {retry_after} seconds." if retry_after else f"{message} Wait a moment and retry."
    if response.status_code in (502, 503, 504):
        return f"{message} This is usually temporary; retrying the same call often works. Nothing was charged."
    return message


class ScrapingRabbitClient:
    """Calls one endpoint and returns its ``data``. Sync and async."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = DEFAULT_TIMEOUT,
    ) -> None:
        self._api_key = api_key or os.environ.get("SCRAPINGRABBIT_API_KEY")
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout

    def _prepare(self, endpoint_name: str, params: dict[str, Any]) -> tuple[str, dict[str, str], dict[str, str]]:
        endpoint = find_endpoint(endpoint_name)
        if not self._api_key:
            raise ScrapingRabbitError(
                "No API key. Pass api_key or set SCRAPINGRABBIT_API_KEY "
                "(free key at https://scrapingrabbit.com/dashboard/keys).",
                code="MISSING_API_KEY",
            )
        headers = {"x-api-key": self._api_key, "accept": "application/json"}
        return self._base_url + endpoint["path"], _query(endpoint, params), headers

    def call(self, endpoint_name: str, params: Optional[dict[str, Any]] = None) -> Any:
        url, query, headers = self._prepare(endpoint_name, params or {})
        try:
            response = httpx.get(url, params=query, headers=headers, timeout=self._timeout)
        except httpx.HTTPError as error:
            raise ScrapingRabbitError(f"Could not reach the ScrapingRabbit API: {type(error).__name__}") from None
        return _data_or_raise(response)

    async def acall(self, endpoint_name: str, params: Optional[dict[str, Any]] = None) -> Any:
        url, query, headers = self._prepare(endpoint_name, params or {})
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as http:
                response = await http.get(url, params=query, headers=headers)
        except httpx.HTTPError as error:
            raise ScrapingRabbitError(f"Could not reach the ScrapingRabbit API: {type(error).__name__}") from None
        return _data_or_raise(response)
