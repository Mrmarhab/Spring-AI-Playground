# Spring AI Model Playground

A full-stack AI playground for testing and comparing large language models through a single web interface. Built with Spring Boot, Spring AI, React and TypeScript, the project allows developers to experiment with prompts, model settings, response times and token usage without writing a separate API client for every model.

## Features

- Select an AI provider and a model from provider-specific dropdowns.
- Enter a custom model ID when a model is not listed.
- Test a single model or compare up to four models with the same prompt.
- Configure system prompts, temperature and maximum output tokens.
- View AI responses, browser-measured response time and provider-reported token usage.
- Copy responses to the clipboard.
- Cancel requests and display loading or error states.
- Use demo mode to explore the UI without contacting an AI provider.
- Switch to API mode to send real requests through Spring Boot.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, CSS |
| Backend | Java 21, Spring Boot 3.5.x, Spring AI 1.1.8 |
| Build tools | Maven, npm |
| Communication | REST API, JSON, Fetch API |
| AI integration | OpenAI-compatible chat APIs |
| Monitoring | Spring Boot Actuator |

## Supported Providers

| Provider | Example model ID | Backend integration |
| --- | --- | --- |
| Google Gemini | `gemini-3.5-flash-lite` | Included |
| Groq | `openai/gpt-oss-20b` | Included |
| OpenRouter | `openrouter/free` | Planned |
| Hugging Face | Custom model ID | Planned |
| Ollama | `llama3.2` | Planned |

Model presets are not a live list of account-authorized models. Availability, free-tier access and quotas depend on each provider and account. The model IDs shown are examples for testing; replace them when necessary.

## Architecture

```mermaid
flowchart LR
    A["React + TypeScript"] -->|"POST /api/ai/chat"| B["Spring Boot REST Controller"]
    B --> C["Spring AI ChatModel"]
    C --> D["Google Gemini"]
    C --> E["Groq"]
    D --> C
    E --> C
    C --> B
    B -->|"JSON response"| A
```

Provider API keys stay on the backend. The frontend sends only the selected provider, model, prompt and generation options.

## Project Structure

The following layout assumes both applications are stored in a single repository:

```text
spring-ai-model-playground/
├── frontend/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── App.css
│   │   ├── index.css
│   │   └── main.tsx
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── backend/
│   ├── src/main/
│   │   ├── java/
│   │   │   └── com/example/spring_ai_playground/
│   │   │       ├── SpringAiPlaygroundApplication.java
│   │   │       └── AiController.java
│   │   └── resources/
│   │       └── application.properties
│   ├── pom.xml
│   └── mvnw.cmd
├── .gitignore
└── README.md
```

Adjust the commands below if your folder names or Java package structure differ.

## Getting Started

### Prerequisites

- JDK 21
- Node.js and npm compatible with your Vite version
- Maven or the Maven wrapper included in the backend project
- An API key for at least one supported provider

API keys can be created at:

