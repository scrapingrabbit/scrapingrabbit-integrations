"""Mocked-HTTP tests: respx intercepts every request, so no network is used (pytest-socket blocks it too)."""

import json
from pathlib import Path

import httpx
import pytest
import respx
from pydantic import ValidationError

from langchain_scrapingrabbit import (
    ENDPOINTS,
    ScrapingRabbitClient,
    ScrapingRabbitError,
    ScrapingRabbitTool,
    get_scrapingrabbit_tools,
)

BASE = "https://api.scrapingrabbit.com/v1"
KEY = "sr_live_test_key"
SPEC = Path(__file__).resolve().parents[4] / "spec" / "openapi.json"


def test_endpoints_match_spec() -> None:
    if not SPEC.exists():
        pytest.skip("spec snapshot not present (package used outside the monorepo)")
    spec = json.loads(SPEC.read_text())
    spec_paths = sorted(p for p, item in spec["paths"].items() if "get" in item)
    assert sorted(e["path"] for e in ENDPOINTS) == spec_paths


def test_get_tools_builds_one_per_endpoint_and_filters() -> None:
    tools = get_scrapingrabbit_tools(api_key=KEY)
    assert len(tools) == len(ENDPOINTS) - 1
    assert len({t.name for t in tools}) == len(tools)
    assert all(t.name.startswith("scrapingrabbit_") for t in tools)
    youtube = get_scrapingrabbit_tools(api_key=KEY, groups=["YouTube"])
    assert youtube and all(t.name.startswith("scrapingrabbit_youtube") for t in youtube)
    only = get_scrapingrabbit_tools(api_key=KEY, include=["/youtube/transcript"])
    assert [t.name for t in only] == ["scrapingrabbit_youtube_transcript"]


def test_unknown_endpoint_is_rejected() -> None:
    with pytest.raises(ValueError, match="Unknown ScrapingRabbit endpoint"):
        ScrapingRabbitTool(endpoint="nope", api_key=KEY)


@respx.mock
def test_tool_sends_header_and_query_and_returns_data() -> None:
    route = respx.get(f"{BASE}/youtube/comments").mock(
        return_value=httpx.Response(200, json={"success": True, "data": {"comments": [1, 2]}})
    )
    tool = ScrapingRabbitTool(endpoint="youtube_comment_extractor", api_key=KEY)
    out = tool.invoke({"url": "https://youtu.be/abc", "next_page_token": "tok"})
    assert json.loads(out) == {"comments": [1, 2]}
    request = route.calls.last.request
    assert request.headers["x-api-key"] == KEY
    assert request.url.params["url"] == "https://youtu.be/abc"
    assert request.url.params["next_page_token"] == "tok"
    assert KEY not in str(request.url)


@respx.mock
def test_optional_param_left_out_when_not_given() -> None:
    route = respx.get(f"{BASE}/youtube/comments").mock(
        return_value=httpx.Response(200, json={"success": True, "data": {}})
    )
    ScrapingRabbitTool(endpoint="youtube_comment_extractor", api_key=KEY).invoke({"url": "u"})
    assert "next_page_token" not in route.calls.last.request.url.params


def test_schema_requires_required_param() -> None:
    tool = ScrapingRabbitTool(endpoint="youtube_transcript", api_key=KEY)
    with pytest.raises(ValidationError):
        tool.invoke({})


@respx.mock
def test_api_refusal_is_text_for_tool_and_error_for_client() -> None:
    respx.get(f"{BASE}/tiktok/profile").mock(
        return_value=httpx.Response(
            402, json={"success": False, "code": "PAYMENT_REQUIRED", "message": "Out of credits."}
        )
    )
    out = ScrapingRabbitTool(endpoint="tiktok_profile_viewer", api_key=KEY).invoke({"username": "mrbeast"})
    assert out.startswith("Error: PAYMENT_REQUIRED: Out of credits.")
    with pytest.raises(ScrapingRabbitError) as info:
        ScrapingRabbitClient(api_key=KEY).call("tiktok_profile_viewer", {"username": "x"})
    assert info.value.status == 402 and info.value.code == "PAYMENT_REQUIRED"


@respx.mock
def test_non_json_and_network_errors_do_not_leak_key() -> None:
    respx.get(f"{BASE}/email/verify").mock(return_value=httpx.Response(502, text="<html>bad gateway</html>"))
    with pytest.raises(ScrapingRabbitError, match="HTTP 502"):
        ScrapingRabbitClient(api_key=KEY).call("email_verifier", {"email": "a@b.co"})
    respx.get(f"{BASE}/seo/domain-age").mock(side_effect=httpx.ConnectError("boom"))
    with pytest.raises(ScrapingRabbitError) as info:
        ScrapingRabbitClient(api_key=KEY).call("domain_age_checker", {"domain": "example.com"})
    assert "Could not reach" in str(info.value) and KEY not in str(info.value)


def test_missing_key_fails_before_request(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SCRAPINGRABBIT_API_KEY", raising=False)
    with respx.mock(assert_all_called=False) as mock:
        with pytest.raises(ScrapingRabbitError) as info:
            ScrapingRabbitClient().call("email_verifier", {"email": "a@b.co"})
        assert info.value.code == "MISSING_API_KEY"
        assert not mock.calls


def test_key_is_secret_in_repr() -> None:
    tool = ScrapingRabbitTool(endpoint="youtube_transcript", api_key=KEY)
    assert KEY not in repr(tool)


@respx.mock
async def test_async_tool() -> None:
    respx.get(f"{BASE}/google/news").mock(
        return_value=httpx.Response(200, json={"success": True, "data": {"items": []}})
    )
    out = await ScrapingRabbitTool(endpoint="google_news_search", api_key=KEY).ainvoke({"query": "ai"})
    assert json.loads(out) == {"items": []}


@respx.mock
def test_429_surfaces_code_message_and_retry_after() -> None:
    respx.get(f"{BASE}/email/verify").mock(
        return_value=httpx.Response(
            429,
            headers={"retry-after": "12"},
            json={"success": False, "code": "RATE_LIMITED", "message": "Too many requests for your plan this minute."},
        )
    )
    with pytest.raises(ScrapingRabbitError) as info:
        ScrapingRabbitClient(api_key=KEY).call("email_verifier", {"email": "a@b.co"})
    assert info.value.status == 429
    assert info.value.code == "RATE_LIMITED"
    assert str(info.value) == "RATE_LIMITED: Too many requests for your plan this minute. Retry after 12 seconds."


@respx.mock
async def test_504_upstream_timeout_suggests_retrying() -> None:
    respx.get(f"{BASE}/tiktok/transcript").mock(
        return_value=httpx.Response(
            504, json={"success": False, "code": "UPSTREAM_TIMEOUT", "message": "The source took too long."}
        )
    )
    with pytest.raises(ScrapingRabbitError) as info:
        await ScrapingRabbitClient(api_key=KEY).acall("tiktok_transcript", {"url": "https://www.tiktok.com/@a/video/1"})
    assert info.value.status == 504
    assert info.value.code == "UPSTREAM_TIMEOUT"
    assert str(info.value).startswith("UPSTREAM_TIMEOUT: The source took too long. ")
    assert "retrying" in str(info.value)
