/**
 * YT STREAM - FRONTEND APPLICATION ENGINE
 */

document.addEventListener('DOMContentLoaded', () => {
    // API Endpoints resolution (supports Cloudflare Pages, local dev, or custom domain)
    const API_BASE = window.BACKEND_API_URL || 
        (window.location.origin.includes('8000') || window.location.origin.includes('localhost') || window.location.origin.includes('127.0.0.1')
            ? window.location.origin
            : 'http://127.0.0.1:8000');

    // DOM Elements
    const videoUrlInput = document.getElementById('videoUrlInput');
    const pasteBtn = document.getElementById('pasteBtn');
    const clearBtn = document.getElementById('clearBtn');
    const fetchBtn = document.getElementById('fetchBtn');
    const skeletonLoader = document.getElementById('skeletonLoader');
    const videoContent = document.getElementById('videoContent');
    const videoThumb = document.getElementById('videoThumb');
    const videoDuration = document.getElementById('videoDuration');
    const videoTitle = document.getElementById('videoTitle');
    const videoAuthor = document.getElementById('videoAuthor');
    const videoViews = document.getElementById('videoViews');
    const videoDesc = document.getElementById('videoDesc');
    const qualityChips = document.getElementById('qualityChips');
    const startDownloadBtn = document.getElementById('startDownloadBtn');
    const progressSection = document.getElementById('progressSection');
    const progressStatusText = document.getElementById('progressStatusText');
    const progressPercentage = document.getElementById('progressPercentage');
    const progressFill = document.getElementById('progressFill');
    const metricSpeed = document.getElementById('metricSpeed');
    const metricEta = document.getElementById('metricEta');
    const metricSize = document.getElementById('metricSize');
    const finishActions = document.getElementById('finishActions');
    const saveFileBtn = document.getElementById('saveFileBtn');
    const resetBtn = document.getElementById('resetBtn');
    const toastContainer = document.getElementById('toastContainer');
    const historySection = document.getElementById('historySection');
    const historyList = document.getElementById('historyList');
    const clearHistoryBtn = document.getElementById('clearHistoryBtn');

    // App State
    let currentVideoData = null;
    let selectedMode = 'video_audio'; // video_audio, audio_only, video_only
    let selectedQuality = 'best';
    let activePollInterval = null;

    // Initialize History
    renderHistory();
    checkBackendHealth();

    // Event Listeners - Search Input
    videoUrlInput.addEventListener('input', () => {
        if (videoUrlInput.value.trim()) {
            clearBtn.classList.remove('hidden');
        } else {
            clearBtn.classList.add('hidden');
        }
    });

    clearBtn.addEventListener('click', () => {
        videoUrlInput.value = '';
        clearBtn.classList.add('hidden');
        videoUrlInput.focus();
    });

    pasteBtn.addEventListener('click', async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (text) {
                videoUrlInput.value = text.trim();
                clearBtn.classList.remove('hidden');
                showToast('Pasted URL from clipboard', 'success');
            }
        } catch (err) {
            showToast('Unable to read clipboard. Please paste manually.', 'error');
        }
    });

    fetchBtn.addEventListener('click', handleFetchInfo);
    videoUrlInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleFetchInfo();
    });

    // Format Tabs Switch
    document.querySelectorAll('.tab-btn').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            selectedMode = tab.dataset.mode;
            renderQualityChips();
        });
    });

    // Start Download Trigger
    startDownloadBtn.addEventListener('click', handleStartDownload);

    resetBtn.addEventListener('click', () => {
        progressSection.classList.add('hidden');
        videoContent.classList.remove('hidden');
        if (activePollInterval) clearInterval(activePollInterval);
    });

    clearHistoryBtn.addEventListener('click', () => {
        localStorage.removeItem('yt_download_history');
        renderHistory();
        showToast('Download history cleared', 'success');
    });

    // Backend Health Ping
    async function checkBackendHealth() {
        try {
            const res = await fetch(`${API_BASE}/api/info`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: 'ping' })
            });
            // If API reaches FastAPI backend
            document.querySelector('.status-text').textContent = "Backend Connected";
        } catch (err) {
            document.querySelector('.status-text').textContent = "Server Connection Offline";
            document.querySelector('.status-dot').style.backgroundColor = '#ef4444';
        }
    }

    // Fetch Video Info Handler
    async function handleFetchInfo() {
        const url = videoUrlInput.value.trim();
        if (!url) {
            showToast('Please enter a valid YouTube URL', 'error');
            return;
        }

        // Show Skeleton & Loading state
        setBtnLoading(fetchBtn, true);
        skeletonLoader.classList.remove('hidden');
        videoContent.classList.add('hidden');
        progressSection.classList.add('hidden');

        try {
            const response = await fetch(`${API_BASE}/api/info`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url })
            });

            if (!response.ok) {
                const errData = await response.json();
                throw new Error(errData.detail || 'Failed to fetch video information.');
            }

            currentVideoData = await response.json();

            // Populate Metadata UI
            videoThumb.src = currentVideoData.thumbnail || '';
            videoDuration.textContent = currentVideoData.duration_string || '00:00';
            videoTitle.textContent = currentVideoData.title || 'YouTube Video';
            videoAuthor.innerHTML = `<i class="fa-solid fa-user"></i> ${currentVideoData.uploader || 'YouTube Channel'}`;
            videoViews.innerHTML = `<i class="fa-solid fa-eye"></i> ${formatNumber(currentVideoData.view_count)} views`;
            videoDesc.textContent = currentVideoData.description || 'No description available.';

            renderQualityChips();

            skeletonLoader.classList.add('hidden');
            videoContent.classList.remove('hidden');
            showToast('Video information retrieved!', 'success');

        } catch (error) {
            skeletonLoader.classList.add('hidden');
            showToast(error.message, 'error');
        } finally {
            setBtnLoading(fetchBtn, false);
        }
    }

    // Render Quality Resolution Chips based on selectedMode & Video metadata
    function renderQualityChips() {
        qualityChips.innerHTML = '';
        selectedQuality = 'best';

        if (selectedMode === 'audio_only') {
            // Audio quality presets
            const audioQualities = [
                { label: '🔥 Best Quality (320kbps MP3)', val: 'best' },
                { label: '🎵 Standard Quality (192kbps MP3)', val: '192' }
            ];

            audioQualities.forEach((q, idx) => {
                const chip = document.createElement('div');
                chip.className = `chip ${idx === 0 ? 'active' : ''}`;
                chip.innerHTML = q.label;
                chip.addEventListener('click', () => {
                    document.querySelectorAll('#qualityChips .chip').forEach(c => c.classList.remove('active'));
                    chip.classList.add('active');
                    selectedQuality = q.val;
                });
                qualityChips.appendChild(chip);
            });
            return;
        }

        // Video + Audio or Video Only resolutions
        const resList = (currentVideoData && currentVideoData.resolutions && currentVideoData.resolutions.length > 0)
            ? currentVideoData.resolutions
            : [1080, 720, 480, 360];

        // Best Available Chip
        const bestChip = document.createElement('div');
        bestChip.className = 'chip active';
        bestChip.innerHTML = '<i class="fa-solid fa-star"></i> Best Quality';
        bestChip.addEventListener('click', () => {
            document.querySelectorAll('#qualityChips .chip').forEach(c => c.classList.remove('active'));
            bestChip.classList.add('active');
            selectedQuality = 'best';
        });
        qualityChips.appendChild(bestChip);

        resList.forEach(res => {
            if (!res) return;
            const chip = document.createElement('div');
            chip.className = 'chip';
            chip.innerHTML = `<i class="fa-solid fa-display"></i> ${res}p`;
            chip.addEventListener('click', () => {
                document.querySelectorAll('#qualityChips .chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                selectedQuality = res.toString();
            });
            qualityChips.appendChild(chip);
        });
    }

    // Initiate Download Request
    async function handleStartDownload() {
        if (!currentVideoData) return;

        setBtnLoading(startDownloadBtn, true);

        try {
            const response = await fetch(`${API_BASE}/api/download`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    url: currentVideoData.url,
                    mode: selectedMode,
                    quality: selectedQuality
                })
            });

            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.detail || 'Download request failed.');
            }

            const data = await response.json();
            const taskId = data.task_id;

            // UI Transition to Progress Mode
            videoContent.classList.add('hidden');
            progressSection.classList.remove('hidden');
            finishActions.classList.add('hidden');
            progressFill.style.width = '0%';
            progressPercentage.textContent = '0%';
            progressStatusText.textContent = 'Queued for downloading...';

            startProgressPolling(taskId);

        } catch (error) {
            showToast(error.message, 'error');
        } finally {
            setBtnLoading(startDownloadBtn, false);
        }
    }

    // Polling Loop for Live Download Progress
    function startProgressPolling(taskId) {
        if (activePollInterval) clearInterval(activePollInterval);

        activePollInterval = setInterval(async () => {
            try {
                const response = await fetch(`${API_BASE}/api/progress/${taskId}`);
                if (!response.ok) return;

                const task = await response.json();

                // Update UI elements
                const progress = Math.min(task.progress || 0, 100);
                progressFill.style.width = `${progress}%`;
                progressPercentage.textContent = `${progress.toFixed(1)}%`;
                metricSpeed.textContent = task.speed || '0 KB/s';
                metricEta.textContent = task.eta || '--:--';

                const totalFormatted = task.total_bytes ? formatBytes(task.total_bytes) : 'Calculating...';
                const downloadedFormatted = formatBytes(task.downloaded_bytes || 0);
                metricSize.textContent = `${downloadedFormatted} / ${totalFormatted}`;

                if (task.status === 'downloading') {
                    progressStatusText.textContent = 'Downloading Media Stream...';
                } else if (task.status === 'processing') {
                    progressStatusText.textContent = 'Merging Streams / Processing...';
                } else if (task.status === 'completed') {
                    clearInterval(activePollInterval);
                    progressStatusText.textContent = '🎉 Download Ready!';
                    progressFill.style.width = '100%';
                    progressPercentage.textContent = '100%';

                    // Configure save button link
                    saveFileBtn.href = `${API_BASE}/api/file/${taskId}`;
                    saveFileBtn.setAttribute('download', task.filename || 'downloaded_media');
                    finishActions.classList.remove('hidden');

                    showToast('Download completed successfully!', 'success');

                    saveToHistory({
                        title: currentVideoData ? currentVideoData.title : task.filename,
                        thumbnail: currentVideoData ? currentVideoData.thumbnail : '',
                        mode: selectedMode,
                        fileUrl: `${API_BASE}/api/file/${taskId}`,
                        filename: task.filename,
                        date: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    });
                } else if (task.status === 'error') {
                    clearInterval(activePollInterval);
                    progressStatusText.textContent = '❌ Download Failed';
                    showToast(task.error || 'An error occurred during download.', 'error');
                }

            } catch (err) {
                console.error('Polling error:', err);
            }
        }, 800);
    }

    // Local History Management
    function saveToHistory(item) {
        let history = JSON.parse(localStorage.getItem('yt_download_history') || '[]');
        history.unshift(item);
        if (history.length > 8) history = history.slice(0, 8);
        localStorage.setItem('yt_download_history', JSON.stringify(history));
        renderHistory();
    }

    function renderHistory() {
        let history = JSON.parse(localStorage.getItem('yt_download_history') || '[]');
        if (!history || history.length === 0) {
            historySection.classList.add('hidden');
            return;
        }

        historySection.classList.remove('hidden');
        historyList.innerHTML = history.map(item => `
            <div class="history-item">
                <div class="history-item-info">
                    ${item.thumbnail ? `<img src="${item.thumbnail}" alt="thumb">` : '<i class="fa-solid fa-file-video"></i>'}
                    <span class="history-item-title" title="${item.title}">${item.title}</span>
                </div>
                <a href="${item.fileUrl}" class="btn btn-secondary" style="padding: 0.4rem 0.8rem; font-size: 0.8rem;" download="${item.filename}">
                    <i class="fa-solid fa-download"></i> Save
                </a>
            </div>
        `).join('');
    }

    // Toast Notification System
    function showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `
            <i class="fa-solid ${type === 'success' ? 'fa-circle-check' : 'fa-circle-exclamation'}"></i>
            <span>${message}</span>
        `;
        toastContainer.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(10px)';
            setTimeout(() => toast.remove(), 300);
        }, 3500);
    }

    // Helpers
    function setBtnLoading(btn, isLoading) {
        const text = btn.querySelector('.btn-text');
        const spinner = btn.querySelector('.spinner');
        if (isLoading) {
            btn.disabled = true;
            if (text) text.classList.add('hidden');
            if (spinner) spinner.classList.remove('hidden');
        } else {
            btn.disabled = false;
            if (text) text.classList.remove('hidden');
            if (spinner) spinner.classList.add('hidden');
        }
    }

    function formatNumber(num) {
        if (!num) return '0';
        if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
        if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
        return num.toString();
    }

    function formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }
});