- [Google AI Studio](https://aistudio.google.com/apikey)
- [Groq Console](https://console.groq.com/keys)

### 1. Clone the Repository

Copy the repository's HTTPS URL from GitHub and run:

```bash
git clone <your-repository-url>
cd spring-ai-model-playground
```

Replace the directory name if your repository has a different name.

### 2. Add Your Own API Keys

The repository does not include real API keys. To use the playground, create your own key for Gemini or Groq using the links in the prerequisites section.

1. Open `backend/src/main/resources/application.properties` (create it if it is missing).
2. Paste your own key into the corresponding property.
3. Save the file and start the backend.

```properties
spring.application.name=spring-ai-playground

server.port=8080
server.address=127.0.0.1

# Paste your own API keys here (local testing only)
ai.gemini.api-key=YOUR_GEMINI_API_KEY
ai.groq.api-key=YOUR_GROQ_API_KEY

management.endpoints.web.exposure.include=health,info
```

Replace the placeholders with your actual keys. You only need a key for the provider you want to test; leave the unused provider's value empty.

No environment variable setup is required for this local testing configuration.

**Important:** Never commit or push a real API key to GitHub. Keep your local credentials private. If `application.properties` is already tracked, restore the placeholder values before committing, or use an ignored local configuration file instead. If a key has already been exposed in a commit, revoke and regenerate it.

### 3. Run the Backend

From the repository root, open a terminal:

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

On macOS or Linux, use `./mvnw spring-boot:run` if the wrapper is present.

The backend is available at:

```text
http://localhost:8080
```

To check the server, open `http://localhost:8080/actuator/health`.

### 4. Run the Frontend

In a separate terminal at the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL displayed by Vite, normally:

```text
http://localhost:5173
```

The default REST endpoint in the frontend is `http://localhost:8080/api/ai/chat`. If Vite runs on a different port, update the backend's allowed CORS origin to match.

### 5. Use the Playground

1. Disable Demo mode to enable real API requests.
2. Select Gemini or Groq and an accessible model.
3. Enter a system prompt and a user prompt.
4. Adjust generation settings.
5. Click **Run prompt**, or select **Compare models** to run multiple requests.
6. Review the responses, time and token usage.

Demo mode displays simulated text and does not call an AI provider.

## REST API

### Generate an AI Response

```http
POST /api/ai/chat
Content-Type: application/json
```

Example request:

```json
{
  "provider": "gemini",
  "model": "gemini-3.5-flash-lite",
  "systemPrompt": "You are a helpful Java programming tutor.",
  "prompt": "Explain dependency injection in Spring Boot with an example.",
  "temperature": 0.7,
  "maxTokens": 1024
}
```

Example response (illustrative, not a live API result):

```json
{
  "response": "Dependency injection is a design pattern where dependencies are supplied to an object rather than created by that object.",
  "inputTokens": 32,
  "outputTokens": 58
}
```

Input and output token counts may be absent or null when the AI provider does not return usage information. Response time is measured by the browser and is not a direct measurement of model-only inference time.

## Troubleshooting

| Problem | Solution |
| --- | --- |
| Simulated output | Turn off Demo mode. |
| Failed to fetch | Ensure Spring Boot is running, verify the URL and check CORS. |
| 401 or 403 | Check the API key and provider permissions. |
| 404 model not found | Select a model currently accessible to the API key. |
| 429 rate limit | Wait before retrying; check provider quota. |
| 503 unavailable | Try again later or select another accessible model. |
| Unexpected token limit error | Use settings supported by the selected model. |

## Development Checks

Frontend:

```bash
npm run build
npm run lint
```

Backend (PowerShell):

```powershell
.\mvnw.cmd clean test
```

Run these commands inside the respective application folders. The playground is intended for local development and learning; end-to-end model access must be verified with your own API keys.

## Security and Local Development

- Keep API keys in the backend; never expose them in the React application.
- Exclude any local configuration file containing credentials from Git.
- Do not expose the unauthenticated local playground publicly.
- Real provider calls may consume quota or incur charges if billing is enabled. Check your provider account before making requests.
- Do not submit confidential or sensitive information to external model providers.

## Roadmap

- [ ] Add OpenRouter, Hugging Face and Ollama backend integrations.
- [ ] Load available chat models dynamically from provider APIs.
- [ ] Add streaming AI responses.
- [ ] Add chat history and conversation memory.
- [ ] Add benchmark history and response comparison tools.
- [ ] Improve provider-specific error handling and request validation.
- [ ] Add automated backend and frontend integration tests.
- [ ] Explore Spring AI structured outputs, RAG, tool calling and MCP.

## Project Purpose

This project is a hands-on learning application for exploring AI integration with the Spring ecosystem, REST API development and modern TypeScript frontend design.

## Author

Developed by **Arhab** as a Spring AI learning project.
