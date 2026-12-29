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

The read tool returns at most three due entries from the active window and unarchived coach additions. New sessions can have no candidates. The save tool accepts a session ID and a summary with at most three assessed items and three new expressions. Identical retries reuse the original receipt. Avoid saving full conversations and private details. Entries appear in the inbox; assessments live in drillState under @sayright/coach/v1/ and feed later reviews. Existing web dialogue reports are separate.

Use a private test deployment with separate credentials for initial setup. Check /health and /.well-known/oauth-protected-resource/mcp. Requests to /mcp without credentials must return 401. First test sayright_review without writing. If the app is unavailable in voice, load the review and save the summary from text in the same chat.
