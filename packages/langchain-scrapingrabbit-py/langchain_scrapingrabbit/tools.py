"""ScrapingRabbit endpoints as LangChain tools."""

from __future__ import annotations

import json
from typing import Any, Optional

from langchain_core.tools import BaseTool
from langchain_core.utils import secret_from_env
from pydantic import BaseModel, ConfigDict, Field, SecretStr, create_model, model_validator

from langchain_scrapingrabbit._client import (
    DEFAULT_BASE_URL,
    ScrapingRabbitClient,
    ScrapingRabbitError,
    find_endpoint,
)
from langchain_scrapingrabbit._endpoints import ENDPOINTS

# Long answers (a full transcript) are cut here so one call cannot flood the model's context.
MAX_TOOL_OUTPUT_CHARS = 60_000


def _args_schema(endpoint: dict[str, Any]) -> type[BaseModel]:
    fields: dict[str, Any] = {}
    for param in endpoint["params"]:
        constraints = {"description": param["description"], "min_length": 1}
        if param.get("max_length"):
            constraints["max_length"] = param["max_length"]
        if param["required"]:
            fields[param["name"]] = (str, Field(..., **constraints))
        else:
            fields[param["name"]] = (Optional[str], Field(None, **constraints))
    model_name = "".join(part.title() for part in endpoint["name"].split("_")) + "Input"
    return create_model(model_name, **fields)


class ScrapingRabbitTool(BaseTool):
    """One ScrapingRabbit endpoint as a tool.

    Setup:
        ``pip install langchain-scrapingrabbit`` and set ``SCRAPINGRABBIT_API_KEY``
        (free key at https://scrapingrabbit.com/dashboard/keys).

    Instantiate:
        .. code-block:: python

            from langchain_scrapingrabbit import ScrapingRabbitTool

            tool = ScrapingRabbitTool(endpoint="youtube_transcript")

    Invoke:
        .. code-block:: python

            tool.invoke({"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"})

    API refusals (no credits, nothing found, rate limit) come back as ``Error: CODE: message`` text so an agent can
    react. Failed calls are not charged.
    """

    model_config = ConfigDict(arbitrary_types_allowed=True)

    endpoint: str
    """Endpoint name (``youtube_transcript``) or path (``/youtube/transcript``)."""
    api_key: SecretStr = Field(default_factory=secret_from_env("SCRAPINGRABBIT_API_KEY", default=""))
    base_url: str = DEFAULT_BASE_URL
    name: str = ""
    description: str = ""

    @model_validator(mode="before")
    @classmethod
    def _fill_from_endpoint(cls, values: Any) -> Any:
        if isinstance(values, dict) and values.get("endpoint"):
            endpoint = find_endpoint(values["endpoint"])
            values = {**values, "endpoint": endpoint["name"]}
            values.setdefault("name", f"scrapingrabbit_{endpoint['name']}")
            values.setdefault("description", f"{endpoint['title']}. {endpoint['description']}")
            values.setdefault("args_schema", _args_schema(endpoint))
        return values

    def _client(self) -> ScrapingRabbitClient:
        return ScrapingRabbitClient(api_key=self.api_key.get_secret_value() or None, base_url=self.base_url)

    @staticmethod
    def _format(data: Any) -> str:
        text = json.dumps(data, ensure_ascii=False)
        if len(text) > MAX_TOOL_OUTPUT_CHARS:
            return f"{text[:MAX_TOOL_OUTPUT_CHARS]}\n[cut at {MAX_TOOL_OUTPUT_CHARS} characters]"
        return text

    def _run(self, run_manager: Any = None, **kwargs: Any) -> str:
        try:
            return self._format(self._client().call(self.endpoint, kwargs))
        except ScrapingRabbitError as error:
            return f"Error: {error} (failed calls are not charged)"

    async def _arun(self, run_manager: Any = None, **kwargs: Any) -> str:
        try:
            return self._format(await self._client().acall(self.endpoint, kwargs))
        except ScrapingRabbitError as error:
            return f"Error: {error} (failed calls are not charged)"


def get_scrapingrabbit_tools(
    api_key: Optional[str] = None,
    include: Optional[list[str]] = None,
    groups: Optional[list[str]] = None,
) -> list[ScrapingRabbitTool]:
    """Every endpoint (or a filtered set) as tools. The account balance endpoint is left out."""
    wanted = {find_endpoint(name)["name"] for name in include} if include else None
    extra: dict[str, Any] = {"api_key": SecretStr(api_key)} if api_key else {}
    return [
        ScrapingRabbitTool(endpoint=e["name"], **extra)
        for e in ENDPOINTS
        if e["path"] != "/account/credits"
        and (wanted is None or e["name"] in wanted)
        and (groups is None or e["group"] in groups)
    ]
