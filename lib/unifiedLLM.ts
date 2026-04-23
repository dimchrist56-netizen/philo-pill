// src/lib/ai/unifiedLLM.ts
// Unified LLM client with strict fallback order:
// OpenRouter (free) → Groq → OpenRouter (free backup) → OpenAI (last resort)

import OpenAI from 'openai';

type LLMProvider = 'openrouter' | 'groq' | 'openai';

interface LLMResponse {
  content: string;
  provider: LLMProvider;
  model: string;
  tokensUsed?: number;
}

interface LLMRequest {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  preferredProvider?: LLMProvider; // optional override
}

interface FallbackProvider {
  provider: LLMProvider;
  model: string;
}

// Free models on OpenRouter (no credits required)
const OPENROUTER_FREE_MODELS = [
  'meta-llama/llama-4-scout-17b-16e-instruct:free',
  'qwen/qwen2.5-vl-32b-instruct:free',
  'mistralai/mistral-small-3.1-24b-instruct:free',
  'meta-llama/llama-3.2-3b-instruct:free',
  'google/gemma-3-1b-it:free',
];

export class UnifiedLLM {
  private openrouter: OpenAI;
  private openai: OpenAI | null;

  constructor() {
    this.openrouter = new OpenAI({
      apiKey: process.env.OPENROUTER_API_KEY!,
      baseURL: 'https://openrouter.ai/api/v1',
    });

    if (process.env.OPENAI_API_KEY) {
      this.openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    }
  }

  private async retryWithBackoff<T>(
    fn: () => Promise<T>,
    provider: string,
    model: string
  ): Promise<T> {
    const maxRetries = 3;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error: any) {
        lastError = error;
        
        // Check if it's a retryable error (429, 503, 504)
        const status = error?.status || error?.response?.status;
        const isRetryable = [429, 503, 504].includes(status);
        
        if (!isRetryable || attempt === maxRetries - 1) {
          throw error;
        }

        // Exponential backoff: 1s, 2s, 4s
        const delayMs = Math.pow(2, attempt) * 1000;
        console.warn(`Provider ${provider} (${model}) retryable error, retrying in ${delayMs}ms (attempt ${attempt + 1}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }

    throw lastError;
  }

  private async callOpenRouter(model: string, request: LLMRequest): Promise<LLMResponse> {
    const completion = await this.retryWithBackoff(
      () => this.openrouter.chat.completions.create({
        model,
        messages: request.messages,
        max_tokens: request.maxTokens || 1024,
        temperature: request.temperature || 0.7,
      }),
      'openrouter',
      model
    ) as any;

    return {
      content: completion.choices[0]?.message?.content || '',
      provider: 'openrouter',
      model: completion.model,
      tokensUsed: completion.usage?.total_tokens,
    };
  }

  private async callOpenAI(model: string, request: LLMRequest): Promise<LLMResponse> {
    if (!this.openai) {
      throw new Error('OpenAI API key missing');
    }

    const completion = await this.retryWithBackoff(
      () => this.openai.chat.completions.create({
        model,
        messages: request.messages,
        max_tokens: request.maxTokens || 1024,
        temperature: request.temperature || 0.7,
      }),
      'openai',
      model
    ) as any;

    return {
      content: completion.choices[0]?.message?.content || '',
      provider: 'openai',
      model: completion.model,
      tokensUsed: completion.usage?.total_tokens,
    };
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    // Fallback order: OpenRouter free models first, then paid providers
    const fallbackOrder: FallbackProvider[] = [
      { provider: 'openrouter', model: OPENROUTER_FREE_MODELS[0] },
      { provider: 'openrouter', model: OPENROUTER_FREE_MODELS[1] },
      { provider: 'openrouter', model: OPENROUTER_FREE_MODELS[2] },
      { provider: 'openrouter', model: OPENROUTER_FREE_MODELS[3] },
      { provider: 'openrouter', model: OPENROUTER_FREE_MODELS[4] },
      { provider: 'openai', model: 'gpt-4o-mini' } // Last resort (paid)
    ];

    // If preferred provider is specified, try it first
    const providersToTry = request.preferredProvider
      ? [
          { provider: request.preferredProvider, model: request.model || fallbackOrder[0].model },
          ...fallbackOrder
        ]
      : fallbackOrder;

    let lastError: Error | null = null;
    let attemptedProviders: string[] = [];

    for (const { provider, model } of providersToTry) {
      try {
        attemptedProviders.push(`${provider}(${model})`);
        
        let response: LLMResponse;
        
        switch (provider) {
          case 'openrouter':
            response = await this.callOpenRouter(model, request);
            break;
          case 'openai':
            response = await this.callOpenAI(model, request);
            break;
          default:
            throw new Error(`Unknown provider: ${provider}`);
        }

        return response;

      } catch (error: any) {
        lastError = error;
        console.warn(`LLM provider ${provider} (${model}) failed:`, error.message);
      }
    }

    throw new Error(
      `All LLM providers failed. Tried: ${attemptedProviders.join(', ')}. ` +
      `Last error: ${lastError?.message || 'Unknown error'}`
    );
  }
}

// Singleton instance
export const llm = new UnifiedLLM();
