"""tree-sitter AST discovery & deterministic static checks (FR-2.1, FR-2.2)."""

from __future__ import annotations

import re
from dataclasses import dataclass

import tree_sitter_javascript as tsjavascript
import tree_sitter_python as tspython
from tree_sitter import Language, Node, Parser

_PY_LANG = Language(tspython.language())
_JS_LANG = Language(tsjavascript.language())

# Packages/SDKs recognized during discovery (FR-2.1).
TARGET_SDKS: dict[str, str] = {
    "openai": "OpenAI",
    "@ai-sdk/openai": "OpenAI",
    "anthropic": "Anthropic",
    "@anthropic-ai/sdk": "Anthropic",
    "@ai-sdk/anthropic": "Anthropic",
    "google.generativeai": "Google Gemini",
    "google.genai": "Google Gemini",
    "@google/generative-ai": "Google Gemini",
    "@google/genai": "Google Gemini",
    "@ai-sdk/google": "Google Gemini",
    "langchain": "LangChain",
    "langchain_core": "LangChain",
    "langchain_openai": "LangChain",
    "langchain_anthropic": "LangChain",
    "langchain_google_genai": "LangChain",
    "@langchain": "LangChain",
    "langgraph": "LangGraph",
    "llama_index": "LlamaIndex",
    "llamaindex": "LlamaIndex",
    "ai": "Vercel AI SDK",
    "pinecone": "Pinecone",
    "@pinecone-database": "Pinecone",
    "qdrant_client": "Qdrant",
    "@qdrant": "Qdrant",
    "chromadb": "Chroma",
    "weaviate": "Weaviate",
    "litellm": "LiteLLM",
    "groq": "Groq",
    "cohere": "Cohere",
    "mistralai": "Mistral",
    "ollama": "Ollama",
}

_LLM_CALL_NAMES = (
    "completions.create",
    "responses.create",
    "messages.create",
    "generate_content",
    "generate_content_async",
    "generateContent",
    "generateContentStream",
    "generateText",
    "streamText",
    "generateObject",
    "streamObject",
    "ChatOpenAI",
    "ChatAnthropic",
    "ChatGoogleGenerativeAI",
    "GenerativeModel",
    "create_react_agent",
)

_RAG_NAMES = (
    "similarity_search",
    "as_retriever",
    "RecursiveCharacterTextSplitter",
    "CharacterTextSplitter",
    "embeddings.create",
    "embed_documents",
    "embed_query",
    "Pinecone",
    "QdrantClient",
    "Chroma",
    "WeaviateClient",
    "FAISS",
)

_TOOL_NAMES = (
    "StructuredTool",
    "FunctionDeclaration",
    "bind_tools",
    "Tool",
)

_PROMPT_VAR_RE = re.compile(r"(prompt|system_message|system_instruction|instruction)", re.IGNORECASE)


@dataclass(slots=True)
class AIImportHit:
    file_path: str
    line: int
    module: str
    framework: str


@dataclass(slots=True)
class ComponentHit:
    kind: str  # llm_call | prompt_template | rag_pipeline | tool_schema | vector_db
    framework: str
    file_path: str
    line_start: int
    line_end: int
    symbol: str = ""


@dataclass(slots=True)
class ResilienceHit:
    file_path: str
    line: int
    call: str
    missing: list[str]


def _parser_for(file_path: str) -> tuple[Parser, str] | None:
    lower = file_path.lower()
    if lower.endswith(".py"):
        return Parser(_PY_LANG), "python"
    if lower.endswith((".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx")):
        return Parser(_JS_LANG), "javascript"
    return None


def _match_sdk(module_name: str) -> str | None:
    clean = module_name.strip().strip("\"'")
    if clean in TARGET_SDKS:
        return TARGET_SDKS[clean]
    for prefix, label in TARGET_SDKS.items():
        if clean.startswith(prefix + ".") or clean.startswith(prefix + "/"):
            return label
    return None


def _walk(node: Node):
    yield node
    for child in node.children:
        yield from _walk(child)


def _node_text(node: Node, src_bytes: bytes) -> str:
    return src_bytes[node.start_byte : node.end_byte].decode("utf-8", errors="replace")


