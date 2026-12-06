# langchain-scrapingrabbit

LangChain tools and a document loader for the [ScrapingRabbit](https://scrapingrabbit.com) web data API: YouTube, TikTok and X transcripts, YouTube comments and channels, TikTok, Instagram and Snapchat profiles, Amazon and Walmart products, Google Trends, Maps and News, App Store data, and SEO metrics.

## Install

```bash
pip install -U langchain-scrapingrabbit
```

Get a free key (100 credits, no card) at https://scrapingrabbit.com/dashboard/keys and set it:

```bash
export SCRAPINGRABBIT_API_KEY="sr_live_..."
```

## Tools

```python
from langchain_scrapingrabbit import ScrapingRabbitTool, get_scrapingrabbit_tools

# One endpoint
tool = ScrapingRabbitTool(endpoint="youtube_transcript")
tool.invoke({"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"})

# Every endpoint (31 today), or filter by group or name
tools = get_scrapingrabbit_tools(groups=["YouTube", "SEO"])

# With an agent
from langchain.agents import create_agent

agent = create_agent("openai:gpt-4.1-mini", tools)
```

Tool names are `scrapingrabbit_<endpoint>`, for example `scrapingrabbit_tiktok_profile_viewer`. Each description includes the credit cost. When the API refuses a call (no credits, nothing found, rate limit), the tool returns `Error: CODE: message` as text so the agent can react; failed calls are not charged. Async (`ainvoke`) is supported.

## Document loader

```python
from langchain_scrapingrabbit import ScrapingRabbitLoader

loader = ScrapingRabbitLoader(
    endpoint="youtube_transcript",
    params=[{"url": "https://youtu.be/dQw4w9WgXcQ"}, {"url": "https://youtu.be/9bZkp7q19f0"}],
)
docs = loader.load()  # one Document per params dict; page_content is the spoken text
```

Transcript endpoints (`youtube_transcript`, `tiktok_transcript`, `x_video_transcript`) give plain text, with scalar fields such as `videoId` and `language` in metadata. Any other endpoint gives its JSON. The public API has no general "scrape any URL" endpoint yet.

## Development

The endpoint list (`langchain_scrapingrabbit/_endpoints.py`) is generated from the API's OpenAPI file:

```bash
make generate            # reads ../../spec/openapi.json, SCRAPINGRABBIT_SPEC=<path or URL>, or the live spec
make test                # mocked HTTP, sockets disabled, includes langchain-tests standard tool tests
make lint
SCRAPINGRABBIT_API_KEY=... make integration_tests   # free balance check; paid standard tests need SCRAPINGRABBIT_RUN_PAID_TESTS=1
```

## License

MIT
