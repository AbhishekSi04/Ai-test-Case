import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import fs from 'fs';

// Ensure we always load env from backend/.env regardless of CWD
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ENV_PATH = resolve(__dirname, '.env');
dotenv.config({ path: ENV_PATH });

const envExists = fs.existsSync(ENV_PATH);
console.log(`[env] Using .env path: ${ENV_PATH} (${envExists ? 'exists' : 'missing'})`);

import express from 'express';
import cors from 'cors';
import { Octokit } from '@octokit/rest';
import OpenAI from 'openai';

const app = express();
app.use(cors({ origin: '*'}));
app.use(express.json({ limit: '2mb' }));

// Config from env
const {
  GITHUB_TOKEN,
  OPENAI_API_KEY,
  OPENAI_BASE_URL,
  OPENAI_MODEL,
  PORT = 4000
} = process.env;

// Optional direct key fallback (edit these placeholders with your real keys if you prefer not to use .env)

const EFFECTIVE_OPENAI_API_KEY = OPENAI_API_KEY || DIRECT_KEYS.OPENAI_API_KEY;
const EFFECTIVE_GITHUB_TOKEN = GITHUB_TOKEN || DIRECT_KEYS.GITHUB_TOKEN;
const EFFECTIVE_OPENAI_BASE_URL = OPENAI_BASE_URL || DIRECT_KEYS.OPENAI_BASE_URL || undefined;
const EFFECTIVE_OPENAI_MODEL = OPENAI_MODEL || DIRECT_KEYS.OPENAI_MODEL || 'gpt-4o-mini';

if (!EFFECTIVE_GITHUB_TOKEN) {
  console.warn('Warning: GITHUB_TOKEN is not set (env or direct). GitHub API calls will fail.');
} else {
  console.log(`[env] GITHUB_TOKEN detected (last 4): ${String(EFFECTIVE_GITHUB_TOKEN).slice(-4)}`);
}
if (!EFFECTIVE_OPENAI_API_KEY) {
  console.warn('Warning: OPENAI_API_KEY is not set (env or direct). AI generation will fail.');
} else {
  console.log(`[env] OPENAI_API_KEY detected (last 4): ${EFFECTIVE_OPENAI_API_KEY.slice(-4)}`);
}

const octokit = EFFECTIVE_GITHUB_TOKEN ? new Octokit({ auth: EFFECTIVE_GITHUB_TOKEN }) : new Octokit();
const openai = EFFECTIVE_OPENAI_API_KEY ? new OpenAI({ apiKey: EFFECTIVE_OPENAI_API_KEY, baseURL: EFFECTIVE_OPENAI_BASE_URL }) : null;

// Fallback generators used when AI API is unavailable or rate-limited
function buildStubSummaries(filesWithContent) {
  const fileNames = filesWithContent.map((f) => f.path.split('/').pop());
  const frameworks = ['Jest + RTL', 'PyTest', 'JUnit'];
  const chosenFramework = frameworks[0];
  const difficulties = ['low', 'med', 'high'];
  const count = Math.max(3, Math.min(6, fileNames.length + 2));
  const baseList = fileNames.length > 0 ? fileNames : ['module'];
  const result = [];
  for (let i = 0; i < count; i++) {
    result.push({
      id: `stub-${i + 1}`,
      title: `Auto test ${i + 1} for ${baseList[i % baseList.length]}`,
      rationale: 'Fallback summary due to AI quota or connectivity issue',
      framework: chosenFramework,
      files: fileNames,
      difficulty: difficulties[i % difficulties.length],
    });
  }
  return result;
}

function buildStubCode(selectedFiles) {
  const importsComment = (selectedFiles || []).map((p) => `// target: ${p}`).join('\n');
  return `import React from 'react';
import { render, screen } from '@testing-library/react';

${importsComment}

describe('AI Fallback Test Suite', () => {
  it('renders a basic smoke test', () => {
    const Dummy = () => <div data-testid="smoke">ok</div>;
    render(<Dummy />);
    expect(screen.getByTestId('smoke').textContent).toBe('ok');
  });
});
`;
}

// Helpers
async function getDefaultBranch(octo, owner, repo) {
  const { data } = await octo.repos.get({ owner, repo });
  return data.default_branch || 'main';
}

