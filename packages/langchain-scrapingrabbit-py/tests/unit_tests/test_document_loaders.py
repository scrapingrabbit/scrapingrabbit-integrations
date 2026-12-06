import json

import httpx
import respx

from langchain_scrapingrabbit import ScrapingRabbitLoader

BASE = "https://api.scrapingrabbit.com/v1"
KEY = "sr_live_test_key"


@respx.mock
def test_transcript_becomes_text_with_metadata() -> None:
    respx.get(f"{BASE}/youtube/transcript").mock(
        return_value=httpx.Response(
            200,
            json={
                "success": True,
                "data": {
                    "videoId": "dQw",
                    "language": "en",
                    "transcript": [{"text": "Never gonna"}, {"text": "give you up"}],
                },
            },
        )
    )
    docs = ScrapingRabbitLoader("youtube_transcript", {"url": "https://youtu.be/dQw"}, api_key=KEY).load()
    assert len(docs) == 1
    assert docs[0].page_content == "Never gonna give you up"
    assert docs[0].metadata == {
        "videoId": "dQw",
        "language": "en",
        "source": "https://youtu.be/dQw",
        "endpoint": "youtube_transcript",
    }


@respx.mock
def test_text_field_preferred_and_json_fallback_and_many_params() -> None:
    respx.get(f"{BASE}/tiktok/transcript").mock(
        return_value=httpx.Response(
            200, json={"success": True, "data": {"text": "Full text.", "transcript": [{"text": "x"}]}}
        )
    )
    respx.get(f"{BASE}/seo/domain-age").mock(
        return_value=httpx.Response(200, json={"success": True, "data": {"domain": "example.com", "ageYears": 30}})
    )
    (doc,) = ScrapingRabbitLoader("tiktok_transcript", {"url": "u"}, api_key=KEY).load()
    assert doc.page_content == "Full text."
    docs = ScrapingRabbitLoader(
        "/seo/domain-age", [{"domain": "example.com"}, {"domain": "example.com"}], api_key=KEY
    ).load()
    assert len(docs) == 2 and json.loads(docs[0].page_content) == {"domain": "example.com", "ageYears": 30}


@respx.mock
async def test_async_load() -> None:
    respx.get(f"{BASE}/twitter/transcript").mock(
        return_value=httpx.Response(200, json={"success": True, "data": {"text": "Hello."}})
    )
    docs = [d async for d in ScrapingRabbitLoader("x_video_transcript", {"url": "u"}, api_key=KEY).alazy_load()]
    assert docs[0].page_content == "Hello."
