export interface Env {
  GEMINI_API_KEY: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  ALLOWED_ORIGIN?: string;
}

interface ChildInput {
  id: string;
  name: string;
}

interface CategoryInput {
  id: string;
  name: string;
  bucket?: string;
  unit_type?: string;
}

interface AnalyzeRequestBody {
  mode: 'receipt' | 'statement';
  fileBase64?: string;
  textContent?: string;
  mimeType: string;
  children: ChildInput[];
  categories: CategoryInput[];
}

interface GeminiModelInfo {
  name: string;
  supportedGenerationMethods?: string[];
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL_FILTER_REGEX = /gemini-(\d+)(?:\.(\d+))?-(flash|pro)/i;
const EXCLUDED_MODEL_REGEX = /(omni|live|tts|image|audio|embedding|exp)/i;
const REQUEST_TIMEOUT_MS = 35_000;

let cachedModels: string[] = [];
let cachedModelsAt = 0;
let lastWorkingModel: string | null = null;
const MODEL_CACHE_TTL_MS = 10 * 60 * 1000;

function getAllowedOrigins(env: Env): string[] {
  const origins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
  if (env.ALLOWED_ORIGIN) {
    for (const part of env.ALLOWED_ORIGIN.split(',')) {
      const trimmed = part.trim();
      if (trimmed) origins.push(trimmed);
    }
  }
  return origins;
}

function buildCorsHeaders(request: Request, env: Env): HeadersInit {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = getAllowedOrigins(env);
  const allowOrigin = allowed.includes(origin) ? origin : allowed[allowed.length - 1];

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: HeadersInit
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
    },
  });
}

