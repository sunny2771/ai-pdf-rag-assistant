# AI PDF RAG Assistant

An AI-powered application that lets users upload PDF documents and ask questions about their content using natural language.

The application uses **Retrieval-Augmented Generation (RAG)** to retrieve relevant information from uploaded documents and generate contextual answers using Google's Gemini models.

**Live Demo:** https://ai-pdf-rag-assistant-ui.onrender.com/

**Backend API:** https://ai-pdf-rag-assistant-68nc.onrender.com/

---

## Features

- **PDF Upload:** Upload PDF documents and extract their content.
- **AI-Powered Q&A:** Ask questions about uploaded documents in plain English.
- **Semantic Search:** Retrieve relevant document sections using vector similarity search.
- **Asynchronous Processing:** Process PDF documents in the background using BullMQ and Redis.
- **AI-Generated Answers:** Generate contextual responses using Google Gemini.
- **Authentication:** User authentication powered by Clerk.

## How It Works

The application follows a Retrieval-Augmented Generation (RAG) architecture with two primary workflows.

### 1. Document Ingestion

When a user uploads a PDF, the backend processes it asynchronously:

```text
PDF Upload
    ↓
Express API (/upload/pdf)
    ↓
BullMQ + Redis Queue
    ↓
Background Worker
    ↓
PDF Text Extraction (PDFLoader)
    ↓
Text Cleaning and Chunking
    ↓
Gemini Embeddings
(gemini-embedding-001)
    ↓
Neon PostgreSQL + pgvector
    ↓
Store Embeddings and Metadata
```

The document is split into smaller chunks, converted into numerical embeddings, and stored in PostgreSQL for semantic retrieval.

### 2. Question Answering

When a user asks a question, the application retrieves relevant document chunks and uses them as context for Gemini:

```text
User Question
    ↓
Express API (/chat)
    ↓
Gemini Query Embedding
    ↓
pgvector Similarity Search
    ↓
Retrieve Top 2 Relevant Chunks
    ↓
Pass Retrieved Context to Gemini
    ↓
Gemini LLM (gemini-3.6-flash)
    ↓
Contextual Answer
```

This approach allows the LLM to answer questions using the uploaded document rather than relying exclusively on its pretrained knowledge.

## Tech Stack

| Layer               | Technologies                             |
| ------------------- | ---------------------------------------- |
| Frontend            | Next.js, React, TypeScript, Tailwind CSS |
| Authentication      | Clerk                                    |
| Backend             | Node.js, Express.js                      |
| Background Jobs     | BullMQ                                   |
| Queue / Cache       | Redis (Upstash / local Valkey)           |
| LLM                 | Google Gemini 3.6 Flash                  |
| Embeddings          | Gemini Embedding 001                     |
| Database            | Neon PostgreSQL                          |
| Vector Search       | pgvector                                 |
| Document Processing | LangChain, PDFLoader                     |
| Deployment          | Render                                   |

## Project Structure

```text
ai-pdf-rag-assistant/
│
├── client/
│   └── Next.js frontend application
│
├── server/
│   ├── index.js          # Express API
│   ├── worker.js         # Background PDF processing
│   ├── uploads/          # Temporary uploaded PDFs
│   └── package.json
│
└── README.md
```

## Getting Started Locally

### Prerequisites

Make sure you have the following installed or configured:

- Node.js 18+
- npm or pnpm
- A Neon PostgreSQL database with pgvector enabled
- A Redis-compatible instance (local Docker Valkey/Redis or Upstash)
- A Google Gemini API key
- Clerk application credentials

### 1. Configure PostgreSQL

