import "dotenv/config";
import { Worker } from "bullmq";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { PGVectorStore } from "@langchain/community/vectorstores/pgvector";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";

const embeddings = new GoogleGenerativeAIEmbeddings({
  modelName: "gemini-embedding-001",
  apiKey: process.env.GEMINI_API_KEY,
});

const pgConfig = {
  postgresConnectionOptions: {
    connectionString: process.env.DATABASE_URL,
  },
  tableName: "pdf_embeddings",
  columns: {
    idColumnName: "id",
    vectorColumnName: "vector",
    contentColumnName: "content",
    metadataColumnName: "metadata",
  },
};

let vectorStorePromise;
function getVectorStore() {
  if (!vectorStorePromise) {
    vectorStorePromise = PGVectorStore.initialize(embeddings, pgConfig);
  }
  return vectorStorePromise;
}

const BATCH_SIZE = 20;

const worker = new Worker(
  "file-upload-queue",
  async (job) => {
    console.log("Job:", job.data);
    const data = JSON.parse(job.data);

    const loader = new PDFLoader(data.path);
    const rawDocs = await loader.load();

    // Remove empty pages and null bytes that Postgres rejects
    const docs = rawDocs
      .map((doc) => ({
        ...doc,
        pageContent: (doc.pageContent || "").replace(/\u0000/g, "").trim(),
      }))
      .filter((doc) => doc.pageContent.length > 0);

    console.log(`Processing ${docs.length} non-empty pages...`);

    const vectorStore = await getVectorStore();

    for (let i = 0; i < docs.length; i += BATCH_SIZE) {
      const batchDocs = docs.slice(i, i + BATCH_SIZE);
      const texts = batchDocs.map((d) => d.pageContent);

      const vectors = await embeddings.embedDocuments(texts);

      // Keep only valid non-empty embeddings
      const validVectors = [];
      const validDocs = [];
      vectors.forEach((vec, idx) => {
        if (Array.isArray(vec) && vec.length > 0) {
          validVectors.push(vec);
          validDocs.push(batchDocs[idx]);
        }
      });

      if (validVectors.length > 0) {
        await vectorStore.addVectors(validVectors, validDocs);
      }

      console.log(
        `Added batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(
          docs.length / BATCH_SIZE
        )} (${validDocs.length} docs)`
      );
    }

    console.log("All docs are added to Neon pgvector store");
  },
  {
    concurrency: 5,
    connection: {
      url: process.env.REDIS_URL,
    },
  }
);

worker.on("completed", (job) => {
  console.log(`Job ${job.id} completed`);
});

worker.on("failed", (job, err) => {
  console.error(`Job ${job?.id} failed:`, err.message);
});
