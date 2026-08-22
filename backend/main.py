import os
from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, HttpUrl
from typing import Optional

from downloader import fetch_video_info, download_manager

app = FastAPI(
    title="YouTube Downloader API",
    description="Backend API powered by FastAPI and yt-dlp for downloading YouTube videos and audio.",
    version="1.0.0"
)

# Enable CORS for local development flexibility
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class InfoRequest(BaseModel):
    url: str

class DownloadRequest(BaseModel):
    url: str
    mode: Optional[str] = "video_audio"  # video_audio, audio_only, video_only
    quality: Optional[str] = "best"      # best, 1080, 720, 480, 360, etc.
    format_id: Optional[str] = None

@app.post("/api/info")
async def get_info(req: InfoRequest):
    """Fetch video metadata and available formats for a given YouTube URL."""
    if not req.url or not req.url.strip():
        raise HTTPException(status_code=400, detail="URL cannot be empty.")
    try:
        info = fetch_video_info(req.url.strip())
        return info
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to fetch video information: {str(e)}")

@app.post("/api/download")
async def start_download(req: DownloadRequest):
    """Initiate a video or audio download task."""
    if not req.url or not req.url.strip():
        raise HTTPException(status_code=400, detail="URL cannot be empty.")
    try:
        task_id = download_manager.create_task(
            url=req.url.strip(),
            mode=req.mode,
            quality=req.quality,
            format_id=req.format_id
        )
        return {"task_id": task_id, "message": "Download task queued successfully."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to start download: {str(e)}")

@app.get("/api/progress/{task_id}")
async def get_progress(task_id: str):
    """Retrieve real-time download status, speed, and percentage."""
    task = download_manager.get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")
    return task

@app.get("/api/file/{task_id}")
async def download_file(task_id: str, background_tasks: BackgroundTasks):
    """Serve completed download file to the client browser."""
    task = download_manager.get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")
    
    if task["status"] != "completed":
        raise HTTPException(status_code=400, detail=f"Task is in status '{task['status']}' and not ready for file transfer.")
    
    filepath = task.get("filepath")
    if not filepath or not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail="Requested media file does not exist on server.")
    
    filename = task.get("filename", os.path.basename(filepath))
    
    # Optional background task to clean up file after serving (commented to allow re-downloads during session)
    # background_tasks.add_task(os.remove, filepath)

    return FileResponse(
        path=filepath,
        filename=filename,
        media_type="application/octet-stream"
    )

# Mount frontend directory static files at root
FRONTEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend"))
if os.path.exists(FRONTEND_DIR):
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
