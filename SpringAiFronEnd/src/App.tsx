import { useRef, useState } from "react";
import "./App.css";

/*
 * Spring AI Model Playground — one-file React UI, no additional packages.
 *
 * In API mode, POST to the configured Spring Boot endpoint:
 * {
 *   provider: "gemini", model: "...", systemPrompt: "...",
 *   prompt: "...", temperature: 0.7, maxTokens: 1024
 * }
 *
 * Expected JSON response:
 * { response: "AI response text", inputTokens: 20, outputTokens: 70 }
 * Token counts may be omitted. Duration is measured by the browser.
 * Keep provider keys exclusively on your Spring Boot server.
 * The Spring Boot controller must implement this endpoint and response format.
 */

// 01. TYPE DEFINITIONS
// The following types describe the UI state and backend response format.
type Mode = "single" | "compare";

// Each model card has a unique ID, a provider and a model ID.
interface ModelConfig {
  id: number;
  provider: string;
  model: string;
  customModel?: boolean;
}

// Fields are unknown until validated because JSON from an API is external data.
interface ChatApiResponse {
  response?: unknown;
  inputTokens?: unknown;
  outputTokens?: unknown;
  message?: unknown;
}

// Store each model response separately, including its status and token usage.
interface ModelResult {
  status: "loading" | "success" | "error";
  demo: boolean;
  model: string;
  response?: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  duration?: number | null;
  message?: string;
}

