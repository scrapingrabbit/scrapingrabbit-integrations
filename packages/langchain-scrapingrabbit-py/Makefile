.PHONY: test integration_tests lint generate

test:
	uv run --group test pytest --disable-socket --allow-unix-socket tests/unit_tests

integration_tests:
	uv run --group test pytest tests/integration_tests

lint:
	uv run --group lint ruff check . && uv run --group lint ruff format --check .

generate:
	python scripts/generate.py
