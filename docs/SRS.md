# Autonomous AI Pipeline Optimizer (Calibrate)
## Software Requirements Specification & MVP Roadmap — IEEE 830

> Markdown transcription of `docs/SRS/Software Requirements Specification (SRS) - Autonomous AI Pipeline Optimizer.pdf`. The PDF/DOCX remain the original sources.

## 1. Introduction

### 1.1 Purpose
Calibrate is an autonomous optimization platform for modern AI codebases. It unifies a Web Dashboard, a granular GitHub App, and a Multi-Agent orchestration engine to audit repositories using LLMs, RAG, and agent frameworks. It executes user-approved code patches via automated GitHub Pull Requests, iterates on developer PR review feedback, and computes continuous Pre- vs. Post-Merge impact analytics.

### 1.2 Scope
- Authenticated repository onboarding and scope configuration via GitHub App installations.
- Dual-stage static AST parsing and semantic agentic inspection for LLM/RAG antipatterns.
- Centralized web-based triage permitting Accept, Reject, or Defer decisions with diff previews.
- Branch creation, linter validation, safety regression gating, and automated PR generation.
- Webhook-driven conversational iteration on code reviews within GitHub PR threads.
- Continuous baseline measurement comparing pre-merge audit states with post-merge runtime/static telemetry.

### 1.3 Target Users
- **AI Engineers & LLM Developers:** automated enforcement of prompting best practices, token context reduction, structured output adherence.
- **Forward Deployed Engineers:** rapid adaptation, reliability maintenance, model migration across client repos.
- **ML Platform Teams:** central governance, vulnerability mitigation, model parameter isolation, telemetry consistency.
- **Full-Stack Developers:** integrating AI (Vercel AI SDK, LangChain) who need guardrails against infinite loops, runaway inference cost, and context overflows.

## 2. System Architecture Overview

Four layers:

```
Presentation Layer (Next.js 14)
        | HTTPS / REST / SSE
Orchestration & Agent Layer (FastAPI + LangGraph)
  - Router & Dispatch Engine        - LLM Agent Pools (Discovery, Auditor, Patcher, Evaluator)
  - Task Queue (Redis + ARQ/Celery)
        |  IPC / Ephemeral Exec           |  Webhooks / Octokit API
Data & Sandbox Layer                 Integration Layer (GitHub App)
  - PostgreSQL (Metadata & Runs)       - App JWT & Installation Tokens
  - Redis (Ephemeral State Cache)      - Branch & PR Automation Engine
  - Isolated Docker Runners            - Webhook Ingestion Router
```

### 2.1 Presentation Layer
Next.js 14 (App Router), JavaScript (ES6+), Tailwind CSS. Human-in-the-Loop interface:
- Repository installation and branch selection.
- Real-time audit generation streaming via SSE.
- Side-by-side Monaco diff inspection with granular Accept, Reject, and Batch controls.
- PR telemetry tracking and Pre/Post impact delta visualizers (Recharts).

