> [!TIP]
> **This app deploys on [Databricks Free Edition](https://www.databricks.com/learn/free-edition)** — no paid workspace required.
>
> [How do you get started with Databricks Free Edition?](https://docs.databricks.com/aws/en/getting-started/free-edition)

<div align="center">
  <h1>Vibe to Value</h1>
  <h3>Vibe Coding Workshop</h3>
  <p>An interactive workshop where participants can define their intent and build production-ready data applications grounded by <a href="https://agentskills.io/home">agent skills</a>, deployed using Vibe coding best practices.</p>
</div>

### 3 Key Learnings

1. **How to vibe code with intent** — fast, structured, and repeatable
2. **Take an idea through the full lifecycle in a gamified, engaging experience** — from defining the concept to building, deploying, and iterating on a real solution.
3. **How to apply Databricks best practices through embedded [agent skills](https://agentskills.io/home),** ensuring that AI-generated code stays governed, trusted, and production-ready.

<div align="center">
  <p>
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=white" alt="React" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Databricks-FF3621?style=for-the-badge&logo=databricks&logoColor=white" alt="Databricks" />
    <img src="https://img.shields.io/badge/Vite-7-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  </p>
</div>

<div align="center">
  <a href="https://www.youtube.com/watch?v=MUa5kbIV1Lc">
    <img src="https://img.youtube.com/vi/MUa5kbIV1Lc/maxresdefault.jpg" alt="Workshop Walkthrough" width="70%" />
  </a>
  <br/><br/>
  <a href="https://www.youtube.com/watch?v=MUa5kbIV1Lc">
    <img src="https://img.shields.io/badge/▶_Watch_Walkthrough-YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch on YouTube" />
  </a>
</div>

<h2 align="center">Choose Your Path</h2>

<table>
  <tr>
    <td align="center" width="50%">
      <h3>Build a Sample Booking App</h3>
      <p><em>Follow the guided workshop with a pre-built use case</em></p>
      <img src="docs/images/workshop-overview.gif" alt="Workshop Overview" width="100%"/>
    </td>
    <td align="center" width="50%">
      <h3>Define Your Own Use Case</h3>
      <p><em>Bring your own idea and let AI generate the prompts</em></p>
      <img src="docs/images/Creating%20your%20own%20custom%20usecase.gif" alt="Custom Use Case" width="100%"/>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <h3>Build a New Agent Skill</h3>
      <p><em>Extend the platform with custom AI agent capabilities</em></p>
      <img src="docs/images/Building%20a%20new%20Agent%20Skill.gif" alt="Agent Skill" width="100%"/>
    </td>
    <td align="center" width="50%">
      <h3>Use a Specific Accelerator</h3>
      <p><em>Jump-start development with pre-built solution patterns</em></p>
      <img src="docs/images/Using%20specific%20accelerators.gif" alt="Accelerators" width="100%"/>
    </td>
  </tr>
</table>

---

## What It Does

- **AI-Generated Prompts** — Customized, copy-ready prompts for every development step, tailored to your industry and use case
- **Guided Workflow** — 30+ steps covering Foundation, Databricks App, Lakebase, Lakehouse, AI and Agents, Refinement, Agent Skills, and Workspace Clean Up
- **Real-Time Streaming** — LLM responses rendered live with markdown formatting
- **Voice Input** — Describe your use case by speaking; speech-to-text captures your intent
- **Gamified Experience** — Progress tracking, leaderboard, and completion badges
- **Analytics Dashboard** — Read-only view of workshop usage metrics and session activity
- **One-Command Install** — Clone, run the installer, and you're live

### Starting in Build Studio

In **Define your intent → Choose from Library**, select a use case to see **What you’ll build** below its card. If a collection or source filter leaves just one option, its preview opens automatically. For example, if **Booking App** is the only option in **Sample**, you can go straight to **Get Started**. Previewing a use case does not start the workshop.

To check which version you’re running, look at the top of the sidebar or mobile menu. When the sidebar is collapsed, the version appears beneath the logo.

---

## Quick Start

### Prerequisites

- **Node.js 18+** and **Python 3.9+**
- **Databricks CLI**
  - macOS: `brew install databricks`
  - Linux: `curl -fsSL https://raw.githubusercontent.com/databricks/setup-cli/main/install.sh | sh`
  - Windows: `winget install Databricks.DatabricksCLI`
- **Windows only:** **Git for Windows** (provides `bash.exe`, used by the deployer to run the bundled `.sh` scripts). Install with `winget install Git.Git`, or run `scripts\install-prerequisites.ps1` to install everything (Git, Python, Node, Databricks CLI) in one shot.
- A **Databricks workspace** with Unity Catalog and Lakebase access (autoscaling mode is default and recommended)

### Install

**macOS / Linux**

```bash
git clone https://github.com/databricks-solutions/vibe-coding-workshop-app.git
cd vibe-coding-workshop-app
./vibe2value install
```

**Windows (PowerShell, run as Administrator the first time)**

```powershell
git clone https://github.com/databricks-solutions/vibe-coding-workshop-app.git
cd vibe-coding-workshop-app
powershell -ExecutionPolicy Bypass -File scripts\install-prerequisites.ps1
.\vibe2value install
```

The installer walks you through everything interactively — workspace URL, authentication, resource naming, build, deploy, and verification. When it finishes, you'll have a live app URL.

### Keep the `mcp-` at the start of the app name

Genie Code's **Add MCP Servers → Custom MCP Server** list only shows Databricks Apps whose names start with `mcp-`. Keep the default name (`mcp-vibe-coding-workshop-app`), or pick another name that starts with `mcp-`. An app can't be renamed later, so a name without the prefix means deploying a new app.

### Use your workspace's real URL, not a vanity URL

When the installer asks for the workspace URL, give it the workspace's **own** address, not a custom or "vanity" domain. On Azure, for example:

| Real URL (use this) | Vanity URL (don't use) |
|---------------------|------------------------|
| `https://adb-1234567890123456.7.azuredatabricks.net` | `https://yourcompany.azuredatabricks.net` |

If people in your company open Databricks from a friendly name that redirects or aliases to the workspace, that friendly name is a vanity URL.

**Why it matters:** learners connect Genie Code to this app as an MCP server. That connection only works from the workspace address the app trusts, and the app trusts the URL you give the installer. With the wrong one, "Add MCP server" fails.

**How to find the real URL on Azure:** in the Azure portal, open the Databricks workspace resource. The **URL** on its Overview page is the one you want. The number after `adb-` is the workspace ID, and the number after it (`.7` above) can't be guessed, so copy it from the portal.

**Tell learners to open the workspace from that same real URL** when they set up Genie Code.

<details>
<summary>Learners will also use the vanity URL? Add it as a second trusted address.</summary>

After the installer has written `app.yaml`, add the vanity URL to `ALLOWED_ORIGINS`, separated by a comma, then redeploy:

```yaml
  - name: ALLOWED_ORIGINS
    value: "https://adb-1234567890123456.7.azuredatabricks.net,https://yourcompany.azuredatabricks.net"
```

```bash
./vibe2value deploy
```

`./vibe2value deploy` keeps this edit. `./vibe2value configure` and `./vibe2value install` rebuild `app.yaml` from the template and remove it, so add it again after either one. Even with this edit, the real URL is the one to give learners: the app's login still happens on the real URL.

</details>

### Commands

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

---

## How It Works

The installer uses a **template + config** model. Templates with `__PLACEHOLDER__` tokens are checked into Git; your local `user-config.yaml` (gitignored) stores workspace-specific values. Running `./vibe2value configure` renders the templates into deployment-ready files.

```
Templates (in Git)                    Generated files (gitignored)
──────────────────                    ────────────────────────────
databricks.yml.template          →   databricks.yml
app.yaml.template                →   app.yaml
03_seed_workshop_parameters      →   03_seed_workshop_parameters.sql
  .sql.template
user-config.yaml.example         →   user-config.yaml
```

A full deploy (`./vibe2value deploy --full`) runs these steps:

1. Deploy infrastructure via Databricks Asset Bundle (Lakebase project + App)
2. Sync application source code and discover Lakebase endpoint
3. Configure permissions (Unity Catalog, Lakebase database roles, App access)
4. Create and seed Lakebase tables
5. Final forced app deploy — stop, redeploy, start, verify RUNNING

**Reseed safety:** the tables step (step 4, and `./vibe2value deploy --tables`) is additive: it creates missing tables and seeds with `ON CONFLICT DO NOTHING`, so existing rows and admin edits are kept. A destructive drop + recreate + reseed runs only with the explicit `--tables-recreate` flag on `scripts/deploy.sh` **and** `VIBE_CONFIRM_DESTRUCTIVE_RESEED=<target schema>`; otherwise it refuses before connecting.

**New seed rows on an existing install:** in the default create mode, `01_seed_usecase_descriptions.sql` / `02_seed_section_input_prompts.sql` bulk-run only when their own table is empty. On a populated install, only rows added after the committed baseline (`scripts/seed_baseline.json`) are inserted, with `ON CONFLICT DO NOTHING`. Each one is recorded in `seed_rows_applied`, so a row an admin deletes stays deleted after a redeploy. A seed row whose ID an admin-created row already uses is skipped with a WARNING and never overwritten. Seed edits to existing rows still reach fresh installs only (see `scripts/seed_new_rows.py`, D-37).

The installer prompts for Lakebase mode (autoscaling or provisioned). Autoscaling is the default; it uses a Lakebase project that scales to zero when idle and auto-discovers its endpoint during deploy.

---

## Project Structure

```
├── vibe2value                  # CLI entry point (bash wrapper, macOS/Linux)
├── vibe2value.cmd              # CLI entry point (Windows wrapper for cmd.exe / PowerShell)
├── app.py                      # FastAPI backend entry point
├── app.yaml.template           # App config template
├── databricks.yml.template     # Asset Bundle template
├── user-config.yaml.example    # Example user configuration
│
├── scripts/
│   ├── vibe2value.py           # CLI logic (install, deploy, doctor, uninstall)
│   ├── deploy.sh               # Deployment orchestration
│   ├── setup-lakebase.sh       # Lakebase table management (DDL/DML)
│   └── lakebase_manager.py     # Lakebase/app management helpers
│
├── db/lakebase/                # DDL and seed data for Lakebase tables
│   ├── ddl/                    # Table definitions (6 files)
│   └── dml_seed/               # Seed data + template for workshop params
│
├── src/
│   ├── App.tsx                 # Main React component
│   ├── api/client.ts           # Frontend API client
│   ├── components/             # React UI components
│   ├── constants/              # Scoring, workflow sections, verification links
│   ├── hooks/                  # Custom hooks (speech-to-text, keyboard)
│   └── backend/
│       ├── api/routes.py       # FastAPI routes
│       └── services/lakebase.py # Lakebase connection layer (autoscaling + provisioned)
│
└── docs/                       # Design documentation and images
```

---

## Tech Stack

- **Frontend**: React, TypeScript, Tailwind CSS, Vite
- **Backend**: FastAPI (Python)
- **LLM**: Databricks Model Serving
- **Database**: Lakebase (PostgreSQL) with autoscaling and Unity Catalog integration
- **Infrastructure**: Databricks Asset Bundles
- **Deployment**: Databricks Apps

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Authentication failure | `databricks auth login --host <url>` then `./vibe2value doctor` |
| The app is missing from Genie Code's **Custom MCP Server** list | The app name must start with `mcp-`. Set `app.name` in `user-config.yaml` to an `mcp-` name, run `./vibe2value configure`, then `./vibe2value deploy --full`. This replaces the app; Lakebase data is kept. |
| Genie Code "Add MCP server" fails (often a CORS error in the browser console) | The workspace was opened from a URL the app doesn't trust, usually a vanity URL. Open the workspace from its real URL (see [Use your workspace's real URL](#use-your-workspaces-real-url-not-a-vanity-url)), or add that URL to `ALLOWED_ORIGINS` in `app.yaml` and run `./vibe2value deploy`. |
| `workspace_id … does not match the connected workspace` | The CLI profile has the wrong `workspace_id`. Fix or remove that line in `~/.databrickscfg` for your profile, and check that `DATABRICKS_WORKSPACE_ID` isn't set in your shell. Then re-run `./vibe2value deploy --full`. |
| `Cannot deploy app … pending deployment in progress` | An earlier deploy is still building. Wait until `databricks apps list-deployments <app-name>` shows it finished, then re-run `./vibe2value deploy`. |
| `FileNotFoundError` running `npm` or `deploy.sh` on Windows | Install Git for Windows (`winget install Git.Git`) and reopen the terminal so `bash.exe` is on `PATH`. Then re-run `.\vibe2value doctor`. |
| App stuck UNAVAILABLE | `./vibe2value deploy --full` (includes forced restart) |
| "App already exists" | Installer handles this automatically; if persistent: `databricks apps delete <name>` then retry |
| "Multiple profiles matched" | Set `profile` in `user-config.yaml` or re-run `./vibe2value install` |
| Lakebase connection error | `./scripts/setup-lakebase.sh --check-instance` then `./vibe2value deploy --tables` |
| Slow first query after idle | Lakebase autoscaling may need ~30s to wake from zero; the app retries automatically |
| "Endpoint not found" during deploy | Re-run `./vibe2value deploy --full` — endpoint discovery runs after Lakebase project is ready |

---

## Local Development

**macOS / Linux**

```bash
# Frontend
npm install && npm run dev

# Backend
pip install -r requirements.txt && python app.py
```

**Windows (PowerShell)**

```powershell
# Frontend
npm install; npm run dev

# Backend
pip install -r requirements.txt; python app.py
```

Deploy changes: `./vibe2value deploy` (macOS/Linux) or `.\vibe2value deploy` (Windows).

---

## Cutting a Release

Release notes are shown in the app at `/release-notes` and live in [`src/constants/releaseNotes.ts`](src/constants/releaseNotes.ts) (newest first).

1. List what changed since the last tag: `git log $(git describe --tags --abbrev=0)..HEAD --no-merges`
2. Group related changes into one release and bump the version (minor for new features, patch for fixes only).
3. Add a new entry at the top of `RELEASES`. Write each item for the reader (what changed and why it matters), tag it `new` / `improved` / `fix`, mark the audience (`attendee` or `installer`), and skip internal-only changes.
4. Set the same version in `VERSION` and `package.json` (`npm version X.Y.Z --no-git-tag-version`).
5. Run `python3 -m unittest tests.test_release_notes_version` to confirm the versions match.
6. After merging, tag the release: `git tag -a vX.Y.Z -m "vX.Y.Z: <title>" && git push origin vX.Y.Z`

---

## Cost to Run

Running the workshop costs **under $300/month** with the app up 24/7 — and significantly less with default settings and typical usage.

| Component | What It Uses | Approximate Cost |
|-----------|-------------|-----------------|
| **Databricks App** | Medium compute (0.5 DBU/hr), always-on | Largest steady-state cost |
| **Lakebase** (Autoscaling) | 0.5–2 CU default; scales to zero on idle | Minimal at default 0.5 CU min |
| **Foundation Model API** | Pay-per-token (Claude Sonnet); only charged when generating prompts | A few dollars for typical workshop usage |

Actual dollar costs depend on your cloud provider, pricing tier, and DBU rate. See [Databricks Pricing](https://www.databricks.com/product/pricing) for current rates.

> **Tip:** To minimize cost, stop the app when not in use (`databricks apps stop <app-name>`) and keep the default Lakebase autoscaling minimum at 0.5 CU.

---

## License

(c) 2026 Databricks, Inc. All rights reserved.

The source in this project is provided subject to the [Databricks License](https://databricks.com/db-license-source). See [LICENSE.md](LICENSE.md) for details.

<details>
<summary>Third-Party Licenses</summary>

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
