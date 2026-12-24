package com.example.spring_ai_playground;

import org.springframework.ai.retry.TransientAiException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.api.OpenAiApi;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;

@RestController
@RequestMapping("/api/ai")
@CrossOrigin(origins = "http://localhost:5173")
public class AiController {

    @Value("${ai.gemini.api-key:}")
    private String geminiKey;

    @Value("${ai.groq.api-key:}")
    private String groqKey;

    @PostMapping("/chat")
    public ChatResult chat(@RequestBody ChatRequest request) {

        String apiKey;
        String baseUrl;
        String path;

        // 1. Select AI provider

        if (request.provider() == null
                || request.model() == null
                || request.model().isBlank()
                || request.prompt() == null
                || request.prompt().isBlank()) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Provider, model and prompt are required"
            );
        }

        switch (request.provider()) {

            case "gemini" -> {
                apiKey = geminiKey;
                baseUrl = "https://generativelanguage.googleapis.com";
                path = "/v1beta/openai/chat/completions";
            }

            case "groq" -> {
                apiKey = groqKey;
                baseUrl = "https://api.groq.com";
                path = "/openai/v1/chat/completions";
            }

            default -> throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Unsupported AI provider"
            );
        }

        if (apiKey.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "API key is missing"
            );
        }

        // 2. Configure API connection

        OpenAiApi openAiApi = OpenAiApi.builder()
                .baseUrl(baseUrl)
                .apiKey(apiKey)
                .completionsPath(path)
                .build();

        // 3. Configure model settings

        OpenAiChatOptions options = OpenAiChatOptions.builder()
                .model(request.model())
                .temperature(request.temperature())
                .maxTokens(request.maxTokens())
                .build();

        // 4. Create Spring AI chat model

        OpenAiChatModel chatModel = OpenAiChatModel.builder()
                .openAiApi(openAiApi)
                .defaultOptions(options)
                .build();

        // 5. Create messages

        List<Message> messages = new ArrayList<>();

        if (request.systemPrompt() != null
                && !request.systemPrompt().isBlank()) {

            messages.add(
                    new SystemMessage(request.systemPrompt())
            );
        }

        messages.add(new UserMessage(request.prompt()));

        // 6. Send prompt to AI model

        ChatResponse response;

        try {

            response = chatModel.call(
                    new Prompt(messages)
            );

        } catch (TransientAiException e) {

            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "AI provider is temporarily unavailable. Please try again later."
            );
        }

        // 7. Extract response and token usage

        if (response.getResult() == null
                || response.getResult().getOutput().getText() == null) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "No text returned by AI model"
            );
        }

        String answer = response.getResult()
                .getOutput()
                .getText();

        var usage = response.getMetadata().getUsage();

        // 8. Return response to React

        return new ChatResult(
                answer,
                usage == null ? null : usage.getPromptTokens(),
                usage == null ? null : usage.getCompletionTokens()
        );
    }

    // Request DTO

    public record ChatRequest(
            String provider,
            String model,
            String systemPrompt,
            String prompt,
            Double temperature,
            Integer maxTokens
    ) {}

    // Response DTO

    public record ChatResult(
            String response,
            Integer inputTokens,
            Integer outputTokens
    ) {}
}