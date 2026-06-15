# LinkedIn & Glassdoor Job Finder

Local web app that searches LinkedIn **and** Glassdoor for jobs matching your resume. Runs entirely on your machine — no data leaves it.

## Setup

```bash
cd ~/Downloads/linkedin-job-finder
npm install     # installs dependencies + downloads Chromium (~200 MB, one-time)
npm start
```

Then open **http://localhost:3333**

## Usage

### 1. Connect accounts (optional but recommended)

Click **Connect LinkedIn** or **Connect Glassdoor** in the header. A real Chrome window opens — log in once, and the session is saved locally. Connected accounts return more results and fewer anti-bot blocks.

| Auth file | What it stores |
|---|---|
| `.auth.json` | LinkedIn session |
| `.glassdoor-auth.json` | Glassdoor session |

Both files are gitignored and never leave your machine.

### 2. Search

1. Paste your resume text into the textarea.
2. Set your preferred location (default: United Kingdom).
3. Optionally add extra search queries with **+ Add**.
4. Set how many results you want (default: 100).
5. Click **Find Jobs** — LinkedIn and Glassdoor are searched in parallel (~15–30 s).

Results are interleaved from both sources. Each card shows a coloured left border and source badge:
- **Blue border** — LinkedIn
- **Green border** — Glassdoor

### 3. Job cards

Each card has these actions:

| Button | What it does |
|---|---|
| **Description** | Opens a pop-up with the full job description (fetched live) |
| **⚡ Easy Apply** | Automates LinkedIn Easy Apply (LinkedIn jobs only) |
| **✓ Applied** | Marks job as applied, hides it from search, adds it to the Applied Jobs page |
| **✕ Not a Fit** | Permanently hides the job from future searches |
| **LinkedIn / Glassdoor ↗** | Opens the original listing in a new tab |

Applied jobs are tracked across both sources on the **/applied** page (link in the header).

## Project structure

```
linkedin-job-finder/
├── server.js             # Express backend + Playwright scraping
├── public/
│   ├── index.html        # Main search UI
│   ├── applied.html      # Applied jobs page
│   └── favicon.svg
├── scripts/              # Debug / verification scripts
├── .auth.json            # LinkedIn session (auto-created, gitignored)
├── .glassdoor-auth.json  # Glassdoor session (auto-created, gitignored)
└── .job-data.json        # Applied & dismissed job IDs (auto-created)
```

## Notes

- Glassdoor has aggressive bot detection. Connecting a Glassdoor account significantly improves results.
- First `npm install` downloads Chromium to `~/.cache/ms-playwright/` (~200 MB, one-time).
- Applied and dismissed job IDs are persisted in `.job-data.json` and stay hidden across restarts.
