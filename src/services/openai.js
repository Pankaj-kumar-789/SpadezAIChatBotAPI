import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const embeddingModel = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
const chatModel = process.env.CHAT_MODEL || 'gpt-4o-mini';

/**
 * Create a vector embedding for a text chunk.
 */
export async function createEmbedding(text) {
  const response = await openai.embeddings.create({
    model: embeddingModel,
    input: text,
  });
  return response.data[0].embedding;
}

/**
 * Create embeddings for multiple text chunks in one request.
 */
export async function createEmbeddings(texts) {
  const response = await openai.embeddings.create({
    model: embeddingModel,
    input: texts,
  });
  return response.data.map((item) => item.embedding);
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

  const response = await openai.chat.completions.create({
    model: chatModel,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.3,
  });

  return response.choices[0].message.content;
}
