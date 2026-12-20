import json
import re
import time

import requests
from django.conf import settings

from .knowledge import fallback_answer, system_prompt


def ollama_status():
    try:
        r = requests.get(f"{settings.OLLAMA_URL}/api/tags", timeout=1.5)
        r.raise_for_status()
        models = [m.get("name", "") for m in r.json().get("models", [])]
        has_model = any(m == settings.OLLAMA_MODEL or m.split(":")[0] == settings.OLLAMA_MODEL for m in models)
        return {"online": True, "model": settings.OLLAMA_MODEL, "model_installed": has_model, "models": models}
    except Exception:
        return {"online": False, "model": settings.OLLAMA_MODEL, "model_installed": False, "models": []}


def stream_answer(history, question):
    """Yields ("token", text) tuples, then a final ("done", {"source": ..., "model": ...})."""
    messages = [{"role": "system", "content": system_prompt()}]
    messages += [{"role": m.role, "content": m.content} for m in history]
    messages.append({"role": "user", "content": question})

    produced = False
    try:
        with requests.post(
            f"{settings.OLLAMA_URL}/api/chat",
            json={
                "model": settings.OLLAMA_MODEL,
                "messages": messages,
                "stream": True,
                "options": {"temperature": 0.4, "num_ctx": 4096},
            },
            stream=True,
            timeout=(2, 120),
        ) as r:
            r.raise_for_status()
            for line in r.iter_lines():
                if not line:
                    continue
                chunk = json.loads(line)
                if chunk.get("error"):
                    raise RuntimeError(chunk["error"])
                token = chunk.get("message", {}).get("content", "")
                if token:
                    produced = True
                    yield "token", token
                if chunk.get("done"):
                    break
        if produced:
            yield "done", {"source": "ollama", "model": settings.OLLAMA_MODEL}
            return
    except Exception:
        if produced:  # partial answer already streamed: finish gracefully
            yield "done", {"source": "ollama", "model": settings.OLLAMA_MODEL}
            return

    # Fallback: stream the profile-based answer word-by-word for a consistent feel.
    for piece in re.findall(r"\S+\s*|\s+", fallback_answer(question)):
        yield "token", piece
        time.sleep(0.012)
    yield "done", {"source": "fallback", "model": ""}
