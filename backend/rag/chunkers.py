"""
Document chunking strategies for different document types.
"""


def chunk_protocol(text: str) -> list[dict]:
    sections = []
    current_section = ""
    current_title = "Introduction"

    for line in text.split("\n"):
        stripped = line.strip()
        if stripped and (stripped.isupper() or stripped.startswith("Section") or stripped.startswith("SECTION")):
            if current_section.strip():
                sections.append({"title": current_title, "text": current_section.strip()})
            current_title = stripped
            current_section = ""
        else:
            current_section += line + "\n"

    if current_section.strip():
        sections.append({"title": current_title, "text": current_section.strip()})

    return sections if sections else [{"title": "Full Document", "text": text}]


def chunk_by_sentences(text: str, max_sentences: int = 5) -> list[str]:
    import re
    sentences = re.split(r"(?<=[.!?])\s+", text)
    chunks = []
    for i in range(0, len(sentences), max_sentences):
        chunk = " ".join(sentences[i : i + max_sentences])
        if chunk.strip():
            chunks.append(chunk)
    return chunks
