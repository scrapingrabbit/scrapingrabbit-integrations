"""LangChain integration for the ScrapingRabbit web data API."""

from importlib import metadata

from langchain_scrapingrabbit._client import ScrapingRabbitClient, ScrapingRabbitError
from langchain_scrapingrabbit._endpoints import ENDPOINTS
from langchain_scrapingrabbit.document_loaders import ScrapingRabbitLoader
from langchain_scrapingrabbit.tools import ScrapingRabbitTool, get_scrapingrabbit_tools

try:
    __version__ = metadata.version(__package__)
except metadata.PackageNotFoundError:
    __version__ = ""

__all__ = [
    "ENDPOINTS",
    "ScrapingRabbitClient",
    "ScrapingRabbitError",
    "ScrapingRabbitLoader",
    "ScrapingRabbitTool",
    "__version__",
    "get_scrapingrabbit_tools",
]
