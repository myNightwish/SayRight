# SayRight personal coach

Run `npm ci` from the repository root with Node 22 or 24. The coach is an npm workspace in the existing service. Run `npm test` and `npm run test:coach`. Start with `node tutor-server.mjs`. The optional coach endpoints do not invoke a model.

## Deployment

Configure the server's Redis REST URL and token through its secret manager. On Render both and an existing access key are required. This integration maps a single authorized OAuth client to the existing owner bucket. Preserve the original owner key to keep the association. Never publish this personal connection or distribute it to other users.

- Set SAYRIGHT_COACH=1 and COACH_ORIGIN to the public HTTPS origin with no path.
- Set COACH_CLIENT_SECRET and COACH_APPROVAL_SECRET to two distinct random secrets, each 32 bytes encoded in lowercase hex. Never put these in source or prompts. The client secret belongs in ChatGPT's OAuth settings. The approval secret belongs only on the trusted service's authorization page.
- COACH_OWNER_KEY is optional if TUTOR_ACCESS_KEY identifies the owner. For multiple keys, select the appropriate existing access key from the server configuration.
- Leave SAYRIGHT_DATA_ONLY unset for compatibility. Enabling it with 1 blocks all legacy model POST routes on this service, keeping /sync and coach tools available.
- Disable the coach by setting SAYRIGHT_COACH=0 and redeploying. Changing either coach secret invalidates prior authorizations. Disconnect the plugin in ChatGPT when retiring the service.

## Installation

In ChatGPT Plugins add a personal custom MCP server at the public origin plus /mcp. Choose OAuth with the pre-registered client ID sayright-chatgpt and its client secret. Use client_secret_post, scope practice, PKCE S256 and the stable ChatGPT callback. Visit the service's approval page only during an OAuth flow you initiated.

The default review returns at most three due entries from the active window and unarchived coach additions. New sessions can have no candidates. The save tool accepts a session ID and a summary with at most three assessed items and three new expressions. Identical retries reuse the original receipt. Avoid saving full conversations and private details. Entries appear in the inbox; assessments live in drillState under @sayright/coach/v1/ and feed later reviews. Existing web dialogue reports are separate.

Use a private test deployment with separate credentials for initial setup. Check /health and /.well-known/oauth-protected-resource/mcp. Requests to /mcp without credentials must return 401. First test sayright_review without writing. If the app is unavailable in voice, load the review and save the summary from text in the same chat.

## Collection access

Use the existing authenticated connection for a single owner. All reads use one GET of the owner bucket. They do not call a model, write a cursor, or modify study state. Browser-only edits must sync before they appear.

- sayright_summary returns counts. Total is library entries plus scene cards. The pinned window is a subset of active entries. Feedback sessions and scripts are not cards. Distinct counts compare trimmed, whitespace-collapsed, lowercased NFKC text without removing punctuation. No items are auto-deleted.
- sayright_search searches English, intent and scene, with a group filter. An empty search lists every card. Use context=true for study metadata. Pass next_offset as offset and the revision from page one until next_offset is null. Restart from the beginning if restart=true. Page size defaults to 25 and is capped at 50.
- sayright_history reads paged coach assessments, linked dialogue evidence outcomes, matching sentence attempts and retained self-ratings by current ID. It does not expose transcripts, private notes, or deleted versions. A missing observation is not a failure.
- sayright_review accepts mode summary, list, search or history on the same connection. Default mode review keeps the existing schedule. Mode practice can use a topic or 1–3 explicit IDs from search, including scene cards. Archived material requires explicit selection by ID. Review, practice, target_review, talk modes and capture issue session IDs. Saving a summary does not promote an item to the practice window.

## Pattern and Chunk practice

Open `/patterns.html` or use the extension's selection toolbar. The original collection remains available. Select targets explicitly. The server and extension use the same source revision ID and store versioned cards and distinct events inside the authenticated sync bucket. An edited source cannot inherit another revision’s practice history.

Use `sayright_review` with `mode=target_summary` for totals or `mode=targets` for a paged list. Filters include intent, topic, number, source_id, id, status and query. Use `mode=target_review` for up to three selected targets, default one due item. Archived sources and unconfirmed candidates are excluded. Use `target_history` with the target id. For a target session call `sayright_save` only with permission, an unchanged session_id, target IDs and the observed listening, speaking, transfer, intentRecognition, meaning and use. The same request is idempotent. A different request with the same ID fails. Older clients can encode the three additional dimensions as a leading [meaning/use/intentRecognition] in scene.

The optional private SAYRIGHT_PATTERN_SEED environment variable is a gzip-compressed base64 JSON object containing entries of [number, sourceIds, topic, [[pattern, intent, purpose, selected, optionalPractice]]]. The owner-scoped import matches existing source revisions, skips edited cards and uses compare-and-set with an import marker. Remove the value after verifying the import. Never commit the seed or distribute it in the extension.


## Personal talk modes and chat capture

Use the existing OAuth connection. No extra model credentials or database migration are needed. The client creates the conversation. Each `sayright_review` request is read-only. The client keeps its session ID until the learner asks to save.

| Mode | Behavior |
| --- | --- |
| `scene_talk` | Pass the destination in `scene` and optional suitable `intents`. An original topic match helps ranking. A different topic is allowed. Role-play with one to three selected targets. |
| `free_talk` | Follow what the learner says. Use at most one compatible, selected target only if a natural opportunity arises. |
| `recall_talk` | Prioritize due targets with weak previous attempts, then practice in a fresh setting. Use `focus`, `practice_scene`, `avoid_scenes` and `recent` to avoid repeating a prompt. |
| `capture` | Preview the exact `expression` and optional grounded `pattern`. Return existing source ID, candidate structures and a separate session ID for the capture. |

Talk modes default to one due target. Request a specific target by id or number or explicitly use include_later for early practice. An empty response distinguishes not_due from no_matching_target. Do not invent observations when no item was returned. Scene names should be short and consistent across attempts. Save an observed item with the talk mode, target ID and evidence. An older client can send `[clear/full/independent/scene_talk] 场景` in scene. A second same-day attempt or repeating the last practice setting does not count as delayed independent transfer.

For approved chat captures use `sayright_save` with the capture session ID, `items=[]` and up to three additions. Supply expression, intent, purpose, topic and an optional source_id. Use action=select with the exact user-confirmed pattern or chunk, suggest for unconfirmed structures, source to keep the original only. A template containing an ellipsis may itself be the selected pattern. Keep the fixed words grounded in the original sentence. An ordinary sentence without a proposed target can match structures in the user's existing library. The coach supplies other candidate structures. The server makes no generative requests.

Older clients can encode `flag|intent|purpose|topic|pattern|source_id` in the addition's intent field, omitting unused trailing fields. Use + to select, ? to suggest and ~ for source only. A capture reuses matching source revisions, preserves existing target IDs, and never silently reactivates archived or deleted records. Conflicting source revisions fail without a partial write. Confirmed targets become immediately eligible, with up to ten pinned. Inspect captures and selected/queued flags as well as the count of new source records. A mid-conversation capture never consumes the ongoing talk session ID.
