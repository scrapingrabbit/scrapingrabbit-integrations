"""Load ScrapingRabbit results, transcripts above all, as LangChain Documents."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Iterator
from typing import Any, Optional

from langchain_core.document_loaders import BaseLoader
from langchain_core.documents import Document

from langchain_scrapingrabbit._client import DEFAULT_BASE_URL, ScrapingRabbitClient, find_endpoint


def _page_content(data: Any) -> str:
    """Plain text for transcript endpoints (the joined lines), JSON for everything else."""
    if isinstance(data, dict):
        if isinstance(data.get("text"), str) and data["text"]:
            return data["text"]
        if isinstance(data.get("transcript"), list):
            return " ".join(
                line["text"]
                for line in data["transcript"]
                if isinstance(line, dict) and isinstance(line.get("text"), str)
            )
    return data if isinstance(data, str) else json.dumps(data, ensure_ascii=False)


def _metadata(data: Any) -> dict[str, Any]:
    """Top-level scalar fields (videoId, language, author...) become metadata."""
    if not isinstance(data, dict):
        return {}
    return {k: v for k, v in data.items() if isinstance(v, (str, int, float, bool)) and v != ""}


class ScrapingRabbitLoader(BaseLoader):
    """Loads ScrapingRabbit results as Documents, one per params dict.

    Best with the transcript endpoints (``youtube_transcript``, ``tiktok_transcript``, ``x_video_transcript``),
    where the content is the spoken text. Any other endpoint gives its JSON.

    .. code-block:: python

        from langchain_scrapingrabbit import ScrapingRabbitLoader

        loader = ScrapingRabbitLoader(
            endpoint="youtube_transcript",
            params=[{"url": "https://youtu.be/dQw4w9WgXcQ"}],
        )
        docs = loader.load()
    """

    def __init__(
        self,
        endpoint: str,
        params: list[dict[str, str]] | dict[str, str],
        api_key: Optional[str] = None,
        base_url: str = DEFAULT_BASE_URL,
    ) -> None:
        self.endpoint = find_endpoint(endpoint)["name"]
        self.params = [params] if isinstance(params, dict) else list(params)
        self._client = ScrapingRabbitClient(api_key=api_key, base_url=base_url)

    def _document(self, params: dict[str, str], data: Any) -> Document:
        source = next(iter(params.values()), "")
        return Document(
            page_content=_page_content(data), metadata={**_metadata(data), "source": source, "endpoint": self.endpoint}
        )

    def lazy_load(self) -> Iterator[Document]:
        for params in self.params:
            yield self._document(params, self._client.call(self.endpoint, params))

    async def alazy_load(self) -> AsyncIterator[Document]:
        for params in self.params:
            yield self._document(params, await self._client.acall(self.endpoint, params))
