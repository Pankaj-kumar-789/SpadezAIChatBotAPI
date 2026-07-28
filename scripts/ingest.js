/**
 * Ingest documents from backend/data/ into Pinecone.
 *
 * Usage: npm run ingest
 *
 * Prerequisites:
 * - Pinecone index created with dimension 1536 (text-embedding-3-small)
 * - OPENAI_API_KEY, PINECONE_API_KEY, PINECONE_INDEX in .env
 */
import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
// import { createEmbeddings } from '../src/services/openai.js';
import { createEmbeddings } from '../src/services/gemini.js';
import { upsertChunks } from '../src/services/pinecone.js';
import { chunkText } from '../src/services/rag.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');

async function loadDocuments() {
  const entries = await fs.readdir(dataDir, { withFileTypes: true });
  const files = entries.filter((e) => e.isFile() && e.name.endsWith('.txt'));

  const documents = [];
  for (const file of files) {
    const filePath = path.join(dataDir, file.name);
    const content = await fs.readFile(filePath, 'utf-8');
    documents.push({ source: file.name, content });
  }
  return documents;
}

async function ingest() {
  const documents = await loadDocuments();

  if (documents.length === 0) {
    console.log('No .txt files found in backend/data/. Add knowledge base files first.');
    return;
  }

  const allChunks = [];
  for (const doc of documents) {
    const chunks = chunkText(doc.content);
    chunks.forEach((text, index) => {
      allChunks.push({
        id: `${doc.source}-${index}`,
        text,
        metadata: { source: doc.source },
      });
    });
  }

  console.log(`Embedding ${allChunks.length} chunks from ${documents.length} document(s)...`);
  const texts = allChunks.map((c) => c.text);
  const embeddings = await createEmbeddings(texts);

  const vectors = allChunks.map((chunk, i) => ({
    ...chunk,
    embedding: embeddings[i],
  }));

  console.log('Upserting vectors to Pinecone...');
  await upsertChunks(vectors);
  console.log('Ingestion complete.');
}

ingest().catch((err) => {
  console.error('Ingestion failed:', err);
  process.exit(1);
});