def detect_ai_imports(file_path: str, source: str) -> list[AIImportHit]:
    """Parse Python or JS/TS with tree-sitter and return recognized AI SDK imports."""
    parsed = _parser_for(file_path)
    if parsed is None:
        return []
    parser, lang = parsed
    src_bytes = source.encode("utf-8", errors="replace")
    tree = parser.parse(src_bytes)
    hits: list[AIImportHit] = []

    for node in _walk(tree.root_node):
        mod: str | None = None
        if lang == "python":
            if node.type == "import_statement":
                for child in node.children:
                    if child.type in ("dotted_name", "aliased_import"):
                        mod = _node_text(child, src_bytes).split()[0]
                        if fw := _match_sdk(mod):
                            hits.append(AIImportHit(file_path, node.start_point[0] + 1, mod, fw))
                continue
            if node.type == "import_from_statement":
                mod_node = node.child_by_field_name("module_name")
                if mod_node is not None:
                    mod = _node_text(mod_node, src_bytes)
        else:
            if node.type == "import_statement":
                src_node = node.child_by_field_name("source")
                if src_node is not None:
                    mod = _node_text(src_node, src_bytes)
            elif node.type == "call_expression":
                fn = node.child_by_field_name("function")
                args = node.child_by_field_name("arguments")
                if fn and _node_text(fn, src_bytes) == "require" and args and args.named_child_count >= 1:
                    mod = _node_text(args.named_children[0], src_bytes)

        if mod:
            if fw := _match_sdk(mod):
                hits.append(AIImportHit(file_path, node.start_point[0] + 1, mod.strip("\"'"), fw))

    return hits


def detect_ai_components(file_path: str, source: str, frameworks: list[str] | None = None) -> list[ComponentHit]:
    """Identify LLM calls, prompt templates, RAG pipelines, and tool schemas via AST."""
    parsed = _parser_for(file_path)
    if parsed is None:
        return []
    parser, lang = parsed
    src_bytes = source.encode("utf-8", errors="replace")
    tree = parser.parse(src_bytes)
    default_fw = frameworks[0] if frameworks else "AI/LLM"
    hits: list[ComponentHit] = []

    for node in _walk(tree.root_node):
        if lang == "python" and node.type == "call":
            fn_node = node.child_by_field_name("function")
            if fn_node is None:
                continue
            fn_text = _node_text(fn_node, src_bytes)
            line_s, line_e = node.start_point[0] + 1, node.end_point[0] + 1
            if any(fn_text.endswith(n) or fn_text == n for n in _LLM_CALL_NAMES):
                hits.append(ComponentHit("llm_call", default_fw, file_path, line_s, line_e, fn_text))
            elif any(n in fn_text for n in _RAG_NAMES):
                hits.append(ComponentHit("rag_pipeline", default_fw, file_path, line_s, line_e, fn_text))
            elif any(n in fn_text for n in _TOOL_NAMES):
                hits.append(ComponentHit("tool_schema", default_fw, file_path, line_s, line_e, fn_text))
            elif "PromptTemplate" in fn_text or "SystemMessage" in fn_text:
                hits.append(ComponentHit("prompt_template", default_fw, file_path, line_s, line_e, fn_text))

        elif lang == "javascript" and node.type == "call_expression":
            fn_node = node.child_by_field_name("function")
            if fn_node is None:
                continue
            fn_text = _node_text(fn_node, src_bytes)
            line_s, line_e = node.start_point[0] + 1, node.end_point[0] + 1
            if any(fn_text.endswith(n) or fn_text == n for n in _LLM_CALL_NAMES):
                hits.append(ComponentHit("llm_call", default_fw, file_path, line_s, line_e, fn_text))
            elif any(n in fn_text for n in _RAG_NAMES):
                hits.append(ComponentHit("rag_pipeline", default_fw, file_path, line_s, line_e, fn_text))

        # Prompt variable assignments with non-trivial string literals
        if node.type in ("assignment", "variable_declarator"):
            text = _node_text(node, src_bytes)
            if len(text) >= 120 and _PROMPT_VAR_RE.search(text.split("=", 1)[0]):
                hits.append(
                    ComponentHit(
                        "prompt_template",
                        default_fw,
                        file_path,
                        node.start_point[0] + 1,
                        node.end_point[0] + 1,
                        text.split("=", 1)[0].strip()[:60],
                    )
                )

    return hits


def detect_missing_resilience(file_path: str, source: str) -> list[ResilienceHit]:
    """Deterministic check (FR-2.2): flag LLM invocations missing explicit timeout/retry params."""
    parsed = _parser_for(file_path)
    if parsed is None:
        return []
    parser, lang = parsed
    src_bytes = source.encode("utf-8", errors="replace")
    tree = parser.parse(src_bytes)
    hits: list[ResilienceHit] = []

    call_type = "call" if lang == "python" else "call_expression"
    for node in _walk(tree.root_node):
        if node.type != call_type:
            continue
        fn_node = node.child_by_field_name("function")
        if fn_node is None:
            continue
        fn_text = _node_text(fn_node, src_bytes)
        if not any(fn_text.endswith(n) or fn_text == n for n in _LLM_CALL_NAMES):
            continue
        call_text = _node_text(node, src_bytes)
        missing: list[str] = []
        if not re.search(r"\b(timeout|request_timeout|abortSignal|signal)\b", call_text):
            missing.append("timeout")
        if not re.search(r"\b(max_retries|maxRetries|retries|retry)\b", call_text):
            missing.append("retry")
        if missing:
            hits.append(ResilienceHit(file_path, node.start_point[0] + 1, fn_text, missing))

    return hits
