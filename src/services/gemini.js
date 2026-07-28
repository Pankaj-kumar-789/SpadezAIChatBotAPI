import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const embeddingModel = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2';
const chatModel = process.env.GEMINI_CHAT_MODEL || 'gemini-3.6-flash';

/**
 * Helper to retry promises with exponential backoff
 */
async function withRetry(fn, retries = 3, delay = 1000) {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i === retries - 1) throw error;
      console.warn(`API call failed, retrying in ${delay}ms... (Attempt ${i + 1} of ${retries})`);
      await new Promise(res => setTimeout(res, delay));
      delay *= 2; // Exponential backoff
    }
  }
}

/**
 * Create a vector embedding for a text chunk.
 */
export async function createEmbedding(text) {
  const model = genAI.getGenerativeModel({ model: embeddingModel });
  const result = await withRetry(() => model.embedContent(text));
  return result.embedding.values;
}

/**
 * Create embeddings for multiple text chunks in one request.
 */
export async function createEmbeddings(texts) {
  const model = genAI.getGenerativeModel({ model: embeddingModel });
  const results = await Promise.all(
    texts.map(text => withRetry(() => model.embedContent(text)))
  );
  return results.map(res => res.embedding.values);
}

/**
 * Generate a chat completion using retrieved context.
 */
export async function generateAnswer(question, contextChunks) {
  const context = contextChunks
    .map((chunk, i) => `[${i + 1}] ${chunk.text}`)
    .join('\n\n');

  const systemPrompt = `You are a helpful assistant that answers questions using only the provided context.
If the answer is not in the context, say you don't have enough information — do not invent facts.
Cite relevant context snippets when helpful.`;

  const userPrompt = `Context:
${context || 'No relevant context found.'}

Question: ${question}`;

  const model = genAI.getGenerativeModel({
    model: chatModel,
    systemInstruction: systemPrompt,
  });

  const response = await withRetry(() => model.generateContent({
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: 0.3,
    },
  }));

  return response.response.text();
}
