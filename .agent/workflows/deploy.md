---
description: How to deploy the VoiceRAG application using Docker, Render, Railway, or Fly.io
---
# Deployment Workflow

Follow these steps to deploy VoiceRAG in production.

## Prerequisites
Ensure you have successfully built the frontend static assets. In the project root, run:
```bash
cd web
npm run build
```
This compilation creates the `frontend` folder served by FastAPI.

## Option 1: Docker
Build and run the container locally or on a virtual private server (VPS).

### 1. Build the Docker Image
```bash
docker build -t voicerag .
```

### 2. Run the Container
Make sure to provide your API keys via environment variables:
```bash
docker run -d -p 8000:8000 \
  -e GOOGLE_API_KEY="your-google-api-key" \
  -e SARVAM_API_KEY="your-sarvam-api-key" \
  voicerag
```
The application will be accessible at `http://localhost:8000/ui/`.

---

## Option 2: Render
Render supports deploying web apps directly from a repository using a Dockerfile.

1. Create a new **Web Service** on [Render](https://render.com/).
2. Connect your GitHub repository.
3. In the service settings:
   - **Environment / Runtime**: `Docker`
   - **Branch**: `main` (or whichever branch contains your changes)
4. Add the following **Environment Variables** in Render:
   - `GOOGLE_API_KEY`: your Google AI Studio API key
   - `SARVAM_API_KEY`: your Sarvam AI API key
5. Deploy. Render will automatically read the `Dockerfile`, build it, and serve the application.

---

## Option 3: Railway
Railway automatically detects Dockerfiles and deploys them.

1. Go to [Railway](https://railway.app/) and create a new project.
2. Select **Deploy from GitHub repo** and select your repository.
3. In the service settings, go to the **Variables** tab and add:
   - `GOOGLE_API_KEY`
   - `SARVAM_API_KEY`
4. Railway will automatically triggers the build via the `Dockerfile` and deploys it.

---

## Option 4: Fly.io
Fly.io provides an easy CLI to launch containerized apps.

1. Install the Fly CLI and log in.
2. Run the initialization command:
   ```bash
   fly launch
   ```
   Select default options and choose a name.
3. Set your API secrets:
   ```bash
   fly secrets set GOOGLE_API_KEY="your-google-api-key" SARVAM_API_KEY="your-sarvam-api-key"
   ```
4. Deploy the application:
   ```bash
   fly deploy
   ```
