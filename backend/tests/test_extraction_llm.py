"""The OpenAI-compatible adapter, against a mock transport (no network)."""

import json

import httpx
import pytest

from app.config import LLMSettings
from app.extraction.catalog import fields_for
from app.extraction.llm import LLMError, OpenAICompatibleClient, availability, build_user_prompt

SPECS = fields_for("bill")
PAGES = ["Claim number: DEMO-0001", "Total billed: $145.00"]


def reply(content: str, status: int = 200) -> httpx.Response:
    return httpx.Response(status, json={"choices": [{"message": {"content": content}}]})


def client_with(*responses, seen=None, max_chars=60_000):
    queue = list(responses)

    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        item = queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    return OpenAICompatibleClient(
        "https://llm.example/v1/",
        "free-model",
        "key-123",
        max_input_chars=max_chars,
        transport=httpx.MockTransport(handler),
    )


GOOD = json.dumps(
    {
        "fields": [
            {
                "key": "claim_number",
                "value": "DEMO-0001",
                "page": 1,
                "quote": "Claim number: DEMO-0001",
            }
        ]
    }  # noqa: E501
)


def test_sends_a_json_mode_chat_request_and_parses_fields():
    seen: list[httpx.Request] = []
    client = client_with(reply(GOOD), seen=seen)

    [field] = client.extract("bill", PAGES, SPECS)

    assert field.key == "claim_number" and field.value == "DEMO-0001" and field.page == 1
    request = seen[0]
    assert str(request.url) == "https://llm.example/v1/chat/completions"
    assert request.headers["Authorization"] == "Bearer key-123"
    body = json.loads(request.content)
    assert body["model"] == "free-model"
    assert body["temperature"] == 0
    assert body["response_format"] == {"type": "json_object"}
    assert "untrusted data" in body["messages"][0]["content"]
    assert "--- page 2 ---" in body["messages"][1]["content"]


def test_accepts_a_fenced_reply():
    client = client_with(reply(f"Here you go:\n```json\n{GOOD}\n```"))

    assert client.extract("bill", PAGES, SPECS)[0].value == "DEMO-0001"


def test_retries_once_after_an_unreadable_reply():
    client = client_with(reply("not json"), reply(GOOD))

    assert len(client.extract("bill", PAGES, SPECS)) == 1


def test_retries_after_json_with_an_invalid_extraction_shape():
    client = client_with(reply('{"fields":"not a list"}'), reply(GOOD))

    assert client.extract("bill", PAGES, SPECS)[0].value == "DEMO-0001"


def test_gives_up_after_repeated_unreadable_replies():
    client = client_with(reply("nope"), reply("[1, 2]"), reply("still no"))

    with pytest.raises(LLMError, match="couldn't be read"):
        client.extract("bill", PAGES, SPECS)


def test_drops_json_mode_when_the_server_rejects_it():
    seen: list[httpx.Request] = []
    client = client_with(httpx.Response(400, json={"error": "bad"}), reply(GOOD), seen=seen)

    client.extract("bill", PAGES, SPECS)

    assert "response_format" not in json.loads(seen[1].content)


@pytest.mark.parametrize(
    ("response", "message"),
    [
        (httpx.Response(401), "API key"),
        (httpx.Response(404), "free-model"),
        (httpx.Response(429), "free-tier limit"),
        (httpx.Response(500), r"error \(500\)"),
        (httpx.ReadTimeout("slow"), "too long"),
        (httpx.ConnectError("down"), "Can't reach"),
    ],
)
def test_provider_failures_become_readable_messages(response, message):
    with pytest.raises(LLMError, match=message):
        client_with(response).extract("bill", PAGES, SPECS)


def test_long_documents_are_trimmed_and_reported():
    prompt, truncated = build_user_prompt("bill", ["a" * 3000, "b" * 3000], SPECS, 4000)

    assert truncated
    assert prompt.count("a") >= 3000 and "b" * 1001 not in prompt


@pytest.mark.parametrize(
    ("settings", "message"),
    [
        (LLMSettings(provider="none"), "isn't set up"),
        (LLMSettings(provider="anthropic", model="m"), "isn't supported yet"),
        (LLMSettings(provider="openai_compatible", model=None), "LLM_MODEL"),
        (LLMSettings(provider="openai_compatible", model="m", base_url=" "), "LLM_BASE_URL"),
    ],
)
def test_availability_explains_missing_setup(settings, message):
    result = availability(settings)

    assert result.client is None
    assert message in result.reason


def test_availability_builds_a_client_for_openai_and_compatible_providers():
    assert availability(LLMSettings(provider="openai", model="gpt-x")).client is not None
    compatible = availability(
        LLMSettings(
            provider="openai_compatible",
            model="llama-3.3-70b-versatile",
            base_url="https://api.groq.com/openai/v1",
            api_key="k",
        )
    )
    assert compatible.client is not None and compatible.client.model == "llama-3.3-70b-versatile"
