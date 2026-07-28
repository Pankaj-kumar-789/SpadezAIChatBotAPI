import { Pinecone } from '@pinecone-database/pinecone';

let pineconeClient;
let index;

/**
 * Lazily initialize the Pinecone client and index handle.
 */
export function getIndex() {
  if (!index) {
    pineconeClient = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    index = pineconeClient.index(process.env.PINECONE_INDEX);
  }
  return index;
}

/**
 * Upsert document chunks into Pinecone.
 * @param {Array<{ id: string, text: string, embedding: number[], metadata?: object }>} chunks
 */
export async function upsertChunks(chunks) {
  const pineconeIndex = getIndex();
  const vectors = chunks.map((chunk) => ({
    id: chunk.id,
    values: chunk.embedding,
    metadata: {
      text: chunk.text,
      ...chunk.metadata,
    },
  }));

  // Pinecone recommends batches of 100 or fewer
  const batchSize = 100;
  for (let i = 0; i < vectors.length; i += batchSize) {
    await pineconeIndex.upsert(vectors.slice(i, i + batchSize));
  }
}

/**
 * Query Pinecone for the most similar chunks to a query embedding.
 */
export async function querySimilar(embedding, topK = 4) {
  const pineconeIndex = getIndex();
  const result = await pineconeIndex.query({
    vector: embedding,
    topK,
    includeMetadata: true,
  });

  return (result.matches || [])
    .filter((match) => match.metadata?.text)
    .map((match) => ({
      id: match.id,
      score: match.score,
      text: match.metadata.text,
      source: match.metadata.source,
    }));
}
