import sql from 'mssql';
import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const chatModel = process.env.GEMINI_CHAT_MODEL || 'gemini-3.6-flash';

// Database config (if credentials exist)
const config = {
  user: process.env.MSSQL_USER,
  password: process.env.MSSQL_PASSWORD,
  server: process.env.MSSQL_SERVER,
  database: process.env.MSSQL_DATABASE,
  options: {
    encrypt: true,
    trustServerCertificate: true // Change to false in production
  }
};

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

// Dummy schema for when no DB connection exists
const DUMMY_SCHEMA = `
Tables:
- Users (Id INT, Name VARCHAR, Tier VARCHAR, Balance DECIMAL)
- Transactions (Id INT, UserId INT, Amount DECIMAL, Date DATETIME)
`;

export async function askFinanceQuestion(question) {
  // If no MSSQL_SERVER env var, use MOCK mode for demo purposes
  const isMockMode = !process.env.MSSQL_SERVER;

  try {
    // 1. Generate SQL Query via Gemini
    const systemPrompt = `You are an expert MS T-SQL developer and data analyst. 
Your job is to read the user's question and the database schema, and write ONLY a valid MS T-SQL query that answers the question.
Do NOT wrap the query in markdown blocks like \`\`\`sql. Just return the raw SQL string.
Schema:
${DUMMY_SCHEMA}
`;

    const model = genAI.getGenerativeModel({
      model: chatModel,
      systemInstruction: systemPrompt,
    });

    const sqlResponse = await withRetry(() => model.generateContent({
      contents: [{ role: 'user', parts: [{ text: `Question: ${question}` }] }],
    }));
    
    let generatedSql = sqlResponse.response.text().trim();
    // Clean up markdown just in case
    generatedSql = generatedSql.replace(/^```sql/i, '').replace(/^```/, '').replace(/```$/, '').trim();
    
    console.log('[Text-to-SQL] Generated Query:', generatedSql);

    let rawData;

    // 2. Execute SQL Query
    if (isMockMode) {
      console.log('[Text-to-SQL] Mock Mode: Returning dummy data instead of connecting to DB.');
      // Mock execution based on common keywords
      if (question.toLowerCase().includes('tier') || question.toLowerCase().includes('premium')) {
        rawData = [{ Name: 'Alice Smith', Tier: 'Premium', Balance: 50000 }, { Name: 'Bob Jones', Tier: 'Premium', Balance: 75000 }];
      } else if (question.toLowerCase().includes('transaction') || question.toLowerCase().includes('amount')) {
        rawData = [{ Id: 101, Amount: 1500, Date: '2026-07-20' }, { Id: 102, Amount: -200, Date: '2026-07-21' }];
      } else {
        rawData = [{ Message: 'Mock execution successful. Waiting for actual DB connection to return real data.' }];
      }
    } else {
      // Connect to actual MS SQL Server
      await sql.connect(config);
      const result = await sql.query(generatedSql);
      rawData = result.recordset;
    }

    // 3. Generate Natural Language Answer from Data
    const answerPrompt = `You are a helpful finance assistant. 
A user asked: "${question}"
The database returned this raw JSON data:
${JSON.stringify(rawData, null, 2)}

Write a conversational, professional answer to the user based ONLY on this data.`;

    const answerModel = genAI.getGenerativeModel({ model: chatModel });
    const finalResponse = await withRetry(() => answerModel.generateContent({
      contents: [{ role: 'user', parts: [{ text: answerPrompt }] }]
    }));

    return {
      answer: finalResponse.response.text(),
      sources: [{ source: 'MS SQL Server Query', text: generatedSql }]
    };

  } catch (error) {
    console.error('SQL Agent Error:', error);
    throw new Error('Failed to query financial database: ' + error.message);
  }
}