async function resolveTreeSha(octo, owner, repo, ref) {
  let branch = ref;
  if (!branch || branch === 'HEAD') {
    branch = await getDefaultBranch(octo, owner, repo);
  }

  // Try branch ref
  try {
    const { data: refData } = await octo.git.getRef({ owner, repo, ref: `heads/${branch}` });
    return refData.object.sha;
  } catch (err) {
    // If not a branch, maybe it's a commit SHA
    try {
      const { data: commit } = await octo.git.getCommit({ owner, repo, commit_sha: ref });
      return commit.tree.sha;
    } catch (err2) {
      throw err;
    }
  }
}

async function listRepoFiles(owner, repo, ref = 'HEAD') {
  async function run(octo) {
    const sha = await resolveTreeSha(octo, owner, repo, ref);
    const { data: tree } = await octo.git.getTree({ owner, repo, tree_sha: sha, recursive: 'true' });
    return tree.tree
      .filter((item) => item.type === 'blob')
      .map((f) => ({ path: f.path, sha: f.sha, size: f.size }));
  }

  try {
    return await run(octokit);
  } catch (err) {
    // If token is bad or missing, attempt unauthenticated fetch for public repos
    if (err && (err.status === 401 || err.status === 403)) {
      const unauth = new Octokit();
      try {
        return await run(unauth);
      } catch (err2) {
        throw err;
      }
    }
    throw err;
  }
}

async function getFileContent(owner, repo, path, ref = 'HEAD') {
  async function run(octo) {
    const { data } = await octo.repos.getContent({ owner, repo, path, ref });
    if (Array.isArray(data)) throw new Error('Path is a directory');
    const buff = Buffer.from(data.content, data.encoding || 'base64');
    return buff.toString('utf8');
  }
  try {
    return await run(octokit);
  } catch (err) {
    if (err && (err.status === 401 || err.status === 403)) {
      const unauth = new Octokit();
      try { return await run(unauth); } catch (_e) { throw err; }
    }
    throw err;
  }
}

function buildPromptForSummaries(filesWithContent) {
  const fileList = filesWithContent.map((f) => `- ${f.path}`).join('\n');
  const instruction = `You are an expert software test engineer. I will provide multiple source files from a repository. Your tasks:\n\n1) Analyze the files and propose a concise list of 6-10 high-value automated test cases, grouped by feature or module.\n2) For each test case, provide:\n   - title\n   - brief rationale\n   - target framework (pick one consistent framework overall: Jest + React Testing Library for React, or JUnit for Java, or PyTest/Selenium for Python, etc.)\n   - target files involved\n   - difficulty (low/med/high)\n\nReturn response strictly as JSON array of objects with keys: id (short slug), title, rationale, framework, files, difficulty. No prose.`;
  const content = `Files:\n${fileList}\n\nProvide summaries now.`;
  return `${instruction}\n\n${content}`;
}

function buildPromptForCode(testSummary, filesWithContent) {
  const joined = filesWithContent
    .map((f) => `FILE: ${f.path}\n---\n${f.content}\n---\n`)
    .join('\n');
  return `Generate a complete, runnable test file in the specified framework. Use idiomatic patterns and include necessary imports and mocks.\n\nTest summary (JSON):\n${JSON.stringify(testSummary, null, 2)}\n\nRepository files (read-only):\n${joined}\n\nReturn only the test code with no explanation.`;
}

// Routes
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Env debug (masked)
app.get('/debug/env', (_req, res) => {
  res.json({
    envPath: ENV_PATH,
    envFileExists: envExists,
    hasOpenAI: Boolean(EFFECTIVE_OPENAI_API_KEY),
    openaiLast4: EFFECTIVE_OPENAI_API_KEY ? String(EFFECTIVE_OPENAI_API_KEY).slice(-4) : null,
    hasGithub: Boolean(EFFECTIVE_GITHUB_TOKEN),
  });
});

// Verify GitHub token/auth quickly
app.get('/debug/github', async (_req, res) => {
  try {
    if (!EFFECTIVE_GITHUB_TOKEN) {
      return res.status(200).json({ authenticated: false, reason: 'No token set (using unauthenticated API calls)' });
    }
    const { data } = await octokit.users.getAuthenticated();
    res.json({ authenticated: true, login: data.login, id: data.id });
  } catch (err) {
    res.status(401).json({ authenticated: false, error: err.message });
  }
});

