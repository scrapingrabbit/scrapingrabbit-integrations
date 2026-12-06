"""LangChain's standard tool tests (langchain-tests)."""

from langchain_tests.unit_tests import ToolsUnitTests

from langchain_scrapingrabbit import ScrapingRabbitTool


class TestScrapingRabbitToolStandard(ToolsUnitTests):
    @property
    def tool_constructor(self) -> type[ScrapingRabbitTool]:
        return ScrapingRabbitTool

    @property
    def tool_constructor_params(self) -> dict:
        return {"endpoint": "youtube_transcript", "api_key": "sr_live_test_key"}

    @property
    def tool_invoke_params_example(self) -> dict:
        return {"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}

    @property
    def init_from_env_params(self) -> tuple[dict, dict, dict]:
        return ({"SCRAPINGRABBIT_API_KEY": "sr_live_env_key"}, {"endpoint": "youtube_transcript"}, {})
