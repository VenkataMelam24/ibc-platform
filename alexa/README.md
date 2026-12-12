# IBC Kitchen: Alexa skill

**Alexa is the ears and mouth, Claude (Anthropic API) is the brain, and our app is the hands.**

```
Staff speak ─▶ Alexa ─▶ POST /alexa/skill ─▶ Claude + /alexa/mcp tools ─▶ answer ─▶ Alexa speaks
```

- **Skill package:** `skill-package/`. It has the manifest and the interaction model for en-IN, en-GB and en-US. One catch-all `TalkIntent` sends the whole sentence to our backend, and Claude works out what it means.
- **Backend:**
  - `backend/app/api/alexa.py`: the skill endpoint, plus the pairing endpoints the app uses.
  - `backend/app/services/alexa/`: `verify.py` checks the Amazon signature, `devices.py` handles pairing, and `brain.py` runs the Claude tool loop.
- **Tools (the hands):** the `ALEXA_TOOLS` in `backend/app/mcp_server.py`. They run the same permission checks and write the same audit log as the app, and there is no submit or pay tool.

## Set up (once)

1. **Create the skill.** In the Alexa developer console choose Create Skill, then Custom, then Provision your own. Name it "IBC Kitchen".
2. **Load the interaction model.** Paste `skill-package/interactionModels/custom/en-IN.json` into the JSON Editor and Build. Use en-GB or en-US to match the Echo's language.
3. **Point the skill at our backend.** Under Endpoint choose HTTPS, enter `https://<public-host>/alexa/skill`, and pick the certificate option "My development endpoint is a sub-domain of a domain that has a wildcard certificate".
4. **Add the settings to `backend/.env`** yourself; never put them in code or chat:
   ```
   ALEXA_SKILL_ID=amzn1.ask.skill....     # Skill ID from the console
   ANTHROPIC_API_KEY=...                   # Claude API key
   ```
   `ALEXA_VERIFY_SIGNATURE` stays `true`.
5. **Get a public HTTPS address.** Alexa cannot reach localhost. For testing use a tunnel, for example `cloudflared tunnel --url http://localhost:8000`. Then add that host to `MCP_ALLOWED_HOSTS` only if `/mcp` should be reachable through it as well.
6. **Pair the Echo.** Say "Alexa, open i. b. c. kitchen" and Alexa reads out a 6-digit code. In the IBC app go to Profile, then Connect Alexa, and enter the code. That Echo now acts as you; Disconnect stops it at once.

## Who can do what

- **Everyone:** stock, take stock out, waste, undo, recon counts, deliveries and roster.
- **Branch Managers only:** the branch order cart (add, change, remove). The service enforces this.
- **Nobody:** submit an order or pay by voice. That always happens in the app.

## QA

The QA server (`backend/scripts/run_qa_server.sh`) uses the skill id `amzn1.ask.skill.local-qa`, turns off signature checks (it listens on 127.0.0.1 only), and does not call Claude unless `QA_ALLOW_CLAUDE=1`.