// List files of a GitHub repo
app.get('/github/files', async (req, res) => {
  try {
    const { owner, repo, ref = 'main' } = req.query;
    if (!owner || !repo) return res.status(400).json({ error: 'owner and repo are required' });
    const files = await listRepoFiles(owner, repo, ref);
    res.json({ files });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Generate summaries for selected files
app.post('/ai/summaries', async (req, res) => {
  try {
    if (!openai) {
      return res.status(500).json({ error: 'OPENAI_API_KEY is missing on the server. Set it in backend/.env and restart.' });
    }
    const { owner, repo, ref = 'main', files } = req.body;
    if (!owner || !repo || !Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: 'owner, repo and files[] are required' });
    }
    const contents = await Promise.all(
      files.map(async (path) => ({ path, content: await getFileContent(owner, repo, path, ref) }))
    );
    const prompt = buildPromptForSummaries(contents);

    try {
      const completion = await openai.chat.completions.create({
      model: EFFECTIVE_OPENAI_MODEL,
      messages: [
        { role: 'system', content: 'You are a helpful and precise assistant.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.2,
    });
    const text = completion.choices[0]?.message?.content?.trim() || '[]';
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      // Try to extract JSON block
      const match = text.match(/\[[\s\S]*\]/);
      data = match ? JSON.parse(match[0]) : [];
    }
    res.json({ summaries: data });
    } catch (e) {
      if (e?.status === 429) {
        const stub = buildStubSummaries(contents);
        return res.json({ summaries: stub, fallback: true });
      }
      throw e;
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Generate test code for a chosen summary
app.post('/ai/generate', async (req, res) => {
  try {
    if (!openai) {
      return res.status(500).json({ error: 'OPENAI_API_KEY is missing on the server. Set it in backend/.env and restart.' });
    }
    const { owner, repo, ref = 'main', files, summary } = req.body;
    if (!owner || !repo || !Array.isArray(files) || files.length === 0 || !summary) {
      return res.status(400).json({ error: 'owner, repo, files[] and summary are required' });
    }
    const contents = await Promise.all(
      files.map(async (path) => ({ path, content: await getFileContent(owner, repo, path, ref) }))
    );
    const prompt = buildPromptForCode(summary, contents);

    try {
      const completion = await openai.chat.completions.create({
      model: EFFECTIVE_OPENAI_MODEL,
      messages: [
        { role: 'system', content: 'You are a senior test engineer.' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.1,
    });
    const code = completion.choices[0]?.message?.content || '';
    res.json({ code });
    } catch (e) {
      if (e?.status === 429) {
        const code = buildStubCode(files);
        return res.json({ code, fallback: true });
      }
      throw e;
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Optional: Create PR with generated tests
app.post('/github/create-pr', async (req, res) => {
  try {
    if (!EFFECTIVE_GITHUB_TOKEN) {
      return res.status(500).json({ error: 'GITHUB_TOKEN is missing (env or direct). Set it in backend/.env or DIRECT_KEYS in server.js and restart.' });
    }
    const { owner, repo, base = 'main', branch = `tests/ai-${Date.now()}`, files } = req.body;
    // files: [{ path, content }] to commit
    if (!owner || !repo || !Array.isArray(files) || files.length === 0) {
      return res.status(400).json({ error: 'owner, repo and files[] are required' });
    }

    // Get base ref
    const { data: baseRef } = await octokit.git.getRef({ owner, repo, ref: `heads/${base}` });
    const baseSha = baseRef.object.sha;

    // Create branch
    await octokit.git.createRef({ owner, repo, ref: `refs/heads/${branch}`, sha: baseSha });

    // Create blobs and tree
    const blobs = await Promise.all(
      files.map(async (f) => {
        const { data } = await octokit.git.createBlob({ owner, repo, content: Buffer.from(f.content).toString('base64'), encoding: 'base64' });
        return { path: f.path, mode: '100644', type: 'blob', sha: data.sha };
      })
    );

    const { data: baseCommit } = await octokit.repos.getCommit({ owner, repo, ref: baseSha });
    const { data: tree } = await octokit.git.createTree({ owner, repo, base_tree: baseCommit.commit.tree.sha, tree: blobs });
    const { data: commit } = await octokit.git.createCommit({ owner, repo, message: 'chore(tests): add AI-generated tests', tree: tree.sha, parents: [baseSha] });

    // Update branch to point to new commit
    await octokit.git.updateRef({ owner, repo, ref: `heads/${branch}`, sha: commit.sha, force: true });

    // Create PR
    const { data: pr } = await octokit.pulls.create({ owner, repo, title: 'AI Generated Tests', head: branch, base });
    res.json({ prNumber: pr.number, url: pr.html_url });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});


