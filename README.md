# StudyFlow Companion & Cadence — AI Organiser

**StudyFlow Companion** is a calm, context-aware student study, visual note-taking, action-extraction, and smart timetable application integrated seamlessly with **Cadence** (flexible daily priority buffer zones, idle-time catch-up detection, YouTube accountability nudges, and Friday voice reflection synthesis).

> **Runtime Note:** Built on this workspace's live **Node.js + React + Vite + Express + Firebase Firestore** stack on port `3000` (recommended default Option A), delivering the complete StudyFlow Companion specification alongside all existing Cadence modules with zero regressions.

---

## Core Modules

### 1. StudyFlow Multi-Source Reader & Grounded Note Engine (`StudyFlow Notes`)
- **PDF Reader (Default: 1 Page at a Time):** Upload a PDF (`pdfjs-dist` in-browser), step through `Previous / Next` (`Page X of Y`), and send **only the currently viewed page** to stay focused and minimize token usage. Automatically renders scanned/image-only pages to a single-page PNG snapshot on an HTML canvas when selectable text is sparse.
- **Web URL Reader:** Paste any article, tutorial, or documentation URL. The backend (`POST /api/extract/url`) fetches the page behind SSRF protection, strips menus/scripts/ads/footers via `cheerio`, and returns clean readable text.
- **Photo & Voice Note Uploader:** Upload handwritten note/whiteboard/slide photos (`.jpg`, `.jpeg`, `.png`, `.webp`) or lecture/voice recordings (`.mp3`, `.wav`, `.m4a`, `.ogg`, `.webm`) with inline preview/player and automatic transcription via `gemini-3.5-transcribe`.
- **Messy Text / Transcript Paste Box:** Drop raw meeting notes, stand-up transcripts, or unstructured dumps.
- **Three Strictly Grounded AI Modes (`store: false`, low-hallucination prompt rules):**
  1. **Concept Mode:** Plain-language definitions, formulas, and clearly separated teaching analogies.
  2. **Spec Mode:** Technical constraints, edge cases, inputs/outputs, and rule tables.
  3. **Actions Mode:** Structured executive summary plus extracted action items with exact owners and due dates (never fabricated).
- **Interactive Vector Visual Diagram Studio:** Renders deterministic, XSS-safe React `<svg>` flow diagrams with zone containers, directional arrows, a `Step-by-Step` walkthrough controller, and 1-click `.svg` download.
- **Study Library & Action Items Inbox:** Collapsible left library rail with search, tag filtering (`#WeThinkCode`, `#GroupProject`, `#ExamPrep`, `#Standup`), filtered `.md` export, Copy/Export Markdown, printable PDF study guide view, checkboxes, and 1-click **Auto-Slot** scheduling.

### 2. Smart Timetable (`Smart Timetable`)
- **Weekly Grid & Day Timeline Toggle:** Switch between the `Mon–Sun` (through `23:59`) weekly planner grid (with perforated spiral-top day header tabs, alternating time pills, and hover `+` quick-add) and a focused vertical Day Timeline (`< Prev Day | Today | Next Day >`).
- **Spiral-Notebook & Clipped Sticky-Note Cards:** Editable study blocks render as torn-edge spiral-perforated paper notes with a crisp ink outline (`#2D2A32`), soft offset shadow, metallic inline SVG paperclip, and 5 harmonious pastel paper gradients (Soft Rose `#F5B7CB`, Buttercream `#FDE396`, Sky Aqua `#A6DCF5`, Pastel Lavender `#D7CEF2`, Mint Sage `#BCE6CF`—automatically adapted to match each active theme) with sharp charcoal text (`#252329`).
- **Read-Only External `.ics` Sync (`Africa/Johannesburg`, SAST):** Sync a private Google Calendar `.ics` secret URL, upload a local `.ics` file, or load a sample `.ics` schedule. Recurring events (`rrule`, respecting `exdate`/`recurrences`) are expanded server-side with `node-ical`, splitting **All-Day banners** from **Locked cream/vellum torn-notebook slips** (`#FAF6EE`, dashed inner frame, `Read-Only` lock badge).
- **Automatic Free-Slot Detection & 1-Click Auto-Slot:** Scans open study gaps between configurable study hours (`studyStartHour`–`studyEndHour`, up to `23:59`) around locked external events and editable app-owned study blocks. Clicking a `Free Slot` banner creates a new study block; clicking **Auto-Slot** on any Action Item schedules it into the first open 45–60 minute gap across the next 7 days.
- **Manual Study Block CRUD:** Add, edit, toggle complete, or delete app-owned study blocks without ever modifying your external calendar.

