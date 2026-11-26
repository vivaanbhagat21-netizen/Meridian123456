# Meridian

Meridian is a student-focused desktop planner for Windows and macOS. The installed app runs as its own application, not as a Chrome app. It includes a first-run tutorial, a public introduction and sign-in screen, separate study spaces, and a dedicated focus timer window.

## Run the desktop app

1. Install Node.js 22.13 or newer (or Node.js 24+).
2. From this folder, install dependencies:

   ```sh
   npm install
   ```

3. Launch Meridian:

   ```sh
   npm run desktop
   ```

To package the app for the current operating system, run `npm run dist:win` on Windows or `npm run dist:mac` on macOS. Build and sign each platform's release on that platform.

The desktop app stores account data and study uploads in the operating system's Meridian application-data folder. It saves a loopback port for its local service and starts that service inside Meridian; no browser tab is needed. The packaged app does not require a separate Node.js installation.

## Public release recommendation

Release Meridian as an offline-first desktop app. Users do not need Ollama to use the planner, focus timers, calendar, rule-based task import, or offline practice-question scaffold. Ollama is an optional local upgrade that Meridian detects automatically; if it is missing or stops responding, the app explains that and falls back to its offline tools. Optional OpenAI requests require each user to provide their own API key and approve each request.

This project does **not** include a hosted, multi-user service. Each installed copy keeps its own accounts and study data on that computer; it does not sync between students or devices. Do not expose the local server port or point a public release at a shared Ollama instance. A shared AI service would require a separately hosted backend, protected provider credentials, user authentication, request quotas and abuse controls, data-retention policies, privacy/legal review for student data, and an operating budget. Never put a shared provider key in the app or installer.

## Run the web preview

For development, run `npm start` and open [http://127.0.0.1:3210](http://127.0.0.1:3210). The preview uses a local `data/` folder. Starting the web preview does not install the desktop app or enable native windows and Toddle page reading.

## Tutorial, focus, and Toddle

- On first launch, a short tutorial introduces the workspace, focus window, and privacy controls. It can be opened again from the introduction screen.
- Starting Pomodoro in the desktop app opens a separate focus window. The focus controls stay synchronized with the main workspace.
- Use **Open Toddle** in Calendar to sign in at Toddle's web app (`https://web.toddleapp.com/`) in Meridian's separate browser window. Meridian does not inspect Chrome, Safari, or other browser tabs.
- **Read Toddle tasks** triggers a native permission dialog each time. If approved, Meridian reads visible text from the current Toddle page and analyzes it with Ollama on this computer when available, otherwise with the offline task reader. OpenAI is only used when Ollama is unavailable and you approve a separate second prompt. Cancel the first prompt and no page text is read.
- The Toddle browser window has no Node.js access. Meridian denies browser permission requests by default.
- Starting Pomodoro or a countdown timer opens the separate focus window. The custom timer accepts 1–180 whole minutes.
- Websites on the Focus room block list are blocked inside Meridian's Toddle/private browsing window while a focus session is running. Meridian does not block Chrome, Safari, or other apps; that requires a separately installed browser extension or operating-system controls.

## Offline tools and optional AI

The Toddle reader and task-file importer use an installed local Ollama model when one is available, without an OpenAI subscription or cloud request. Task imports accept text-based PDF, DOCX, Markdown, and TXT files; they identify tasks and estimate subject, difficulty, and time, then add them automatically. If Ollama is unavailable, the offline task reader and question builder remain available. Estimates and model output can be wrong, generated practice is not an official exam, scanned PDFs need OCR, and task files are not retained after analysis.

Revision Studio builds a calm, ordered study pathway from the saved subject and curriculum topics, with practical steps for locating objectives, learning, recall, applying knowledge, and revisiting gaps. Checkpoints are optional and saved on that device. The locator bar links to saved study files and curriculum plus external searches for syllabus guidance, lessons, and practice. External search links include the selected subject and topic in the search query. Students can save up to 20 public study links per subject on the device; avoid saving private sign-in or session URLs.

### OpenAI

Sign in to Meridian, open **Revision Studio → Optional AI service → Set up OpenAI**, and enter an API key from your OpenAI API account. Meridian encrypts the key using Windows/macOS secure storage; it is not stored in browser storage or the Meridian JSON database. Remove it any time from the same settings.

Ollama is preferred whenever a local model is detected. Only when no local model is available can Meridian use OpenAI, and it asks for a separate approval before each cloud request. Approved practice-paper requests send your curriculum, paper-pattern guide, readable uploaded PDF/Markdown text, and extra instructions. Approved Toddle requests send visible text from the Toddle page you selected. Requests go to OpenAI over the internet and may incur API charges. Review OpenAI's current data and billing policies, and do not send school or personal information unless you have permission.

The default model is `gpt-4.1-mini`; set `MERIDIAN_OPENAI_MODEL` before launch to use another model available to your API account. The OpenAI feature is only available in the desktop app's secure-key settings.

### Ollama

Install and start Ollama, then download a model in Ollama. Meridian automatically detects installed models at `127.0.0.1:11434` and selects a preferred text model; no PowerShell setup is required. The optional `MERIDIAN_OLLAMA_MODEL` environment variable can pin an exact installed model. The Revision Studio displays the active model or why Ollama could not be detected.

With Ollama available, practice-paper generation uses the saved curriculum, Markdown paper pattern, readable uploaded PDF/Markdown files, and additional instructions. Toddle reading and assignment-file analysis also run on the local model. Only visible Toddle text is read, and only after the per-request permission prompt. Meridian restricts the Ollama URL to loopback addresses. Scanned PDFs without selectable text are not interpreted. DOC/DOCX and image uploads are stored for the student's account but are not parsed for the practice-paper prompt.

## Current integration boundaries

- The Toddle helper reads visible text from its own user-opened Toddle window after a per-request native approval. It is not a background browser monitor or a replacement for a school-approved Toddle API integration. It automatically adds recognized tasks; verify the detected titles, subjects, effort, and due dates.
- Website blocks apply only to browsing inside Meridian's Toddle/private window and only during a running focus session. Other browsers and desktop apps are unaffected.
- Accounts and revision materials are local to this server. This starter is intended for a trusted, single-computer deployment, not as a public multi-tenant production service.
