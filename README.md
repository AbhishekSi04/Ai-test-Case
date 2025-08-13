AI Test Case Generator (React + Node)

Quick Start

1) Prereqs
- Install Node.js 18+
- Get an OpenAI API key and a GitHub Personal Access Token (classic) with repo scope

2) Setup env
Create `backend/.env` with:
```
GITHUB_TOKEN=ghp_xxx
OPENAI_API_KEY=sk-xxx
PORT=4000
```

3) Install deps
```
cd backend && npm i
cd ../frontend && npm i
```

4) Run
```
cd backend && npm run dev
cd ../frontend && npm run dev
```

5) Use the app
- Open http://localhost:5173
- Enter `owner`, `repo`, `branch` and click Load Files
- Select files → Generate Summaries → pick one → Generate Code
- (Optional) Create PR to push generated tests to repo

Notes
- Summaries and code generation use OpenAI `gpt-4o-mini`
- PR creation uses GitHub API via the provided token
- Frontend uses Chakra UI for quick clean UI


