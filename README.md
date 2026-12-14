# Vibe to Value (V2V)

Build and deploy a working app, data pipeline or AI agent in the **Databricks Vibe Coding Workshop**.

[Watch the Build Studio walkthrough](https://www.youtube.com/watch?v=MUa5kbIV1Lc) · [Host a workshop](#host-a-workshop) · [What’s new](https://github.com/databricks-solutions/vibe-coding-workshop-app/releases/latest)

## Start in Build Studio

<img align="right" src="public/ideate/hero.webp" width="26%" alt="">

**Build Studio is V2V’s main workspace.** Follow guided steps with your AI coding assistant to build, test and deploy.

**Joining a workshop?** Open your host’s link. No installation needed.

**Trying it yourself?** [Install V2V](#host-a-workshop) on [Databricks Free Edition](https://www.databricks.com/learn/free-edition). No paid workspace required.

**First build:** Select **Choose from Library → Sample → Booking App**, then **Get Started**.

## Explore industry use cases

The **Certified** badge marks projects tested end to end. Try these in **Travel & Hospitality**:

- **Autonomous Disruption Response** — Help travelers rebook when severe weather threatens a flight.
- **Custom Loyalty-Based Offers** — Help guests redeem expiring points for unsold hotel rooms.

Hosts can also enable inventory planning for retailers and promotion analysis for consumer brands.

## Choose a guided accelerator

- **Genie Accelerator** — Build a Genie agent that answers questions about your data in plain language.
- **Data Engineering Accelerator** — Turn raw data into tables ready for analysis.
- **Agent Skills Accelerator** — Teach your coding assistant a repeatable task with a custom [agent skill](https://agentskills.io/home).

## Learn and build together

**[Hackathons](docs/hackathon_feature_rundown.md)** — Form a team, submit a demo and see scores alongside judges’ feedback. Organizers set deadlines, assign judges and reveal results.

**Learning Academy** — Explore short modules, guided tours and quizzes on Databricks Apps, Lakebase and AI agents.

## Optional beta features

- **[Idea Studio](https://www.youtube.com/watch?v=x9AqatyrCJw) (Beta)** — Draft a one-page brief and business case, then bring the approved brief into Build Studio.
- **Agents Accelerator (Beta)** — Build an agent that uses tools and evaluate it with MLflow.

## Host a workshop

Install V2V once and share the app link with participants. Certified partners are available to help teams run a workshop or hackathon.

<details>
<summary><strong>Install on macOS, Linux or Windows</strong></summary>

### Before you install

- Use a Databricks workspace with Databricks Apps, Unity Catalog, Lakebase and a model serving endpoint you can query. You can also [get started with Databricks Free Edition](https://docs.databricks.com/aws/en/getting-started/free-edition).
- Choose a dedicated workshop catalog with your administrator. The deployer requests `ALL_PRIVILEGES` on that catalog for the app's service principal. Workshop state is stored in Lakebase.
- Install Git, Python (3.12 recommended), Node.js with npm (20.19+ on the 20.x line, or 22.12+) and the [current Databricks CLI](https://docs.databricks.com/aws/en/dev-tools/cli/install). On Windows, the script below can install or update these tools.

### Install

Run the installer on a computer where you can sign in through a browser. Use the workspace’s own URL, not a vanity domain. On Azure, copy the **URL** from the workspace resource’s **Overview** page, for example `https://adb-1234567890123456.7.azuredatabricks.net`.

#### macOS or Linux

```bash
git clone https://github.com/databricks-solutions/vibe-coding-workshop-app.git
cd vibe-coding-workshop-app
./vibe2value install
```

#### Windows

Use PowerShell. Install Git for Windows first (`winget install Git.Git`) if needed, then reopen PowerShell. Git for Windows includes Git Bash, which the deployment scripts require.

```powershell
git clone https://github.com/databricks-solutions/vibe-coding-workshop-app.git
cd vibe-coding-workshop-app
```

If you need the other prerequisites, run this once as Administrator from the repository root, then reopen PowerShell in the same directory:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-prerequisites.ps1
```

Run the installer:

```powershell
.\vibe2value install
```

For the remaining commands on Windows, replace `./vibe2value` with `.\vibe2value`.

### Choose your settings

1. **Workspace:** Enter the workspace's own URL, sign in and confirm the account and CLI profile match that workspace.
2. **App name:** Keep `mcp-vibe-coding-workshop-app` or choose another unused name starting with `mcp-`. Genie Code only lists apps with that prefix under **Add MCP Servers → Custom MCP Server**. You cannot rename an app later.
3. **Lakebase:** Choose an unused project name. Autoscaling is the default and can scale to zero when idle. Provisioned mode is also available.
4. **Catalog and model:** Enter your workshop catalog and a ready model endpoint available in this workspace. Branding is optional.

Check each setting as you enter it. Deployment starts automatically after configuration. The installer builds the frontend, provisions resources and verifies the app.

### Verify and share

Open the app URL printed by the installer. In **Build Studio**, preview a sample and select **Get Started**. Confirm that a participant can open the app before sending invitations.

If using **Interactive MCP (Beta)**, open Genie Code from the same workspace URL. Select **Add MCP Servers → Custom MCP Server**, choose the `mcp-` app and verify that one workshop step runs. Follow the in-app instructions for setting approvals to **Ask first**. Copy and paste is the default alternative.

Share the **app URL** for the workshop and the **workspace URL** for Genie Code. For team events, see the [Hackathons guide](docs/hackathon_feature_rundown.md).

</details>

<details>
<summary><strong>Configure workspace URLs and troubleshoot setup</strong></summary>

### Workspace URLs

Use the workspace's own address, not a vanity domain. For example, on Azure use `https://adb-1234567890123456.7.azuredatabricks.net`, not `https://yourcompany.azuredatabricks.net`. Copy the **URL** from the workspace resource's **Overview** page in the Azure portal. Don't guess the number after the workspace ID.

Genie Code connects from the browser. The installer adds the supplied URL to the app's trusted origins, so using a different address can prevent the connection.

#### Optional: trust a second address

After the installer has written `app.yaml`, add the vanity URL to `ALLOWED_ORIGINS`, separated by a comma, then redeploy:

```yaml
  - name: ALLOWED_ORIGINS
    value: "https://adb-1234567890123456.7.azuredatabricks.net,https://yourcompany.azuredatabricks.net"
```

```bash
./vibe2value deploy
```

`./vibe2value deploy` keeps this edit. `./vibe2value configure` and `./vibe2value install` rebuild `app.yaml` from the template and remove it, so add it again after either one. Even with this edit, the real URL is the one to give learners: the app's login still happens on the real URL.

### Troubleshooting

Start with `./vibe2value doctor`. It checks prerequisites, configuration and authentication.

| Symptom | What to check |
| --- | --- |
| Authentication fails or multiple profiles match | Run `databricks auth login --host <workspace-url> --profile <profile>` and check `workspace.profile` in `user-config.yaml`. |
| `workspace_id` does not match | Check the profile in `~/.databrickscfg` and unset an incorrect `DATABRICKS_WORKSPACE_ID` before signing in again. |
| App missing from Genie Code | Check the `mcp-` prefix. If missing, choose a new `app.name` in `user-config.yaml`, run `./vibe2value configure`, then `./vibe2value deploy --full`. This changes the app URL. Keep the existing Lakebase configuration to retain data. |
| Add MCP server fails or shows a CORS error | Use the [real workspace URL](#workspace-urls) and check `ALLOWED_ORIGINS`. |
| Deployment already in progress | Wait for the newest deployment in `databricks apps list-deployments <app-name> --profile <profile>` to finish. If it succeeds, verify the app instead of deploying again. |
| App already exists | Check ownership and the configured names. For a separate install, choose unused names. Do not delete another workshop's resources. |
| App stays unavailable or the Lakebase endpoint is missing | Check deployment logs and wait for Lakebase to become ready. If no deployment is running, retry `./vibe2value deploy --full`. |
| Slow first request or Lakebase connection error | Allow about 30 seconds for autoscaling to wake up. If errors persist, check the endpoint and permissions. For missing tables, use `./vibe2value deploy --tables` after reviewing [seed behavior](#updating-lakebase). |
| Windows cannot find npm or Bash | Check that Node.js and Git for Windows are installed, reopen PowerShell and retry. Set `VIBE_BASH` to the full path of `bash.exe` if Git is installed in a nonstandard location. |

</details>

<details>
<summary><strong>Manage deployments, Lakebase and costs</strong></summary>

### Commands

Run these from the repository root after installation. Check the workspace and resource names in `user-config.yaml` before deploying.

| Command | Description |
|---------|-------------|
| `./vibe2value install` | First-time interactive setup and deploy |
| `./vibe2value deploy` | Push code changes (build + sync + deploy) |
| `./vibe2value deploy --full` | Full infrastructure redeploy |
| `./vibe2value deploy --tables` | Reseed database tables only |
| `./vibe2value deploy --watch` | Continuous file sync for development |
| `./vibe2value doctor` | Validate prerequisites, config, and auth |
| `./vibe2value configure` | Regenerate config files from templates |
| `./vibe2value uninstall` | Tear down all provisioned resources |

> On Windows, replace `./vibe2value` with `.\vibe2value` (the repo ships both a bash launcher and a `.cmd` wrapper).

Preview removal with `./vibe2value uninstall --dry-run` before uninstalling.

### How deployment works

The [installer](scripts/vibe2value.py) saves your workspace settings in `user-config.yaml`. See the [example configuration](user-config.yaml.example) for the available settings. After changing them, run `./vibe2value configure` to regenerate:

- `databricks.yml` from [the bundle template](databricks.yml.template)
- `app.yaml` from [the app template](app.yaml.template)
- `db/lakebase/dml_seed/03_seed_workshop_parameters.sql` from [the seed template](db/lakebase/dml_seed/03_seed_workshop_parameters.sql.template)
- `public/brand-config.json` from the branding settings

Keep the local settings and generated files out of Git. Change the templates for updates that should reach all installs. Reapply any [additional trusted workspace URL](#workspace-urls) after `configure` or `install`.

A full deployment runs [deploy.sh](scripts/deploy.sh) to provision the Databricks App and Lakebase resources, sync the code, discover the database endpoint, configure permissions and seed the tables. It then restarts the app and verifies that it is running.

### Updating Lakebase

Full deployment and `./vibe2value deploy --tables` create missing tables and insert seed rows with `ON CONFLICT DO NOTHING`. Existing rows and admin edits are preserved.

The [seed loader](scripts/seed_new_rows.py) bulk-loads use cases and prompts only into empty tables. For populated tables, it adds rows introduced after the [baseline](scripts/seed_baseline.json). It records them in `seed_rows_applied` so deleted rows stay deleted. It skips conflicting IDs with a warning. Edits to existing seed rows apply only to fresh installs.

**Destructive reseeding** drops and recreates tables. It requires both `--tables-recreate` on `scripts/deploy.sh` and `VIBE_CONFIRM_DESTRUCTIVE_RESEED=<target schema>`.

### Cost to run

On paid workspaces, budget for app compute while the app is running, Lakebase compute and storage, and model calls for features such as prompts and idea generation. The installer defaults to 0.5–2 compute units for autoscaling Lakebase. Actual charges vary by usage, cloud and contract. See [Databricks pricing](https://www.databricks.com/product/pricing).

Between workshops, stop the app in the workspace or use `databricks apps stop <app-name> --profile <profile>`. This does not delete your database.

</details>

<details>
<summary><strong>Develop locally and publish a release</strong></summary>

### Project layout

| Area | Where to start |
| --- | --- |
| Frontend | [React entry point](src/App.tsx), [components](src/components), [API client](src/api/client.ts), [workflow definitions](src/constants) |
| Backend | [FastAPI entry point](app.py), [routes](src/backend/api/routes.py), [Lakebase service](src/backend/services/lakebase.py) |
| Data | [Lakebase schema and seed data](db/lakebase/README.md), [contributed use cases](contrib/README.md) |
| Deployment | [macOS/Linux launcher](vibe2value), [Windows launcher](vibe2value.cmd), [Lakebase setup](scripts/setup-lakebase.sh) |

### Local development

Run the backend and frontend in separate terminals from the project root. Use an activated Python virtual environment and a development workspace for features that use Databricks Model Serving or Lakebase.

**Backend** (port 8000):

```sh
python -m pip install -r requirements.txt
python app.py
```

**Frontend** (open the URL printed by Vite):

```sh
npm ci
npm run dev
```

Vite proxies `/api` and `/health` to the backend. Run `npm run lint` and `npm run build` before publishing frontend changes. For backend tests, follow the [offline test instructions](AGENTS.md#working-on-the-code).

### Cutting a Release

Release notes are shown in the app at `/release-notes` and live in [`src/constants/releaseNotes.ts`](src/constants/releaseNotes.ts) (newest first).

1. List what changed since the last tag: `git log $(git describe --tags --abbrev=0)..HEAD --no-merges`
2. Group related changes into one release and bump the version (minor for new features, patch for fixes only).
3. Add a new entry at the top of `RELEASES`. Write each item for the reader (what changed and why it matters), tag it `new` / `improved` / `fix`, mark the audience (`attendee` or `installer`), and skip internal-only changes.
4. Set the same version in `VERSION` and `package.json` (`npm version X.Y.Z --no-git-tag-version`).
5. Run `python3 -m unittest tests.test_release_notes_version` to confirm the versions match.
6. After merging, tag the release: `git tag -a vX.Y.Z -m "vX.Y.Z: <title>" && git push origin vX.Y.Z`

</details>

---

[Contribute a use case](contrib/README.md) · [Support](NOTICE.md)

© 2026 Databricks, Inc. All rights reserved. The source is subject to the [Databricks License](LICENSE.md).

<details>
<summary><strong>Third-party licenses</strong></summary>

| Package | Version | License | Project URL |
|---------|---------|---------|-------------|
| [fastapi](https://github.com/fastapi/fastapi) | ≥0.109.0 | MIT | https://github.com/fastapi/fastapi |
| [uvicorn](https://github.com/encode/uvicorn) | ≥0.27.0 | BSD-3-Clause | https://github.com/encode/uvicorn |
| [pydantic](https://github.com/pydantic/pydantic) | ≥2.5.0 | MIT | https://github.com/pydantic/pydantic |
| [httpx](https://github.com/encode/httpx) | ≥0.26.0 | BSD-3-Clause | https://github.com/encode/httpx |
| [requests](https://github.com/psf/requests) | ≥2.31.0 | Apache-2.0 | https://github.com/psf/requests |
| [pyyaml](https://github.com/yaml/pyyaml) | ≥6.0.0 | MIT | https://github.com/yaml/pyyaml |
| [databricks-sdk](https://github.com/databricks/databricks-sdk-py) | ≥0.81.0 | Apache-2.0 | https://github.com/databricks/databricks-sdk-py |
| [psycopg](https://github.com/psycopg/psycopg) | ≥3.1.0 | LGPL-3.0 | https://github.com/psycopg/psycopg |
| [psycopg2-binary](https://github.com/psycopg/psycopg2) | ≥2.9.0 | LGPL-3.0 | https://github.com/psycopg/psycopg2 |
| [PyMuPDF](https://github.com/pymupdf/PyMuPDF) | ≥1.25.0 | AGPL-3.0 | https://github.com/pymupdf/PyMuPDF |
| [react](https://github.com/facebook/react) | ≥19.2.0 | MIT | https://github.com/facebook/react |
| [react-dom](https://github.com/facebook/react) | ≥19.2.0 | MIT | https://github.com/facebook/react |
| [react-markdown](https://github.com/remarkjs/react-markdown) | ≥10.1.0 | MIT | https://github.com/remarkjs/react-markdown |
| [react-router-dom](https://github.com/remix-run/react-router) | ≥7.13.0 | MIT | https://github.com/remix-run/react-router |
| [tailwindcss](https://github.com/tailwindlabs/tailwindcss) | ≥4.1.18 | MIT | https://github.com/tailwindlabs/tailwindcss |
| [typescript](https://github.com/microsoft/TypeScript) | ~5.9.3 | Apache-2.0 | https://github.com/microsoft/TypeScript |
| [vite](https://github.com/vitejs/vite) | ≥7.2.4 | MIT | https://github.com/vitejs/vite |

</details>