Create a free PostgreSQL project on [Neon](https://neon.com).

Enable the pgvector extension using the Neon SQL Editor:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

### 2. Configure the Backend

Navigate to the server directory:

```bash
cd server
npm install
```

Create a `.env` file inside `server/`:

```env
PORT=8000

DATABASE_URL="your_neon_postgresql_connection_string"

GEMINI_API_KEY="your_gemini_api_key"

REDIS_URL="redis://127.0.0.1:6379"
```

Replace the placeholder values with your actual credentials.

Start the Express API:

```bash
npm run dev
```

Start the background worker in a separate terminal:

```bash
cd server
npm run dev:worker
```

### 3. Configure the Frontend

Navigate to the client directory:

```bash
cd client
npm install
```

Create a `.env.local` file inside `client/`:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000

NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="your_clerk_publishable_key"

CLERK_SECRET_KEY="your_clerk_secret_key"
```

Start the Next.js development server:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

You can now authenticate, upload a PDF and ask questions about its content.

## Key Engineering Decisions

### 1. Neon PostgreSQL + pgvector instead of Qdrant Cloud

I chose PostgreSQL with pgvector to keep relational data and vector embeddings within a single database.

Another important consideration was infrastructure availability. Qdrant Cloud's free clusters have inactivity-based suspension and deletion policies. Neon's serverless compute can automatically suspend when idle and reactivate when a request arrives, making it more convenient for an intermittently used demo application.

### 2. Asynchronous PDF Processing with BullMQ

Processing large PDFs synchronously can increase HTTP response times and cause request timeouts.

To avoid this, PDF ingestion is handled through BullMQ and Redis. The API queues the upload, and a separate background worker performs extraction, chunking and embedding generation.

This keeps the upload API responsive while document processing happens asynchronously.

### 3. Batched Embedding Generation

Processing a large PDF, such as a 125-page document, in a single embedding request caused Gemini batch-size and rate-limit issues.

To improve reliability, the worker:

- Removes null bytes (`\u0000`) from extracted text.
- Filters blank document pages.
- Generates embeddings in batches of 20.
- Validates that generated vectors are non-empty before database insertion.

### 4. Handling 3072-Dimensional Embeddings

The `gemini-embedding-001` model produces 3072-dimensional embeddings by default.

Standard pgvector HNSW and IVFFlat indexes have dimensionality restrictions for the `vector` type. Rather than reducing the embedding dimensions in this implementation, I chose exact nearest-neighbor search without an HNSW/IVFFlat index.

This keeps the implementation straightforward for small datasets, although query performance will need optimization as the document collection grows.

### 5. Reusing the PostgreSQL Connection Pool

Instead of initializing a new `PGVectorStore` and database connection pool for every chat request, the application reuses a shared store/pool within the backend process.

This reduces unnecessary connection initialization and improves resource usage.

## Current Limitations and Future Improvements

The current implementation focuses on getting the core RAG pipeline working end-to-end. The following improvements are planned for a future version.

1. **Multi-Tenant Data Isolation:** Implement server-side Clerk JWT verification and scope every embedding insertion and retrieval query by authenticated `user_id` and `document_id`. The current implementation does not yet provide per-user vector isolation.

2. **Document Deletion and Versioning:** Introduce document-level tracking, deletion and version management to support updates and reliable removal of associated embeddings.

3. **Backend TypeScript Migration:** The frontend uses TypeScript, while the backend remains in JavaScript. Migrating the backend to TypeScript would improve type safety and maintainability.

4. **Durable PDF Storage:** Uploaded PDFs are currently stored on Render's temporary filesystem. Integrating object storage such as Amazon S3 or Cloudflare R2 would provide durable file storage, better retry handling and long-term document access.

## Security and Operational Considerations

The current application is a working prototype and has several limitations that should be addressed before production use:

- **Cross-User Data Leakage:** Vector retrieval is not yet scoped by authenticated user ID. Different users may retrieve chunks belonging to other users. Do not upload confidential or sensitive documents until this is fixed.
- **Prompt Injection:** Uploaded PDFs are untrusted input and may contain malicious instructions. Retrieved content should be treated strictly as document data, not executable instructions.
- **Temporary File Storage:** Render's local filesystem is ephemeral. Uploaded PDF files can disappear after restarts or redeployments, although embeddings already stored in PostgreSQL remain.
- **Free-Tier Limitations:** Render cold starts, database compute quotas and third-party API rate limits can affect response times and availability.

## Future Roadmap

- User-specific document and vector isolation.
- Document deletion and version management.
- Durable PDF storage using S3 or Cloudflare R2.
- Improved vector indexing and retrieval performance.
- Source citations with page-level references.
- Streaming AI responses.
- Backend TypeScript migration.
- Production-ready authentication, authorization and rate limiting.

---

**Built with Next.js, Node.js, LangChain, Google Gemini and PostgreSQL pgvector.**

**Architecture**
[./docs/rag-pipeline-architecture.webp]