### 2.2 Integration Layer (GitHub App + Official GitHub MCP Server)
- Generates short-lived installation access tokens (1-hour TTL) per organization or user.
- Ingests webhook events: `installation`, `push`, `pull_request`, `pull_request_review`, `issue_comment`.
- Executes agent-driven GitHub read/write actions (create branches, push commits, open PRs, read/reply to PR comments, check Actions logs) via the official GitHub MCP Server (<https://github.com/github/github-mcp-server>) in Streamable HTTP mode, authenticated per request with the customer's GitHub App installation token.
- Restricts MCP interactions via an explicit tool allowlist, disabling `merge_pull_request` and direct commits to default/protected branches.
- Maintains ephemeral local git clones strictly for fast static analysis (ripgrep, tree-sitter) and linter execution.

### 2.3 Orchestration & Agent Layer
Python 3.12+, FastAPI, LangGraph, ARQ/Redis.
- **Deterministic Stage:** static linters, tree-sitter AST queries, secret scanners before agent invocation.
- **Agentic Graph:**
  - *Discovery Agent:* pipeline topologies, vector DB endpoints, prompt definitions.
  - *Auditor Agent:* context limits, injection risks, model version drift, token efficiency.
  - *Patcher Agent:* minimal, robust Unified Diffs fixing accepted items.
  - *Reviewer/Iterator Agent:* resolves review feedback from GitHub PR comments.
  - *Impact Evaluator Agent:* analyzes baseline metrics against post-merge state.

### 2.4 Data & Sandbox Layer
- **PostgreSQL:** users, repositories, audit runs, findings, metrics.
- **Ephemeral Sandboxes:** ephemeral Docker containers mounting clones in tmpfs; used strictly for tree-sitter queries, linters (ruff, eslint), and test harnesses without host leakage.

## 3. Functional Requirements

### FR-1: Repository Onboarding & Access Control
| ID | Description | Acceptance Criteria |
|---|---|---|
| FR-1.1 | GitHub OAuth and GitHub App installation | User authenticates via GitHub OAuth. System identifies installed instances of the Calibrate GitHub App. Minimal permissions only: Contents R/W, Pull Requests R/W, Issues R/W, Metadata Read-Only. |
| FR-1.2 | Scope selection & branch targeting | User selects target working branch (e.g. `main`, `develop`) and configures path-based include/exclude wildcards (e.g. ignore `tests/**`, focus on `src/ai/**`). |

### FR-2: AI Pipeline Discovery & Static Analysis
| ID | Description | Acceptance Criteria |
|---|---|---|
| FR-2.1 | Automatic AI framework and component discovery | Tree-sitter parsers detect imports/invocations of OpenAI, Anthropic, Google Gemini SDKs, LangChain, LangGraph, LlamaIndex, Vercel AI SDK, Pinecone, Qdrant, Chroma, Weaviate. Maps prompt templates, RAG pipelines, JSON tool schemas. |
| FR-2.2 | Deterministic pre-flight audit | Local regex and AST validation: blocks scanning on exposed API keys/secrets; estimates static prompt token bounds; flags calls missing explicit timeout, retry, or fallback parameters, without invoking LLMs. |

### FR-3: Semantic Audit & Report Generation
| ID | Description | Acceptance Criteria |
|---|---|---|
| FR-3.1 | Structured Audit Report taxonomy | Four severity levels (Critical, High, Medium, Low) across five domains: Prompt Engineering, Context/Token Optimization, RAG Retrieval Integrity, Agentic Routing/Tool Schemas, AI Security/Cost Governance. |
| FR-3.2 | Complete finding payload | File path, line range, semantic root cause, potential operational failure, Unified Diff proposal, predicted impact on quality, latency, and cost. |

### FR-4: Human-in-the-Loop Accept / Reject Workflow
| ID | Description | Acceptance Criteria |
|---|---|---|
| FR-4.1 | Granular decision controls | Mark each finding Accept, Reject (with optional free-form feedback), or Defer within the diff viewer. |
| FR-4.2 | Patch aggregation strategies | Batch all accepted items into a unified PR or generate discrete single-issue PRs. |
| FR-4.3 | Strict no-side-effect execution | System never creates branches, commits, or updates GitHub state until explicit user confirmation. |

### FR-5: Dependabot-Style GitHub Branch & PR Automation
| ID | Description | Acceptance Criteria |
|---|---|---|
| FR-5.1 | Feature branch generation | Isolated branch `calibrate/opt-<run-id>-<slug>` off the designated working branch commit SHA. |
| FR-5.2 | Patch application and linter guardrails | Patches apply via `git apply`. Runner executes language-specific linters (ruff, eslint). On syntax errors or AST structural loss (>20% code dropped), the job halts and alerts the user. |
| FR-5.3 | Automated PR publication | PR with template: Executive Summary, Antipattern Mitigated, Before/After Diff Explanation, Pre/Post Estimated Latency/Token Delta. |

### FR-6: Iterative PR Review Feedback Loop
| ID | Description | Acceptance Criteria |
|---|---|---|
| FR-6.1 | Webhook review ingestion | Subscribes to `pull_request_review` and `pull_request_review_comment` on Calibrate-managed branches. |
| FR-6.2 | Conversational patch re-generation | Patcher parses inline markdown comments, updates code in the ephemeral workspace, re-runs linters, pushes a commit, and posts a reply explaining the adjustment. |
| FR-6.3 | Convergence boundaries | Strict ceiling of 5 automated revision rounds per PR. Halts and flags for human intervention if convergence fails or diff oscillation is detected. |

### FR-7: Pre- and Post-Merge Impact Analysis Dashboard
| ID | Description | Acceptance Criteria |
|---|---|---|
| FR-7.1 | Baseline Pre-Merge snapshot | Store baseline during initial audit: Pipeline Health Score (0–100), antipattern count, estimated cost per 1k inferences, context-window packing efficiency. |
| FR-7.2 | Post-Merge re-scan triggers | Listen for `pull_request.closed` where `merged == true`. Re-run discovery and metric evaluation against target branch HEAD. |
| FR-7.3 | Impact comparison visualization | Side-by-side Pre vs. Post deltas; historical quality improvements and cumulative cost savings per repository. |

## 4. Non-Functional Requirements

### 4.1 Security & Privacy
- **Least Privilege:** strictly scoped GitHub App permissions. No direct pushes to protected branches; all updates via PRs.
- **Zero Persistence of Customer Code:** clones live only in ephemeral memory-backed volumes (tmpfs), destroyed on scan completion.
- **Credential Redaction:** mask `.env` patterns, known API key signatures, and connection URIs before sending AST segments to LLM providers.
- **Data Protection:** DB connections enforce TLS 1.3. GitHub App private keys and access tokens encrypted at rest with AES-256-GCM.
- **MCP Tool Allowlisting:** explicitly disable destructive/bypass tools (`merge_pull_request`, branch deletion) and enforce branch-prefix checks (`calibrate/opt-*`) so agents can never merge PRs or push to protected branches.

### 4.2 Reliability & Safety Guardrails
- **Deterministic Verification Engine:** no patch is pushed without passing syntax-tree validation and structural regression tests.
- **Element-Loss Circuit Breakers:** reject a patch that reduces total line count by >20% or drops top-level function/class definitions without explicit user instruction.
- **Idempotency:** webhook ingestion uses Redis keys on `X-GitHub-Delivery` UUIDs with a 24-hour TTL.

### 4.3 Performance & Cost Control
- **Tiered Inference:** fast, cheap models for indexing, triage, formatting; higher-parameter reasoning models reserved for complex patching.
- **Audit Duration Limits:** repos <500 files or <50,000 LOC complete static + semantic evaluation in <180 s.
- **Context Budget Envelopes:** strict token budgets per file at graph transitions.

### 4.4 Observability
Every graph execution, prompt payload, diff generation attempt, and webhook delivery gets a distributed trace ID, logged to a structured OpenTelemetry sink.

## 5. Core Data Model

Relationships: ConnectedRepo 1—* AuditRun; AuditRun 1—* Finding; PullRequest 1—* Finding (nullable `pr_id`).

| Entity | PK | Key Attributes | Relationships |
|---|---|---|---|
| Organizations | id (UUID) | github_org_id, name, billing_plan, created_at | Has many Users, ConnectedRepos |
| Users | id (UUID) | github_user_id, org_id, email, role, access_token | Belongs to Organizations |
| ConnectedRepos | id (UUID) | github_repo_id (BIGINT), installation_id, full_name, default_branch (VARCHAR 100), scan_paths (JSONB) | Belongs to Organizations; has many AuditRuns, PullRequests |
| AuditRuns | id (UUID) | repo_id, run_type (PRE_MERGE, POST_MERGE), commit_sha (VARCHAR 40), health_score (INT), metrics (JSONB), status | Belongs to ConnectedRepos; has many Findings |
| Findings | id (UUID) | audit_run_id, pr_id (nullable), category (VARCHAR 50), severity (VARCHAR 20), file_path, line_start, line_end, diff_patch (TEXT), user_decision (PENDING, ACCEPTED, REJECTED, DEFERRED) | Belongs to AuditRuns, optionally PullRequests |
| PullRequests | id (UUID) | repo_id, branch_name (VARCHAR 255), pr_number (INT), status (OPEN, MERGED, CLOSED), iteration_count, last_commit_sha | Belongs to ConnectedRepos |
| ImpactSnapshots | id (UUID) | repo_id, pre_run_id, post_run_id, delta_health_score, delta_cost_per_k, delta_latency_ms | References two AuditRuns |

## 6. Recommended Tech Stack
- **Presentation:** Next.js 14, React 18, JavaScript (ES6+), Tailwind CSS, `@monaco-editor/react`, Lucide Icons, Recharts.
- **Backend:** Python 3.12+, FastAPI, Uvicorn, Pydantic v2.
- **Orchestration & Agents:** LangGraph, LangChain Core, Tree-Sitter (Python, JavaScript, TypeScript bindings), Ripgrep.
- **GitHub Operations:** Official GitHub MCP Server (Streamable HTTP), MCP Python Client, GitHub App Webhooks, Cryptography (App JWT and webhook signature verification).
- **Data & Caching:** PostgreSQL 16, SQLAlchemy 2.0 (Async), Redis 7.
- **Task Queue:** ARQ or Celery with Redis backend.
- **Sandboxing:** Docker Engine API, isolated unprivileged containers, gVisor `runsc` (optional).

## 7. Phased MVP Roadmap (12 Weeks)

- **Phase 1 (Weeks 1–3): Foundation & Static/Semantic Auditor.** GitHub App manifest, webhook endpoint, auth flows; ephemeral cloning with tree-sitter scanning; deterministic scanners (API key exposure, missing retry params, context bounds); LangGraph Discovery and Auditor agents; Audit Report dashboard view.
- **Phase 2 (Weeks 4–6): Accept/Reject UX & Auto-PR Engine.** Monaco side-by-side diff with Accept/Reject/Defer; single or batched PR aggregation; sandbox patch runner (checkout, apply, ruff/eslint); >20% deletion circuit breaker; automated PR generator with impact summaries.
- **Phase 3 (Weeks 7–9): PR Feedback Loop & Pre/Post Dashboard.** Webhook handlers for `pull_request_review_comment` and `issue_comment`; Patcher conversational feedback graph; 5-turn cap and oscillation detection; merge webhooks trigger post-merge runs; Impact dashboard with health, cost, latency trends.
- **Phase 4 (Weeks 10–12): Synthetic Eval Harness & Hardening.** Optional synthetic eval runner; token metering, rate limiting, cost controls; security audits (container sandboxing, secret redaction, token management); 3–5 pilot repos.
