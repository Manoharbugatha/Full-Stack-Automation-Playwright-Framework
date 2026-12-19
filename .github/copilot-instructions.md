# Playwright MCP Auto-Test Generator Rules

Whenever the user asks to record, run, or discover a flow using Playwright MCP:
1. Execute the requested steps in the live browser using Playwright MCP tools.
2. Automatically save Web UI steps directly into test-cases/web/<flow-name>.txt using ONLY these exact framework keywords:
   - URL: <full_url>
   - Type "<value>" into <Field Name> field
   - Click "<Button/Link Name>" button
   - VERIFY: "<Expected Text>" is visible
   - Wait <seconds> seconds
3. Inspect browser_network_requests for backend API calls (GET, POST, PUT, DELETE) triggered during the flow, and automatically append them to test-cases/api/api-cases.txt separated by --- using ONLY this syntax:
   ---
   TEST: <Descriptive API Name>
   <METHOD> <endpoint_path>
   BODY: <json_payload_if_post_or_put>
   EXPECT STATUS: 200
   MAX TIME: 5000ms
   (If a login response returns a token like data.api_token, add SAVE TOKEN: data.api_token.)
4. Write directly to the .txt files on disk and confirm the saved file paths.