// 02. PROVIDER AND MODEL CONFIGURATION
// These are presets, not a live list of models available to the user's API key.
const PROVIDERS = [
  {
    id: "gemini",
    name: "Google Gemini",
    badge: "G",
    color: "#60a5fa",
    hint: "Enter a Gemini model ID",
    models: ["gemini-3.5-flash-lite", "gemini-3.8-flash"],
  },
  {
    id: "groq",
    name: "Groq",
    badge: "G",
    color: "#fb923c",
    hint: "Enter a Groq model ID",
    models: [
      "openai/gpt-oss-20b",
      "openai/gpt-oss-120b",
      "qwen/qwen3.8-27b",
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    badge: "O",
    color: "#a78bfa",
    hint: "Enter a free model ID",
    models: ["openrouter/free"],
  },
  {
    id: "huggingface",
    name: "Hugging Face",
    badge: "HF",
    color: "#facc15",
    hint: "Enter a supported model ID",
    models: [] as string[],
  },
  {
    id: "ollama",
    name: "Ollama (local)",
    badge: "O",
    color: "#e2e8f0",
    hint: "Enter an installed model ID",
    models: ["llama3.2", "llama3.2:1b", "gemma3", "qwen3"],
  },
];

// Default models for single and comparison modes.
const INITIAL: ModelConfig[] = [
  { id: 1, provider: "gemini", model: "gemini-3.5-flash-lite" },
  { id: 2, provider: "groq", model: "openai/gpt-oss-20b" },
];
// Sample prompts that can be loaded with the suggestion buttons.
const EXAMPLES = [
  "Explain dependency injection in Spring Boot with a simple Java example.",
  "Explain JWT versus session authentication in simple English.",
  "Write a Java function to reverse a linked list.",
];
// 03. HELPER FUNCTIONS
// Look up a provider by its ID, falling back to the first provider.
const providerInfo = (id: string) =>
  PROVIDERS.find((p) => p.id === id) || PROVIDERS[0];

// Display short durations in milliseconds and longer durations in seconds.
const formatTime = (ms: number | null | undefined) =>
  ms == null
    ? "—"
    : ms < 1000
      ? ms + " ms"
      : (ms / 1000).toFixed(2) + " s";

export default function App() {
  // 04. REACT STATE: testing mode, connection and model selection
  const [mode, setMode] = useState<Mode>("single");
  const [demo, setDemo] = useState(false);
  const [endpoint, setEndpoint] = useState("http://localhost:8080/api/ai/chat");
  const [models, setModels] = useState<ModelConfig[]>(INITIAL);

  // Prompt text and generation options
  const [systemPrompt, setSystemPrompt] = useState(
    "You are a helpful programming assistant. Explain concepts in simple English.",
  );
  const [prompt, setPrompt] = useState(EXAMPLES[0]);
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState<number | string>(1024);

  // Response data and feedback displayed in the UI
  const [results, setResults] = useState<Partial<Record<number, ModelResult>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState<Partial<Record<number, string>>>({});
  const [lastRun, setLastRun] = useState<string | null>(null);

  // Refs keep the cancellation controller and next model ID between renders.
  const controller = useRef<AbortController | null>(null);
  const nextId = useRef(3);

  // Single mode uses only the first selected model.
  const activeModels = mode === "single" ? models.slice(0, 1) : models;

  // 05. MODEL SELECTION HANDLERS
  // Reset a model’s previous response when its configuration changes.
  function updateModel(id: number, changes: Partial<Omit<ModelConfig, "id">>) {
    setModels((list) =>
      list.map((m) => (m.id === id ? { ...m, ...changes } : m)),
    );
    setResults((old) => {
      const next = { ...old };
      delete next[id];
      return next;
    });
  }

  // Limit side-by-side testing to four model cards.
  function addModel() {
    if (models.length >= 4) return;
    const id = nextId.current++;
    setModels((old) => [
      ...old,
      { id, provider: "groq", model: "qwen/qwen3.8-27b" },
    ]);
  }

  // Remove the card and its associated result.
  function removeModel(id: number) {
    setModels((old) => old.filter((m) => m.id !== id));
    setResults((old) => {
      const next = { ...old };
      delete next[id];
      return next;
    });
  }

  // 06. RUN PROMPT: validate inputs, call the backend and store results.
  async function execute() {
    if (busy) return;
    const input = prompt.trim();
    // Validate input before any network request is sent.
    if (!input) {
      setError("Enter a prompt to continue.");
      return;
    }
    if (activeModels.some((m) => !m.model.trim())) {
      setError("Enter a model ID for every selected provider.");
      return;
    }
    if (
      !Number.isInteger(Number(maxTokens)) ||
      Number(maxTokens) < 1 ||
      Number(maxTokens) > 32768
    ) {
      setError("Max output tokens must be a whole number between 1 and 32768.");
      return;
    }
    // The endpoint only needs to be valid when real API mode is enabled.
    if (!demo) {
      try {
        const url = new URL(endpoint);
        if (!["http:", "https:"].includes(url.protocol)) throw new Error();
      } catch {
        setError("Enter a valid HTTP or HTTPS backend URL.");
        return;
      }
    }

    // Reset feedback and mark requests as running.
    setBusy(true);
    setError("");
    setCopyStatus({});
    setLastRun(new Date().toLocaleTimeString());

    // A single AbortController cancels all requests after 60 seconds or on demand.
    const abort = new AbortController();
    controller.current = abort;
    const timer = setTimeout(() => abort.abort(), 60000);

    // Capture the configuration used for this run.
    const snapshot = activeModels.map((m) => ({ ...m }));
    setResults(
      Object.fromEntries(
        snapshot.map((m): [number, ModelResult] => [
          m.id,
          { status: "loading", demo, model: m.model },
        ]),
      ),
    );

    // Promise.all runs comparison requests concurrently rather than sequentially.
    await Promise.all(
      snapshot.map(async (m) => {
        // Measure elapsed time in the browser for real requests.
        const start = performance.now();
        let result: ModelResult;
        try {
          // Demo mode simulates a response without contacting Spring Boot.
          if (demo) {
            await new Promise<void>((resolve, reject) => {
              const timeout = setTimeout(resolve, 350 + m.id * 140);
              abort.signal.addEventListener(
                "abort",
                () => {
                  clearTimeout(timeout);
                  reject(new Error("Cancelled"));
                },
                { once: true },
              );
            });
            result = {
              status: "success",
              demo: true,
              model: m.model,
              response:
                "This is a simulated response, not output from an AI model.\n\nYour prompt:\n" +
                input +
                "\n\nTo receive an actual response from " +
                providerInfo(m.provider).name +
                ", switch off Demo mode and connect your Spring Boot endpoint. " +
                "The application will send your selected model and generation settings to the backend.",
              inputTokens: null,
              outputTokens: null,
              duration: null,
            };
          } else {
            // Real API mode: send JSON to POST /api/ai/chat.
            // The backend, not the browser, uses the provider API key.
            const res = await fetch(endpoint.trim(), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: abort.signal,
              body: JSON.stringify({
                provider: m.provider,
                model: m.model.trim(),
                systemPrompt: systemPrompt.trim(),
                prompt: input,
                temperature: Number(temperature),
                maxTokens: Number(maxTokens),
              }),
            });

            // Parse the response safely, including non-JSON backend errors.
            const raw = await res.text();
            let data: ChatApiResponse | null;
            try {
              data = JSON.parse(raw);
            } catch {
              data = null;
            }
            if (!res.ok) {
              throw new Error(
                res.status === 429
                  ? "Rate limit reached. Wait before retrying."
                  : "Backend returned HTTP " + res.status +
                    (typeof data?.message === "string" ? ": " + data.message : "."),
              );
            }
            // Validate the backend response contract before displaying any text.
            if (typeof data?.response !== "string") {
              throw new Error(
                "Invalid response: backend must return JSON with a response string.",
              );
            }
            result = {
              status: "success",
              demo: false,
              model: m.model,
              response: data.response,
              inputTokens: typeof data.inputTokens === "number" ? data.inputTokens : null,
              outputTokens: typeof data.outputTokens === "number" ? data.outputTokens : null,
              duration: Math.round(performance.now() - start),
            };
          }
        } catch (e) {
          // A failed model does not prevent other models from returning results.
          result = {
            status: "error",
            demo,
            model: m.model,
            message: abort.signal.aborted ? "Request cancelled or timed out." :
              e instanceof TypeError ? "Could not reach the backend. Check the server URL, network and CORS settings." : e instanceof Error ? e.message : "Unexpected request error.",
          };
        }
        // Store the result under this model card’s unique ID.
        setResults((old) => ({ ...old, [m.id]: result }));
      }),
    );
    // Clear the timeout and allow the next run.
    clearTimeout(timer);
    if (controller.current === abort) controller.current = null;
    setBusy(false);
  }

  // 07. RESPONSE AND PROMPT ACTIONS
  // Copy the AI response to the clipboard.
  async function copyResponse(id: number, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus((old) => ({ ...old, [id]: "Copied" }));
    } catch {
      setCopyStatus((old) => ({ ...old, [id]: "Copy unavailable" }));
    }
  }

  function clear() {
    setPrompt("");
    setResults({});
    setError("");
    setLastRun(null);
    setCopyStatus({});
  }

  // 08. JSX: RENDER THE PLAYGROUND
  return (
    <div className="sap">
      {/* Header: application name and connection mode */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon" aria-hidden="true">
            ◈
          </div>

          <div>
            <h1>Spring AI<span> Playground</span></h1>
            <p>Test and compare AI model responses</p>
          </div>
        </div>

        <div className="header-actions">
          <span className={"status " + (demo ? "demo" : "live")}>
            <i />
            {demo ? "Demo mode" : "API mode"}
          </span>

          <button
            className="switch-btn"
            disabled={busy}
            role="switch"
            aria-checked={demo}
            onClick={() => setDemo((d) => !d)}
          >
            <span className={"toggle " + (demo ? "on" : "")}>
              <i />
            </span>{" "}Demo
          </button>
        </div>
      </header>

      <main className="workspace">
        {/* Page heading and single/comparison mode selection */}
        <div className="page-intro">
          <div>
            <h2>Model playground</h2>
            <p>Experiment with free API providers and local models.</p>
          </div>

          <div className="segments" aria-label="Testing mode">
            <button
              aria-pressed={mode === "single"}
              className={mode === "single" ? "selected" : ""}
              disabled={busy}
              onClick={() => setMode("single")}
            >
              Single model
            </button>

            <button
              aria-pressed={mode === "compare"}
              className={mode === "compare" ? "selected" : ""}
              disabled={busy}
              onClick={() => setMode("compare")}
            >
              Compare models
            </button>
          </div>
        </div>

        <div className="layout">
          {/* LEFT COLUMN: provider, model and generation settings */}
          <aside className="panel config">
            <div className="panel-title">
              <h3>Configuration</h3>
              <span className="muted small">⚙</span>
            </div>

            <div className="config-body">
              {/* Render one model configuration card per active model. */}
              <section>
                <div className="section-head">
                  <h4>{mode === "single" ? "AI model" : "AI models"}</h4>
                  {mode === "compare" && (
                    <span>{activeModels.length}/4</span>
                  )}
                </div>

                {activeModels.map((m, index) => {
                  const p = providerInfo(m.provider);

                  return (
                    <div className="model-config" key={m.id}>
                      <div className="model-top">
                        <span
                          className="provider-icon"
                          style={{
                            color: p.color,
                            borderColor: p.color + "44",
                          }}
                        >
                          {p.badge}
                        </span>

                        <b>
                          {mode === "single" ? p.name : "Model " + (index + 1)}
                        </b>

                        {/* The two initial comparison cards cannot be removed. */}
                        {mode === "compare" && index >= 2 && (
                          <button
                            className="icon-button"
                            disabled={busy}
                            onClick={() => removeModel(m.id)}
                            aria-label={"Remove model " + (index + 1)}
                          >
                            ×
                          </button>
                        )}
                      </div>

                      {/* Select a provider and reset the model to its first preset. */}
                      <label htmlFor={"provider-" + m.id}>Provider</label>
                      <select
                        id={"provider-" + m.id}
                        value={m.provider}
                        disabled={busy}
                        onChange={(e) => {
                          const id = e.target.value;
                          const presets = providerInfo(id).models;

                          updateModel(m.id, {
                            provider: id,
                            model: presets[0] ?? "",
                            customModel: presets.length === 0,
                          });
                        }}
                      >
                        {PROVIDERS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>

                      {/* Model choices depend on the selected provider. */}
                      <label htmlFor={"model-" + m.id}>Model</label>
                      <select
                        id={"model-" + m.id}
                        value={
                          m.customModel || !p.models.includes(m.model)
                            ? "__custom__"
                            : m.model
                        }
                        disabled={busy}
                        onChange={(e) => {
                          if (e.target.value === "__custom__") {
                            updateModel(m.id, {
                              model: "",
                              customModel: true,
                            });
                          } else {
                            updateModel(m.id, {
                              model: e.target.value,
                              customModel: false,
                            });
                          }
                        }}
                      >
                        {p.models.map((model) => (
                          <option key={model} value={model}>
                            {model}
                          </option>
                        ))}

                        <option value="__custom__">Custom model ID…</option>
                      </select>

                      {/* Allow a custom ID when a model is not in the presets. */}
                      {(m.customModel || !p.models.includes(m.model)) && (
                        <>
                          <label htmlFor={"custom-model-" + m.id}>
                            Custom model ID
                          </label>

                          <input
                            id={"custom-model-" + m.id}
                            value={m.model}
                            disabled={busy}
                            placeholder={p.hint}
                            onChange={(e) =>
                              updateModel(m.id, {
                                model: e.target.value,
                                customModel: true,
                              })
                            }
                          />
                        </>
                      )}

                      {!demo && !["gemini", "groq"].includes(m.provider) && (
                        <p className="hint">
                          This provider requires additional backend integration in the original controller.
                        </p>
                      )}
                    </div>
                  );
                })}

                {mode === "compare" && activeModels.length < 4 && (
                  <button
                    className="add-model"
                    disabled={busy}
                    onClick={addModel}
                  >
                    + Add another model
                  </button>
                )}

                <p className="hint">
                  Presets are not a live model list. Check your provider account for model access and free-tier quota, or enter a custom ID.
                </p>
              </section>

              {/* Generation settings: temperature and maximum tokens. */}
              <section className="section-divider">
                <h4>Generation settings</h4>

                <div className="label-row">
                  <label htmlFor="temperature">Temperature</label>
                  <output>{Number(temperature).toFixed(1)}</output>
                </div>

                <input
                  id="temperature"
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  value={temperature}
                  disabled={busy}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                />

                <div className="range-labels">
                  <span>Focused</span>
                  <span>Creative</span>
                </div>

                <label htmlFor="tokens">Max output tokens</label>
                <input
                  id="tokens"
                  type="number"
                  min="1"
                  max="32768"
                  step="1"
                  value={maxTokens}
                  disabled={busy}
                  onChange={(e) => setMaxTokens(e.target.value)}
                />
              </section>

              {/* Backend endpoint: API mode uses this URL for POST requests. */}
              <section className="section-divider">
                <h4>Backend connection</h4>

                <label htmlFor="endpoint">API endpoint</label>
                <input
                  id="endpoint"
                  type="url"
                  value={endpoint}
                  disabled={busy || demo}
                  onChange={(e) => setEndpoint(e.target.value)}
                />

                <p className="hint">
                  {demo
                    ? "Disable demo mode to send requests to Spring Boot."
                    : "API keys must be stored on your backend. No keys are sent by this UI."}
                </p>
              </section>
            </div>
          </aside>

          {/* RIGHT COLUMN: prompt input and response cards */}
          <div className="main-column">
            <section className="panel prompt-panel">
              <div className="panel-title">
                <h3>Prompt</h3>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={clear}
                >
                  Clear all
                </button>
              </div>

              <div className="prompt-body">
                {/* System prompt specifies the desired behavior of the AI. */}
                <label htmlFor="system">
                  System prompt <span className="muted">(optional)</span>
                </label>
                <textarea
                  id="system"
                  rows={2}
                  value={systemPrompt}
                  disabled={busy}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  placeholder="Give the model instructions..."
                />

                {/* The user prompt is the question or task sent to the model. */}
                <label htmlFor="prompt">User prompt</label>
                <textarea
                  id="prompt"
                  rows={5}
                  value={prompt}
                  disabled={busy}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask anything..."
                  onKeyDown={(e) => {
                    // Ctrl+Enter (or Cmd+Enter on macOS) runs the prompt.
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                      e.preventDefault();
                      execute();
                    }
                  }}
                />

                {/* Clicking a sample replaces the prompt text. */}
                <div className="example-row">
                  <span>Try:</span>
                  {["Spring Boot", "JWT vs sessions", "Java coding"].map(
                    (label, i) => (
                      <button
                        key={label}
                        disabled={busy}
                        className="chip"
                        onClick={() => setPrompt(EXAMPLES[i])}
                      >
                        {label}
                      </button>
                    ),
                  )}
                </div>

                {error && (
                  <div className="error-box" role="alert">
                    {error}
                  </div>
                )}

                <div className="prompt-footer">
                  <span className="muted small">
                    {prompt.length} characters <span className="shortcut">· Ctrl + Enter</span>
                  </span>

                  {busy ? (
                    <button
                      className="secondary"
                      onClick={() => controller.current?.abort()}
                    >
                      Cancel requests
                    </button>
                  ) : (
                    <button className="primary" onClick={execute}>
                      <span aria-hidden="true">▶</span>{" "}
                      {mode === "compare" ? "Compare models" : "Run prompt"}
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Response header and last execution time */}
            <div className="results-head">
              <h3>Model responses</h3>
              <span className="muted small">
                {lastRun ? "Last run " + lastRun : "Ready to run"}
              </span>
            </div>

            {/* Each active model has an independent response card. */}
            <div
              className={"response-grid " + (mode === "compare" ? "compare-grid" : "")}
              aria-live="polite"
            >
              {activeModels.map((m) => {
                const p = providerInfo(m.provider);
                const r = results[m.id];
                const succeeded = r?.status === "success";

                return (
                  <section className="panel response-panel" key={m.id}>
                    <div className="panel-title response-title">
                      <div className="response-model">
                        <span
                          className="provider-icon"
                          style={{
                            color: p.color,
                            borderColor: p.color + "44",
                          }}
                        >
                          {p.badge}
                        </span>

                        <div>
                          <h3>{p.name}</h3>
                          <p>{m.model || "No model selected"}</p>
                        </div>
                      </div>

                      {/* Status badge: idle, loading, success or failure. */}
                      <span className={"response-status " + (r?.status || "idle")}>
                        {r?.status === "success"
                          ? r.demo
                            ? "Simulated"
                            : "Completed"
                          : r?.status === "loading"
                            ? "Running"
                            : r?.status === "error"
                              ? "Failed"
                              : "Idle"}
                      </span>
                    </div>

                    {/* Display feedback according to the result status. */}
                    <div className="response-body">
                      {r?.status === "loading" ? (
                        <div className="empty">
                          <span className="spinner" />
                          <b>Generating response</b>
                          <p>Waiting for {p.name}...</p>
                        </div>
                      ) : r?.status === "error" ? (
                        <div className="error-box" role="alert">
                          {r.message}
                        </div>
                      ) : succeeded ? (
                        <div className="response-text">{r.response}</div>
                      ) : (
                        <div className="empty">
                          <span className="empty-icon">✦</span>
                          <b>No response yet</b>
                          <p>Run a prompt to see the result here.</p>
                        </div>
                      )}
                    </div>

                    {/* Copy action is shown only when generation succeeds. */}
                    {succeeded && (
                      <div className="response-actions">
                        <button
                          className="text-button"
                          onClick={() => copyResponse(m.id, r?.response ?? "")}
                        >
                          {copyStatus[m.id] || "Copy response"}
                        </button>
                      </div>
                    )}

                    {/* Usage metrics: null values appear as an em dash. */}
                    <div className="metrics">
                      <div>
                        <span>Response time</span>
                        <strong>{formatTime(r?.duration)}</strong>
                      </div>

                      <div>
                        <span>Input tokens</span>
                        <strong>{r?.inputTokens ?? "—"}</strong>
                      </div>

                      <div>
                        <span>Output tokens</span>
                        <strong>{r?.outputTokens ?? "—"}</strong>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>

            <p className="bottom-note">
              {demo
                ? "Demo results are simulated. No API calls or model tokens are used."
                : "Latency is measured in the browser. Token counts appear only when returned by the backend. Provider limits may apply."}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
