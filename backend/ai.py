import base64
import os
import uuid

from emergentintegrations.llm.chat import ImageContent, LlmChat, UserMessage

NOTES_SYSTEM = (
    "You are an expert study-notes writer. You receive snapshots of a lecture's board/screen pages, "
    "in chronological order with timestamps. Read everything written (text, equations, diagrams, code) "
    "and produce clean, well-structured Markdown study notes covering the whole lecture: headings per topic, "
    "concise bullet points, all formulas in LaTeX using $...$ for inline and $$...$$ for display math, worked "
    "examples step by step, and a short 'Key takeaways' section at the end. Do not invent content that is not on the board."
)

CLEAN_PROMPT = (
    "This is a frame from a lecture video showing a board/screen with written content and possibly a teacher "
    "standing in front of it. Remove the person/teacher completely and reconstruct the board behind them so the "
    "written content is clean and readable. Keep all existing writing exactly as it is; do not add new text. "
    "Keep the same framing, colors and aspect ratio."
)


def _fmt(t: float) -> str:
    t = int(t or 0)
    return f"{t // 3600:d}:{t % 3600 // 60:02d}:{t % 60:02d}" if t >= 3600 else f"{t // 60:d}:{t % 60:02d}"


async def generate_notes(title: str, pages: list[tuple[float, bytes]]) -> str:
    key = os.environ["EMERGENT_LLM_KEY"]
    parts = []
    batch = 10
    for i in range(0, len(pages), batch):
        chunk = pages[i:i + batch]
        chat = LlmChat(api_key=key, session_id=str(uuid.uuid4()), system_message=NOTES_SYSTEM).with_model(
            "gemini", "gemini-3-flash-preview")
        stamps = ", ".join(f"page {i + j + 1} at {_fmt(t)}" for j, (t, _) in enumerate(chunk))
        text = (f"Lecture: {title}\nThese are pages {i + 1}-{i + len(chunk)} of {len(pages)} ({stamps}). "
                + ("Continue the notes from previous pages; do not repeat a title. " if i else "")
                + "Write the Markdown notes now.")
        msg = UserMessage(text=text, file_contents=[ImageContent(base64.b64encode(b).decode()) for _, b in chunk])
        parts.append(await chat.send_message(msg))
    return "\n\n".join(p.strip() for p in parts)


async def remove_teacher(image: bytes) -> bytes:
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=str(uuid.uuid4()),
                   system_message="You are an expert image editor.")
    chat.with_model("gemini", "gemini-3.1-flash-image-preview").with_params(modalities=["image", "text"])
    _, images = await chat.send_message_multimodal_response(
        UserMessage(text=CLEAN_PROMPT, file_contents=[ImageContent(base64.b64encode(image).decode())]))
    if not images:
        raise RuntimeError("AI returned no image")
    return base64.b64decode(images[0]["data"])
