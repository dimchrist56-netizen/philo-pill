/**
 * NSAI HTTP Client
 *
 * Frontend client for calling NSAI API endpoints.
 * All NSAI analysis calls from the browser should go through here.
 */

/**
 * NSAI HTTP Client
 *
 * Frontend client for calling NSAI API endpoints.
 * All NSAI analysis calls from the browser should go through here.
 */

// Define types locally to avoid missing module imports
interface NsaiAnalyzeRequest {
  text: string;
  userId?: string;
  intent?: string;
}

interface NsaiAnalyzeResponse {
  analysis: any;
  summary: any;
  intent: string;
}

interface NsaiFlameScoreRequest {
  userId: string;
  reflectionId: string;
  text: string;
}

interface NsaiFlameScoreResponse {
  axisScores: {
    LOGIC: number;
    WONDER: number;
    CRITIQUE: number;
    EMPATHY: number;
  };
  summary: string;
  skillTag: string;
}

import { nsaiConfig } from '../config.js';

/**
 * Handle API response and errors
 */
async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let errorData: any = null;
    try {
      errorData = await response.json().catch(() => null);
    } catch {
      // Ignore JSON parse errors
    }

    const errorMessage = errorData?.error?.message ||
                        errorData?.message ||
                        `NSAI request failed with status ${response.status}`;

    const error = new Error(errorMessage);
    (error as any).status = response.status;
    (error as any).code = errorData?.error?.code;
    throw error;
  }

  return response.json() as Promise<T>;
}

/**
 * Call NSAI analyze endpoint
 */
export async function nsaiAnalyze(req: NsaiAnalyzeRequest): Promise<NsaiAnalyzeResponse> {
  const response = await fetch(`${nsaiConfig.apiBaseUrl}/nsai/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(req),
  });

  return handleResponse<NsaiAnalyzeResponse>(response);
}

/**
 * Call NSAI flame score endpoint
 */
export async function nsaiFlameScore(req: NsaiFlameScoreRequest): Promise<NsaiFlameScoreResponse> {
  const response = await fetch(`${nsaiConfig.apiBaseUrl}/nsai/flame-score`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(req),
  });

  return handleResponse<NsaiFlameScoreResponse>(response);
}
