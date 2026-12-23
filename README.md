# Night Janitor

Night Janitor is a tool for automating repository inspection and report generation. It uses a workflow defined by an inspector, reviewer, and reporter to analyze projects.

## Night Shift Run — Results

- **Demo video:** https://youtu.be/ND8SoRgYns4
- **Run:** 8 projects audited in sequential scheduled segments with checkpoint resume, 22 Dec 2026 06.00–12.04 WIB (6h 4m wall clock, stated as segmented sessions, not one continuous process)
- **Findings:** 6 total across 8 projects (night-janitor 3, missing-script 1, solana-longtail-radar 1, stellar-agent-allowance 1; clean-project, license-mismatch, env-committed, stale-todo clean)
- **Evidence:** `runs/night5/` — 8 reports in `reports/`, `summary.md`, append-only `night-janitor.log` with ISO timestamps, `checkpoint.json`
- **Quality gate:** SonarQube Cloud main Passed — https://sonarcloud.io/project/overview?id=ymamacat-lgtm_night-janitor

## Architecture
- **Inspector Tool Step**: Collects information from the target project.
- **Reviewer Agent Step**: Reviews the inspection results (uses live Gemini via `OMEGA_LIVE_MODEL` or scripted keyless mode).
- **Reporter Tool Step**: Generates a final report.
- **Checkpointing**: Maintains a checkpoint per project in the CLI.

## Setup
1. `npm install`
2. `npm test`

## Running
### Keyless Smoke Test
Run with default fixtures:
`node src/index.js --queue queue.example.json --out runs/night1`

### Live Mode
`GEMINI_API_KEY=... OMEGA_LIVE_MODEL=google:gemini-3.5-flash-lite node src/index.js --queue queue.example.json --out runs/night1 --delay-ms 1800000`

### OpenAI-Compatible Bridge
If you need to use an OpenAI-compatible interface with a Gemini key:
1. Run `node src/gemini-bridge.js` (default port 18787).
2. Set `OMEGA_LIVE_BASE_URL=http://localhost:18787/v1beta/openai` and provide `GEMINI_API_KEY`.

## Configuration
- **Queue Format**: `{"delayMs":1800000,"projects":[{"name":"clean-project","path":"fixtures/clean-project"}, ...]}`
- **Pull-the-plug/Resume**: Kill the process mid-run, then restart with the same `--queue` and `--out` plus `--resume`. Projects already listed in `<out>/checkpoint.json` are skipped (`Skipping <name>` in the log) and the run continues with the remaining queue. Verified in `runs/pull-plug/` during development.
- **Outputs**: One report per project in `<out>/reports/<name>.md`, a `<out>/summary.md` with finding counts, an append-only `<out>/night-janitor.log` with ISO timestamps, and `<out>/checkpoint.json` updated atomically after each project.
- **SonarQube**: Optional integration via `SONAR_PROJECT_KEY`.

## Built With
Built with Tirion for Night Shift, agent on Omega.
