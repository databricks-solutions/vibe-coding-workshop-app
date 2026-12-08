# AGENTS.md

Guidance for coding agents working in this repository. Humans should start with [README.md](README.md).

## What this repo is

A Databricks App (React + FastAPI) that runs the Vibe Coding Workshop. App state lives in Lakebase (Postgres). The app also mounts an MCP server at `/mcp` (`MCP_MOUNT_ENABLED="true"`), which learners connect to from Genie Code. `./vibe2value` (`scripts/vibe2value.py`) installs and deploys it with a Declarative Automation Bundle and `scripts/deploy.sh`.

## Installing the app into a workspace

`./vibe2value install` is interactive (`input()` prompts). As an agent, write `user-config.yaml` yourself, render it, then run a full deploy. Stop and ask the human at each **ASK** below; don't guess.

### 1. Pick the workspace URL (the step most likely to go wrong)

- Use the workspace's **own** URL. On Azure that is `https://adb-<workspace-id>.<N>.azuredatabricks.net`. Never use a vanity alias such as `https://<company>.azuredatabricks.net`.
- **ASK** for the URL if you only have a vanity one. The human can copy it from the Azure portal: workspace resource → Overview → URL. Don't derive `<N>` from DNS: `adb-<id>.<N>.azuredatabricks.net` resolves for many values of `<N>`, so DNS can't tell you which one is right. Once you have a profile, `databricks apps list` shows app URLs like `…-<id>.<N>.azure.databricksapps.com`, which confirms `<N>`.
- Why: the installer copies `workspace.host` into `ALLOWED_ORIGINS` in `app.yaml` (`app.yaml.template`, `scripts/vibe2value.py` `get_placeholder_map`). `app.py` uses that list for CORS and for its cross-origin check. Genie Code calls `/mcp` from the browser's workspace origin, so a URL that isn't in the list makes "Add MCP server" fail. The Databricks Apps login also redirects to the real URL.

### 2. Make a CLI profile for that exact host

```bash
databricks auth login --host https://adb-<id>.<N>.azuredatabricks.net --profile <new-profile>
```

- Never auto-select an existing profile. A profile whose `host` is the vanity URL is not a match.
- After login, open `~/.databrickscfg` and check that the profile's `workspace_id` equals the `<id>` in the host. If `DATABRICKS_WORKSPACE_ID` is set in your shell (some agent harnesses set it), `auth login` can save the wrong value. Deploys then fail at `databricks bundle summary` with `workspace_id … does not match the connected workspace`, and `deploy.sh` exits without printing the error. Fix the line, and run all CLI and deploy commands with that variable unset (`env -u DATABRICKS_WORKSPACE_ID …`).
- Check: `databricks current-user me --profile <new-profile>`.

### 3. Pre-flight checks (read-only)

Run these with `--profile <new-profile>` and report the results before you create anything:

- `databricks apps list` and `databricks postgres list-projects`: make sure the app name (`mcp-…`) and Lakebase project name you plan to use are free.
- `databricks serving-endpoints list`: make sure the model in `app.serving_endpoint` is READY.
- `databricks catalogs list`: **ASK** which catalog to use. `deploy.sh` grants the app's service principal `ALL_PRIVILEGES` on `lakebase.catalog` and tags it. If the human lacks `MANAGE` there, that step only warns and the deploy continues. The app's own data lives in Lakebase, not in that catalog. Don't pick a catalog other teams share without asking.

### 4. Write and render the config

```bash
cp user-config.yaml user-config.yaml.backup.<label>-<yyyymmdd>   # if one exists
cp user-config.yaml.example user-config.yaml                     # if not
```

Set at least: `workspace.host` (the real URL), `workspace.profile`, `lakebase.instance_name`, `lakebase.catalog`, `app.name` (**must start with `mcp-`**: Genie Code's Custom MCP Server picker lists only apps named `mcp-*`, and apps can't be renamed, so don't reuse an older unprefixed name from a backup config), `app.serving_endpoint`, `user.email` (the human's identity **in that workspace**), and `branding.*` if wanted. Leave `_metadata.target: "user"`; it is the only target in `databricks.yml.template`.

```bash
./vibe2value configure     # renders app.yaml, databricks.yml, the seed SQL, public/brand-config.json
```

All of these files are gitignored. Never commit them.

### 5. Optional: also trust a vanity URL

If the human wants learners on the vanity URL to get past CORS too, edit the rendered `app.yaml` so the value lists both origins, comma-separated with schemes and no trailing slash:

```yaml
  - name: ALLOWED_ORIGINS
    value: "https://adb-<id>.<N>.azuredatabricks.net,https://<company>.azuredatabricks.net"
```

`deploy.sh` edits `app.yaml` in place (Lakebase host, schema, endpoint), so `deploy` and `deploy --full` keep this edit. `configure` and `install` re-render `app.yaml` and remove it, so re-apply it after either and say so in your report. Learners should still be told to use the real URL.

### 6. Deploy

```bash
env -u DATABRICKS_WORKSPACE_ID ./vibe2value deploy --full < /dev/null
```

It takes about 10–20 minutes, so run it in the background and capture the log. Expected warnings that don't block:

- `Could not verify catalog permissions … does not have MANAGE`: see step 3.
- `Role already exists`, and `Could not apply tag … (may not be UC-registered)`.

If it ends with `Cannot deploy app … pending deployment in progress`, the infrastructure is fine and the first app deployment is still building. Poll `databricks apps list-deployments <app-name>` until the newest one is `SUCCEEDED`. Don't start another deploy while one is `IN_PROGRESS`.

### 7. Verify, then report

- `databricks apps get <app-name>`: `app_status.state` is `RUNNING`.
- Export the deployed `app.yaml` from the bundle path (`/Workspace/Users/<email>/.bundle/<app-name>/user/files/app.yaml`). Check that `ALLOWED_ORIGINS`, `LAKEBASE_HOST` and `MCP_MOUNT_ENABLED` hold the values you expect.
- `databricks apps get-permissions <app-name>`: `users` has `CAN_USE`.
- You can't verify CORS with `curl`. The Apps login proxy answers unauthenticated requests, preflights included, with a 302. The human has to check it: open Genie Code from the real workspace URL, go to **Add MCP Servers → Custom MCP Server**, pick the `mcp-…` app, and confirm it saves and one workshop step runs.

Report the app URL, the resources created, every warning, and any manual edit that `configure` would undo.

## Working on the code

- Backend tests run offline, with SDK credentials removed so they can't reach a workspace:
  `env -u DATABRICKS_HOST -u DATABRICKS_TOKEN DATABRICKS_CONFIG_FILE=/dev/null .venv/bin/python -m pytest tests/workshop tests/api -c /dev/null --rootdir=. -p no:cacheprovider -q`
- Frontend: `npm run build` (type-check + build), `npm run lint`.
- Edit the `*.template` files, not the rendered `app.yaml` / `databricks.yml`, when a change should reach every install.
- Design notes for the MCP integration are in `docs/specs/mcp_design/`.
