FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
    gcc g++ curl build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./requirements.txt
RUN pip install --upgrade pip && pip install --no-cache-dir -r requirements.txt
RUN pip install https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.7.1/en_core_web_sm-3.7.1-py3-none-any.whl
RUN pip install https://s3-us-west-2.amazonaws.com/ai2-s2-scispacy/releases/v0.5.4/en_core_sci_lg-0.5.4.tar.gz || echo "SciSpaCy lg model skipped — will use en_core_web_sm"

# Pre-download UMLS linker KB (~2GB download, cached in image) to avoid first-request delay
RUN python -c "\
import spacy; \
from scispacy.linking import EntityLinker; \
nlp = spacy.load('en_core_sci_lg', disable=['parser','attribute_ruler','lemmatizer']); \
nlp.add_pipe('scispacy_linker', config={'linker_name':'umls'}); \
print('UMLS linker cached successfully')" || echo "UMLS linker pre-cache skipped"

COPY backend/ ./backend/
COPY data/ ./data/
COPY forms/ ./forms/

RUN chmod +x backend/start.sh

EXPOSE 8301

CMD ["bash", "./backend/start.sh"]
