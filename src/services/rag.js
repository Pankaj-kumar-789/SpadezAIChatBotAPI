// import { createEmbedding, generateAnswer } from './openai.js';
import { createEmbedding, generateAnswer } from './gemini.js';
import { querySimilar } from './pinecone.js';

const topK = Number(process.env.TOP_K) || 4;

/**
 * Run the full RAG pipeline: embed question → retrieve → generate answer.
 */
export async function askQuestion(question) {
  const embedding = await createEmbedding(question);
  const matches = await querySimilar(embedding, topK);
  const answer = await generateAnswer(question, matches);

  return {
    answer,
    sources: matches.map(({ text, score, source }) => ({
      text: text.slice(0, 200) + (text.length > 200 ? '…' : ''),
      score,
      source,
    })),
  };
}

/**
 * Split raw text into overlapping chunks for embedding.
 */
export function chunkText(text, { chunkSize = 800, overlap = 100 } = {}) {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const chunks = [];
  let start = 0;

  while (start < normalized.length) {
    const end = Math.min(start + chunkSize, normalized.length);
    chunks.push(normalized.slice(start, end).trim());
    if (end === normalized.length) break;
    start = end - overlap;
  }

  return chunks.filter(Boolean);
}