### 3. Nine Stationery Planner Themes
Switch anytime from the top navbar **Theme Picker** (persisted in `localStorage` under `studyflow_planner_theme`):
- **Pastel Notebook** — Warm cream planner paper (`#FDF9EE`) with subtle dot/graph-grid background, `Quicksand` + `JetBrains Mono`, minimal sparkle/stationery corner accents, and signature 5-pastel sticky notes
- **Lavender & Wisteria** — Quiet lilac botanical paper with slender lavender sprigs and harmonized wisteria/periwinkle/blush sticky-note shades
- **Dusty Mauve (Migra)** — Warm muted rose-mauve parchment (`Cormorant Garamond`) with dusty rose-hip line art and muted vintage paper notes
- **Botanical Sage & Oat** *(default)* — Warm natural paper with eucalyptus & olive leaf sprigs
- **Golden Palm & Cream** — Warm editorial paper with antique-gold palm fronds
- **Blush Rose & Olive** — Refined serif stationery (`Cormorant Garamond`) with peony & wildflower line art
- **Coral & Aqua Planner** — Fresh crisp grid with delicate floral accents
- **Midnight Slate** — Clean dark matte with muted fern line art (zero grain)
- **Espresso & Brass** — Warm dark editorial with muted fern line art (zero grain)

### 4. Cadence Organiser Modules (Preserved)
- **Today's Buffer:** Flexible energy zones (**Morning Focus**, **Afternoon Deep Work**, **Evening Review**, **Overflow Buffer**) with algorithmic priority weight ranking (`0–200`) and idle-time catch-up detection.
- **Capture & Parse:** Voice-first (Web Speech API + Gemini transcription fallback) and text task parsing with pre-AI PII redaction.
- **All Tasks:** Centralized searchable/filterable task queue across all parsed notes.
- **Progress:** Completion streaks, recovered overflow sessions, nudge outcomes, and 7-day momentum charts (`recharts`).
- **Friday Reflection:** Rolling 7-day voice/text reflection memory and AI-synthesized weekly milestone summary.
- **Schema & Privacy:** Interactive view of data boundaries, privacy controls, and Firestore rules.

---

## Firestore Data Schema (11 Collections)

All user records are isolated in Cloud Firestore using verified-email owner rules (`ownerId == request.auth.uid` or `uid == request.auth.uid`):

| Collection | Module | Key Fields |
| :--- | :--- | :--- |
| `/studyNotes/{noteId}` | StudyFlow | `ownerId`, `title`, `sourceType`, `sourceRef`, `pageNumber`, `totalPages`, `mode`, `tag`, `markdown`, `visualDiagram` (native map) |
| `/actionItems/{itemId}` | StudyFlow | `ownerId`, `task`, `owner`, `dueDate`, `sourceNoteId`, `sourceNoteTitle`, `tag`, `isCompleted`, `scheduledBlockId` |
| `/studyBlocks/{blockId}` | StudyFlow | `ownerId`, `title`, `linkedNoteId`, `linkedActionItemId`, `date`, `startTime`, `endTime`, `tag`, `isCompleted` |
| `/calendarSettings/{uid}` | StudyFlow | `uid`, `icsUrl` (masked in UI), `studyStartHour`, `studyEndHour`, `timezone` |
| `/users/{uid}` | Cadence | `uid`, `email`, `currentStreak`, `longestStreak`, `totalRecoveredSessions`, `totalCompletedTasks` |
| `/notes/{noteId}` | Cadence | `ownerId`, `title`, `rawText`, `summary`, `inputMode`, `privacySanitized`, `extractedTaskCount` |
| `/tasks/{taskId}` | Cadence | `ownerId`, `title`, `ownerName`, `dueDate`, `zone`, `difficulty`, `priorityLevel`, `computedWeight`, `status`, `stallCount`, `fakeCompletionFlags` |
| `/idleBlocks/{blockId}` | Cadence | `ownerId`, `date`, `label`, `startTime`, `endTime`, `durationMinutes`, `suggestedZone`, `assignedTaskId`, `status` |
| `/reflections/{reflectionId}` | Cadence | `ownerId`, `weekKey`, `date`, `dayLabel`, `transcript`, `moodScore`, `energyLevel`, `inputMode` |
| `/weeklySyntheses/{synthesisId}` | Cadence | `ownerId`, `weekKey`, `milestoneSummary`, `acquiredSkills[]`, `completedObjectives[]`, `wellbeingSummary`, `burnoutRisk` |
| `/nudgeEvents/{eventId}` | Cadence | `ownerId`, `taskId`, `triggerReason`, `videoTitle`, `videoUrl`, `channelName`, `actionTaken` |

---

## Connecting Your Google Calendar (`.ics` Read-Only Link)

1. Open Google Calendar on desktop → **Settings** → select your calendar under **Settings for my calendars**.
2. Scroll to **Integrate calendar** and copy the **Secret address in iCal format** (`https://calendar.google.com/calendar/ical/.../basic.ics`).
3. Open **Smart Timetable** → **Calendar Sync** → paste the link (kept masked in the UI and never echoed in server logs or API errors), pick your study hours, and click **Save & Sync**.
   - Alternatively, upload any exported `.ics` file locally or click **Load Sample `.ics`** to preview immediately.

