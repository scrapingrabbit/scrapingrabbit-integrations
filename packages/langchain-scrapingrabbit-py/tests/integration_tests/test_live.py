"""Live checks against the real API. Need SCRAPINGRABBIT_API_KEY.

The balance check is free. LangChain's standard integration tests make one real (paid) call, so they only run when
SCRAPINGRABBIT_RUN_PAID_TESTS=1 is also set.
"""

import os

import pytest
from langchain_tests.integration_tests import ToolsIntegrationTests

from langchain_scrapingrabbit import ScrapingRabbitClient, ScrapingRabbitTool

needs_key = pytest.mark.skipif(not os.environ.get("SCRAPINGRABBIT_API_KEY"), reason="SCRAPINGRABBIT_API_KEY not set")


@needs_key
def test_account_credits_is_free_and_numeric() -> None:
    data = ScrapingRabbitClient().call("account_credits")
    assert isinstance(data["credits"], int)


@pytest.mark.skipif(
    os.environ.get("SCRAPINGRABBIT_RUN_PAID_TESTS") != "1", reason="paid call; set SCRAPINGRABBIT_RUN_PAID_TESTS=1"
)
class TestScrapingRabbitToolIntegration(ToolsIntegrationTests):
    @property
    def tool_constructor(self) -> type[ScrapingRabbitTool]:
        return ScrapingRabbitTool

    @property
    def tool_constructor_params(self) -> dict:
        return {"endpoint": "google_autocomplete"}

    @property
    def tool_invoke_params_example(self) -> dict:
        return {"query": "web scraping"}
