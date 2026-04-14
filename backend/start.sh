#!/bin/bash
cd /app

OLLAMA_URL="${OLLAMA_URL:-http://localhost:11434}"
LLM_MODEL="${OLLAMA_MODEL:-qwen2.5:14b}"
EMBED_MODEL="${OLLAMA_EMBED_MODEL:-nomic-embed-text}"

echo "[startup] Unloading unused Ollama models..."
for m in $(curl -sf "$OLLAMA_URL/api/ps" 2>/dev/null | python3 -c "
import sys,json
try:
    d=json.load(sys.stdin)
    for m in d.get('models',[]):
        print(m['name'])
except: pass
" 2>/dev/null); do
    # Strip tag suffix for comparison (e.g. llama3.1:latest -> llama3.1)
    base="${m%%:*}"
    llm_base="${LLM_MODEL%%:*}"
    embed_base="${EMBED_MODEL%%:*}"
    if [ "$base" = "$llm_base" ] || [ "$base" = "$embed_base" ] || [ "$m" = "$LLM_MODEL" ] || [ "$m" = "$EMBED_MODEL" ]; then
        echo "[startup] Keeping $m"
    else
        echo "[startup] Unloading $m..."
        curl -sf "$OLLAMA_URL/api/generate" -d "{\"model\":\"$m\",\"keep_alive\":0}" > /dev/null 2>&1
    fi
done

echo "[startup] Pre-warming $EMBED_MODEL..."
curl -sf "$OLLAMA_URL/api/embeddings" -d '{"model":"'"$EMBED_MODEL"'","prompt":"warmup","keep_alive":"24h"}' > /dev/null 2>&1
echo "[startup] Pre-warming $LLM_MODEL..."
curl -sf "$OLLAMA_URL/api/generate" -d '{"model":"'"$LLM_MODEL"'","prompt":"warmup","stream":false,"keep_alive":"24h"}' > /dev/null 2>&1
echo "[startup] Models pre-warmed"

exec uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8301} --workers 1 --timeout-keep-alive 120