---

## Privacy & Security Architecture

- **Server-side Gemini API:** `GEMINI_API_KEY` stays strictly in server environment variables (`server.ts`) and is never bundled into the client. Every Gemini Interactions API call uses `store: false`.
- **SSRF Protection on URL & `.ics` Fetching:** `assertSafePublicUrl` and `safeFetchText` validate resolved DNS/IP ranges, block private/loopback/link-local/metadata addresses, enforce manual single-redirect verification, 9-second timeouts, and byte size caps.
- **No Raw Secret URL Logging:** Private `.ics` URLs are masked in the UI and never logged or echoed in API error messages.
- **XSS-Safe Rendering:** Markdown is rendered with `react-markdown` + `remark-gfm`, and visual diagrams are pure React SVG components (`dangerouslySetInnerHTML` is never used).
- **Pre-AI PII Redaction:** Optional client-side sanitizer masks emails, phone numbers, and ID sequences before AI processing in Cadence parsing and Friday synthesis.
- **Hardened Firestore Security Rules:** Default-deny catch-all, strict field allowlists (`hasOnly`), server timestamp verification (`request.time`), immutable `ownerId`/`createdAt`, native map validation for `visualDiagram`, `HH:MM` time format checks, and verified-email gating (`firestore.rules`).

---

## API Endpoints

| Method & Path | Description |
| :--- | :--- |
| `GET /api/health` | Basic server health check |
| `POST /api/extract/url` | SSRF-guarded clean article/documentation extraction (`cheerio`) |
| `POST /api/studyflow/generate` | Grounded note generation (`concept`, `spec`, `actions`), SVG diagram spec, and optional audio transcription |
| `POST /api/calendar/sync` | Read-only `.ics` parser & `rrule` expander (`node-ical`) splitting all-day vs timed events in SAST |
| `POST /api/ai/parse-note` | Parses messy text/voice transcript into summary + weighted tasks |
| `POST /api/ai/synthesize-week` | Synthesizes rolling 7-day reflections into Friday milestone summary |
| `POST /api/ai/transcribe` | Transcribes audio clips via `gemini-3.5-transcribe` |
| `POST /api/nudge/recommend` | Returns targeted YouTube nudge video + optional `gemini-3.8-flash-lite-tts` audio note |

---

## Project Structure

```text
├── server.ts                              # Express backend, SSRF guard, Gemini routes, .ics sync, Vite middleware
├── firestore.rules                        # Hardened Firestore security rules (11 collections)
├── firebase-blueprint.json                # Data model blueprint (IR)
├── eslint.config.js                       # ESLint config for Firestore security rules
└── src/
    ├── App.tsx                            # Theme-aware workspace shell, auth gate, theme picker & auto-slot engine
    ├── index.css                          # 9 [data-theme] stationery palettes, spiral-notebook cards & .sf-markdown typography
    ├── types.ts                           # Shared TypeScript interfaces
    ├── lib/
    │   ├── firebase.ts                    # Firebase SDK init & error handler
    │   ├── themes.ts                      # Theme catalog & localStorage persistence
    │   ├── studyflowService.ts            # StudyFlow Firestore CRUD & free-slot algorithm
    │   ├── dataService.ts                 # Cadence Firestore CRUD & batch operations
    │   ├── bufferEngine.ts                # Priority weight scoring & idle-time gap detection
    │   └── privacy.ts                     # Pre-AI PII redaction helper
    └── components/
        ├── CornerBotanicalAccent.tsx      # Theme-matched botanical/stationery SVGs, PaperclipBadge & SpiralHolesBar
        ├── VisualDiagramPanel.tsx         # XSS-safe interactive SVG flow diagram + step walkthrough
        ├── ErrorBoundary.tsx
        ├── VoiceInputButton.tsx
        ├── NudgeModal.tsx
        └── views/
            ├── StudyFlowView.tsx          # Library rail, 1-page PDF/URL/media reader, 3 grounded modes
            ├── SmartTimetableView.tsx     # Weekly Grid + Day Timeline + read-only .ics sync
            ├── BufferDashboardView.tsx
            ├── CaptureParseView.tsx
            ├── AllTasksView.tsx
            ├── ProgressView.tsx
            ├── FridayReflectionView.tsx
            └── SchemaPrivacyView.tsx
```

---

## Local Development

1. Configure environment variables (see `.env.example`):
   - `GEMINI_API_KEY` — Gemini API key (configured via Secrets in AI Studio)
   - `APP_URL` — Public URL of the running application
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the full-stack dev server on port 3000:
   ```bash
   npm run dev
   ```
4. Validate TypeScript types, Firestore security rules, and production build:
   ```bash
   npm run lint
   npx eslint firestore.rules
   npm run build
   ```