async function verifySupabaseUser(
  authHeader: string | null,
  env: Env
): Promise<{ valid: boolean; userId?: string; reason?: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false, reason: 'missing_bearer_token' };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { valid: false, reason: 'empty_token' };
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    console.error('Missing SUPABASE_URL or SUPABASE_ANON_KEY secret in Worker');
    return { valid: false, reason: 'worker_secrets_missing' };
  }

  const supabaseBaseUrl = env.SUPABASE_URL
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/$/, '');

  try {
    const res = await fetch(`${supabaseBaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: env.SUPABASE_ANON_KEY.trim(),
      },
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.warn(`Supabase auth check failed (${res.status}): ${errBody}`);
      return { valid: false, reason: `supabase_auth_${res.status}` };
    }

    const user = (await res.json()) as { id?: string };
    return { valid: Boolean(user?.id), userId: user?.id };
  } catch (err) {
    console.error('Supabase auth verification failed', err);
    return { valid: false, reason: 'supabase_fetch_error' };
  }
}

function parseModelScore(modelId: string): {
  major: number;
  minor: number;
  isStable: number;
  tierScore: number;
} {
  const match = modelId.match(MODEL_FILTER_REGEX);
  const major = match ? Number(match[1]) : 0;
  const minor = match && match[2] ? Number(match[2]) : 0;
  const lower = modelId.toLowerCase();

  // Stabile Releases vor preview
  const isStable = lower.includes('preview') ? 0 : 1;

  // Standard-Flash > Flash-Lite > Pro (für schnelle Vision-/JSON-Extraktion)
  let tierScore = 0;
  if (lower.includes('-flash-lite')) {
    tierScore = 2;
  } else if (lower.includes('-flash')) {
    tierScore = 3;
  } else if (lower.includes('-pro')) {
    tierScore = 1;
  }

  return { major, minor, isStable, tierScore };
}

async function discoverGeminiModels(apiKey: string): Promise<string[]> {
  const now = Date.now();
  if (cachedModels.length > 0 && now - cachedModelsAt < MODEL_CACHE_TTL_MS) {
    return prioritizeLastWorking(cachedModels);
  }

  const res = await fetch(`${GEMINI_API_BASE}/models?key=${encodeURIComponent(apiKey)}`);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Model discovery failed (${res.status}): ${errText}`);
  }

  const payload = (await res.json()) as { models?: GeminiModelInfo[] };
  const candidates = (payload.models ?? [])
    .filter((m) => {
      const supportsGenerate = m.supportedGenerationMethods?.includes('generateContent');
      const shortName = m.name.replace(/^models\//, '');
      return (
        supportsGenerate &&
        MODEL_FILTER_REGEX.test(shortName) &&
        !EXCLUDED_MODEL_REGEX.test(shortName)
      );
    })
    .map((m) => m.name.replace(/^models\//, ''));

  candidates.sort((a, b) => {
    const sa = parseModelScore(a);
    const sb = parseModelScore(b);
    if (sb.major !== sa.major) return sb.major - sa.major;
    if (sb.minor !== sa.minor) return sb.minor - sa.minor;
    if (sb.isStable !== sa.isStable) return sb.isStable - sa.isStable;
    if (sb.tierScore !== sa.tierScore) return sb.tierScore - sa.tierScore;
    return a.localeCompare(b);
  });

  if (candidates.length === 0) {
    throw new Error('No compatible Gemini generateContent models found.');
  }

  cachedModels = candidates;
  cachedModelsAt = now;
  return prioritizeLastWorking(candidates);
}

function prioritizeLastWorking(models: string[]): string[] {
  if (!lastWorkingModel || !models.includes(lastWorkingModel)) {
    return models;
  }
  return [lastWorkingModel, ...models.filter((m) => m !== lastWorkingModel)];
}

function getThinkingConfig(modelId: string): Record<string, unknown> | undefined {
  const match = modelId.match(/gemini-(\d+)/i);
  const major = match ? Number(match[1]) : 0;
  if (major >= 3) {
    return { thinkingLevel: 'minimal' };
  }
  if (major === 2 && modelId.includes('2.5')) {
    return { thinkingBudget: 0 };
  }
  return undefined;
}

function buildReceiptSchema() {
  return {
    type: 'OBJECT',
    properties: {
      date: {
        type: 'STRING',
        description: 'Belegdatum im Format YYYY-MM-DD',
      },
      amount: {
        type: 'NUMBER',
        description: 'Gesamtbetrag in EUR als positive Dezimalzahl',
      },
      note: {
        type: 'STRING',
        description: 'Kurze Beschreibung / Händler / Artikel auf Deutsch',
      },
      suggested_child_id: {
        type: 'STRING',
        description: 'Passende child_id aus der Liste oder leerer String falls unklar',
      },
      suggested_category_id: {
        type: 'STRING',
        description: 'Passende category_id aus der Liste oder leerer String falls unklar',
      },
      confidence: {
        type: 'NUMBER',
        description: 'Konfidenz zwischen 0.0 und 1.0',
      },
    },
    required: [
      'date',
      'amount',
      'note',
      'suggested_child_id',
      'suggested_category_id',
      'confidence',
    ],
  };
}

function buildStatementSchema() {
  return {
    type: 'OBJECT',
    properties: {
      items: {
        type: 'ARRAY',
        description: 'Liste aller erkannten Kinder-Unterstützungsbuchungen',
        items: {
          type: 'OBJECT',
          properties: {
            date: {
              type: 'STRING',
              description: 'Buchungsdatum im Format YYYY-MM-DD',
            },
            amount: {
              type: 'NUMBER',
              description: 'Positiver Betrag in EUR',
            },
            note: {
              type: 'STRING',
              description: 'Kurzer Verwendungszweck / Beschreibung auf Deutsch',
            },
            suggested_child_id: {
              type: 'STRING',
              description: 'Passende child_id aus der Liste oder leerer String',
            },
            suggested_category_id: {
              type: 'STRING',
              description: 'Passende category_id aus der Liste',
            },
            split_both: {
              type: 'BOOLEAN',
              description: 'true wenn die Ausgabe beide Kinder betrifft (50/50 Split)',
            },
            source: {
              type: 'STRING',
              enum: ['eltern', 'oma_familie', 'sachwert'],
              description: 'Quelle der Zahlung',
            },
            direction: {
              type: 'STRING',
              enum: ['zahlung', 'gutschrift'],
              description:
                "Ob es sich um eine Zahlung/Belastung/Abbuchung ('zahlung') oder eine Gutschrift/Eingang ('gutschrift') handelt",
            },
          },
          required: [
            'date',
            'amount',
            'note',
            'suggested_child_id',
            'suggested_category_id',
            'split_both',
            'source',
            'direction',
          ],
        },
      },
    },
    required: ['items'],
  };
}

function buildPrompt(body: AnalyzeRequestBody): string {
  const childrenList = body.children
    .map((c) => `- id: "${c.id}", name: "${c.name}"`)
    .join('\n');
  const categoriesList = body.categories
    .map((c) => `- id: "${c.id}", name: "${c.name}", bucket: "${c.bucket ?? 'alltag'}"`)
    .join('\n');

  const today = new Date().toISOString().slice(0, 10);

  if (body.mode === 'receipt') {
    return `Analysiere diesen Kassenbon / Beleg für die Familien-App FairFamily.
Heutiges Datum (als Fallback falls kein Datum lesbar): ${today}.

Verfügbare Kinder:
${childrenList || '(keine Kinder hinterlegt)'}

Verfügbare Kategorien:
${categoriesList}

Aufgabe:
Extrahiere Datum (YYYY-MM-DD), Gesamtbetrag in EUR (positive Zahl), eine prägnante Notiz (Händler + ggf. Artikel), und ordne falls erkennbar die passende child_id und category_id zu.`;
  }

  return `Analysiere diesen Kontoauszug für die Familien-App FairFamily.
Heutiges Datum: ${today}.

Verfügbare Kinder:
${childrenList || '(keine Kinder hinterlegt)'}

Verfügbare Kategorien:
${categoriesList}

Aufgabe:
Identifiziere ALLE Buchungen, die finanzielle Unterstützung für die Kinder darstellen (z. B. Taschengeld, Überweisungen mit Kindernamen, Studiengebühren, Bahn/Ticket, Friseur, Freizeit/Urlaub für Kinder, Zuschüsse von Oma/Großeltern).
IGNORIERE reguläre allgemeine Haushaltsausgaben (z. B. Supermarkt-Wocheneinkauf, Miete, Strom, Gehalt, Versicherungen ohne Kinderbezug).
Gib für jeden relevanten Eintrag Datum (YYYY-MM-DD), positiven Betrag in EUR, eine saubere Notiz, suggested_child_id, suggested_category_id, split_both (true falls offensichtlich für beide Kinder), source ('eltern', 'oma_familie', 'sachwert') und direction ('zahlung' bei Abbuchung/Belastung/Soll/Minusbetrag, 'gutschrift' bei Eingang/Haben/Plusbetrag) zurück.`;
}

async function callGeminiWithModel(
  apiKey: string,
  modelId: string,
  body: AnalyzeRequestBody,
  useThinkingConfig: boolean
): Promise<Response> {
  const parts: Array<Record<string, unknown>> = [{ text: buildPrompt(body) }];

  if (body.fileBase64) {
    parts.push({
      inlineData: {
        mimeType: body.mimeType,
        data: body.fileBase64,
      },
    });
  } else if (body.textContent) {
    parts.push({
      text: `\n--- DATEIINHALT (${body.mimeType}) ---\n${body.textContent}`,
    });
  }

  const generationConfig: Record<string, unknown> = {
    temperature: 0.1,
    responseMimeType: 'application/json',
    responseSchema:
      body.mode === 'receipt' ? buildReceiptSchema() : buildStatementSchema(),
  };

  if (useThinkingConfig) {
    const thinking = getThinkingConfig(modelId);
    if (thinking) {
      generationConfig.thinkingConfig = thinking;
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(
      `${GEMINI_API_BASE}/models/${modelId}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig,
        }),
        signal: controller.signal,
      }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

async function analyzeWithFailover(
  apiKey: string,
  body: AnalyzeRequestBody
): Promise<{ result: unknown; model: string }> {
  const models = await discoverGeminiModels(apiKey);
  let lastError = 'Unbekannter Gemini-Fehler';

  for (const modelId of models) {
    try {
      let res = await callGeminiWithModel(apiKey, modelId, body, true);

      // Bei HTTP 400 einmal sauber ohne thinkingConfig wiederholen
      if (res.status === 400) {
        res = await callGeminiWithModel(apiKey, modelId, body, false);
      }

      if (res.status === 404 || res.status === 429 || res.status === 503) {
        lastError = `Model ${modelId} returned HTTP ${res.status}`;
        console.warn(lastError);
        continue;
      }

      if (!res.ok) {
        const text = await res.text();
        lastError = `Model ${modelId} failed (${res.status}): ${text}`;
        console.error(lastError);
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };

      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        lastError = `Model ${modelId} returned empty response`;
        continue;
      }

      const parsed = JSON.parse(rawText);
      lastWorkingModel = modelId;
      return { result: parsed, model: modelId };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      lastError = isAbort
        ? `Model ${modelId} timed out after ${REQUEST_TIMEOUT_MS}ms`
        : `Model ${modelId} error: ${err instanceof Error ? err.message : String(err)}`;
      console.warn(lastError);
    }
  }

  throw new Error(lastError);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health' && request.method === 'GET') {
      return jsonResponse({ status: 'ok' }, 200, corsHeaders);
    }

    if (url.pathname !== '/analyze' || request.method !== 'POST') {
      return jsonResponse({ error: 'Not Found' }, 404, corsHeaders);
    }

    // Auth-Check gegen Supabase
    const auth = await verifySupabaseUser(request.headers.get('Authorization'), env);
    if (!auth.valid) {
      return jsonResponse({ error: `Unauthorized (${auth.reason ?? 'unknown'})` }, 401, corsHeaders);
    }

    if (!env.GEMINI_API_KEY) {
      return jsonResponse(
        { error: 'GEMINI_API_KEY is not configured in Worker secrets' },
        500,
        corsHeaders
      );
    }

    try {
      const body = (await request.json()) as AnalyzeRequestBody;
      if (
        !body ||
        (body.mode !== 'receipt' && body.mode !== 'statement') ||
        (!body.fileBase64 && !body.textContent)
      ) {
        return jsonResponse({ error: 'Invalid request payload' }, 400, corsHeaders);
      }

      const { result, model } = await analyzeWithFailover(env.GEMINI_API_KEY, body);
      return jsonResponse({ ...((typeof result === 'object' && result !== null) ? result : { data: result }), _model: model }, 200, corsHeaders);
    } catch (err) {
      console.error('Analyze error', err);
      return jsonResponse(
        {
          error: err instanceof Error ? err.message : 'Analyse fehlgeschlagen',
        },
        502,
        corsHeaders
      );
    }
  },
};
