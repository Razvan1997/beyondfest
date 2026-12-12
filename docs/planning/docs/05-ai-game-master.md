# 05 — AI Game Master concept

## Product role

AI is part of the organizer workflow, not merely a chatbot or a tool used to write code. It turns organizer goals and festival context into playable, structured quests. Optional second feature: generate trivia and NPC dialogue. The product should demonstrate at least one actual AI call creating an approved quest usable by the mobile player.

## Inputs (conceptual)

- Organizer intent: e.g. encourage discovery of emerging artists or explore quieter authorized zones.
- Festival identifier, timezone, operating window, stages and approved zones with stable IDs.
- Fictional/authorized performance lineup with times and IDs.
- Available NPCs, item definitions, reward budget and supported quest types.
- Constraints: no unsafe zones, no overlapping impossible timing, no personal data, no copyrighted persona imitation, no excessive crowd concentration, no unsupported quest objective.

## Output semantics (not an implementation schema)

Each generated draft includes title, description, NPC dialogue, supported objective type, reference to existing NPC/stage/performance/item as appropriate, start/end time, required duration/count, approved reward reference/quantity, and short rationale tied to organizer goal. For trivia: question, four distinct options, one answer, category, difficulty; mark unreviewed. Use structured output or equivalent typed validation after stack chosen. AI does not invent resource IDs or arbitrary coordinates; the backend resolves references.

Example concept: “Discover Nova Echo” — The DJ asks players to spend at least 60 seconds in the fictional Main Stage demo zone during the fictional performance window; reward one diamond. Example collection quest: The Explorer asks for two designated collectibles after acceptance; reward a crown or XP according to allowed budget. These are illustrative scenarios, not pre-generated production content.

## Approval and execution

AI returns draft → backend verifies schema, references, timing, objective rules and reward limits → admin reviews/edits → explicit publish → NPC offers quest → deterministic server logic verifies progress → backend grants reward. Never let the model execute database writes, award items, alter scores, run arbitrary tools or decide whether a player actually attended. Treat lineup text and prompt as untrusted data; do not expose secrets or allow instructions embedded in input to override safety constraints. Require admin authorization.

## Provider options

OpenAI API with structured outputs was previously proposed. Claude Code is the development assistant, not necessarily the runtime AI provider. Claude should compare available team subscriptions/API keys, model latency, cost and typed-output support; use one provider behind a small boundary. Keep API key in server environment or secret store, never in React/Unity/repository. Do not assume a Claude Code subscription supplies a runtime API key.

## Reliability and evaluation

Timeout and bounded retry for generation; manual authoring or labeled example draft if unavailable. No provider calls per location sample or trivia answer. Validate rejected drafts visibly. Test unknown IDs, outside-window performance, negative/oversized reward, unsupported objective, ambiguous trivia. Human review factual accuracy; AI-generated material clearly identified as appropriate. Record AI assistance and runtime provider for submission. Do not claim a cached/manual draft is live-generated.
