import os
import uuid
import threading
import time
import yt_dlp
from typing import Dict, Any, Optional
import shutil

DOWNLOAD_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "downloads"))
os.makedirs(DOWNLOAD_DIR, exist_ok=True)

class DownloadManager:
    def __init__(self):
        self.tasks: Dict[str, Dict[str, Any]] = {}
        self._lock = threading.Lock()

    def create_task(self, url: str, mode: str = "video_audio", quality: str = "best", format_id: Optional[str] = None) -> str:
        task_id = str(uuid.uuid4())
        with self._lock:
            self.tasks[task_id] = {
                "id": task_id,
                "url": url,
                "mode": mode,
                "quality": quality,
                "format_id": format_id,
                "status": "queued",
                "progress": 0.0,
                "speed": "0 KB/s",
                "eta": "--:--",
                "downloaded_bytes": 0,
                "total_bytes": 0,
                "filename": "",
                "filepath": "",
                "error": None,
                "created_at": time.time()
            }
        
        # Start download in a daemon background thread
        thread = threading.Thread(target=self._run_download, args=(task_id,), daemon=True)
        thread.start()
        return task_id

    def get_task(self, task_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            task = self.tasks.get(task_id)
            if task:
                return task.copy()
            return None

    def _progress_hook(self, task_id: str, d: dict):
        with self._lock:
            task = self.tasks.get(task_id)
            if not task:
                return

            if d['status'] == 'downloading':
                downloaded = d.get('downloaded_bytes', 0)
                total = d.get('total_bytes') or d.get('total_bytes_estimate') or 0
                
                task['status'] = 'downloading'
                task['downloaded_bytes'] = downloaded
                task['total_bytes'] = total
                
                if total > 0:
                    task['progress'] = round((downloaded / total) * 100, 1)

                # Format speed
                speed_bytes = d.get('speed')
                if speed_bytes:
                    task['speed'] = self._format_bytes(speed_bytes) + "/s"

                # Format ETA
                eta_secs = d.get('eta')
                if eta_secs is not None:
                    task['eta'] = self._format_eta(eta_secs)

            elif d['status'] == 'finished':
                task['status'] = 'processing'
                task['progress'] = 99.0
                filepath = d.get('filename')
                if filepath:
                    task['filepath'] = filepath
                    task['filename'] = os.path.basename(filepath)

    def _run_download(self, task_id: str):
        task = self.get_task(task_id)
        if not task:
            return

        url = task["url"]
        mode = task["mode"]
        quality = task["quality"]
        format_id = task["format_id"]

        # Output template
        out_tmpl = os.path.join(DOWNLOAD_DIR, f"{task_id}_%(title)s.%(ext)s")

        # Format selector based on user preference
        if format_id:
            format_spec = format_id
        elif mode == "audio_only":
            format_spec = "bestaudio/best"
        elif mode == "video_only":
            if quality != "best" and quality.isdigit():
                format_spec = f"bestvideo[height<={quality}]/bestvideo/best"
            else:
                format_spec = "bestvideo/best"
        else:  # video_audio combined
            if quality != "best" and quality.isdigit():
                format_spec = f"best[height<={quality}][ext=mp4]/bestvideo[height<={quality}]+bestaudio/best[height<={quality}]/best"
            else:
                format_spec = "best[ext=mp4]/bestvideo+bestaudio/best"

        ydl_opts = {
            'format': format_spec,
            'outtmpl': out_tmpl,
            'progress_hooks': [lambda d: self._progress_hook(task_id, d)],
            'quiet': True,
            'no_warnings': True,
            'nocheckcertificate': True,
            'ignoreerrors': False,
        }

        # Extra postprocessors for audio extraction if audio_only and ffmpeg is installed
        if mode == "audio_only" and shutil.which("ffmpeg"):
            ydl_opts['postprocessors'] = [{
                'key': 'FFmpegExtractAudio',
                'preferredcodec': 'mp3',
                'preferredquality': '192',
            }]

        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=True)
                filename = ydl.prepare_filename(info)
                
                # Check for audio postprocessor file extension change
                if mode == "audio_only":
                    base_path = os.path.splitext(filename)[0]
                    mp3_path = base_path + ".mp3"
                    if os.path.exists(mp3_path):
                        filename = mp3_path

                with self._lock:
                    t = self.tasks.get(task_id)
                    if t:
                        t['status'] = 'completed'
                        t['progress'] = 100.0
                        t['filepath'] = filename
                        t['filename'] = os.path.basename(filename)
                        t['eta'] = "00:00"

        except Exception as e:
            with self._lock:
                t = self.tasks.get(task_id)
                if t:
                    t['status'] = 'error'
                    t['error'] = str(e)

    @staticmethod
    def _format_bytes(bytes_num: float) -> str:
        for unit in ['B', 'KB', 'MB', 'GB']:
            if abs(bytes_num) < 1024.0:
                return f"{bytes_num:.1f} {unit}"
            bytes_num /= 1024.0
        return f"{bytes_num:.1f} TB"

    @staticmethod
    def _format_eta(seconds: int) -> str:
        mins, secs = divmod(seconds, 60)
        hrs, mins = divmod(mins, 60)
        if hrs > 0:
            return f"{hrs:02d}:{mins:02d}:{secs:02d}"
        return f"{mins:02d}:{secs:02d}"


def fetch_video_info(url: str) -> Dict[str, Any]:
    """Fetch video metadata and parsed formats for frontend display."""
    ydl_opts = {
        'quiet': True,
        'no_warnings': True,
        'skip_download': True,
        'extract_flat': False,
        'nocheckcertificate': True,
    }

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=False)
        
        # Extract formats and filter useful ones
        raw_formats = info.get('formats', [])
        formats_list = []
        resolutions_seen = set()

        for fmt in raw_formats:
            height = fmt.get('height')
            ext = fmt.get('ext', '')
            vcodec = fmt.get('vcodec', 'none')
            acodec = fmt.get('acodec', 'none')
            format_id = fmt.get('format_id')
            filesize = fmt.get('filesize') or fmt.get('filesize_approx')
            
            has_video = vcodec != 'none'
            has_audio = acodec != 'none'

            res_label = f"{height}p" if height else None
            
            formats_list.append({
                "format_id": format_id,
                "ext": ext,
                "resolution": res_label,
                "height": height,
                "has_video": has_video,
                "has_audio": has_audio,
                "fps": fmt.get('fps'),
                "filesize_formatted": DownloadManager._format_bytes(filesize) if filesize else "Unknown size",
                "tbr": fmt.get('tbr')
            })
            
            if height:
                resolutions_seen.add(height)

        sorted_resolutions = sorted(list(resolutions_seen), reverse=True)

        return {
            "title": info.get('title', 'Unknown Title'),
            "duration": info.get('duration', 0),
            "duration_string": info.get('duration_string') or DownloadManager._format_eta(info.get('duration', 0)),
            "uploader": info.get('uploader', 'Unknown Channel'),
            "uploader_url": info.get('uploader_url', ''),
            "thumbnail": info.get('thumbnail') or (info.get('thumbnails')[-1]['url'] if info.get('thumbnails') else ''),
            "view_count": info.get('view_count', 0),
            "like_count": info.get('like_count', 0),
            "description": info.get('description', '')[:200] + ('...' if info.get('description') else ''),
            "resolutions": sorted_resolutions,
            "formats": formats_list,
            "url": url
        }

# Global manager instance
download_manager = DownloadManager()
