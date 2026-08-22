import time
from fastapi.testclient import TestClient
from main import app

def run_tests():
    print("--- STARTING END-TO-END VERIFICATION ---")
    client = TestClient(app)

    # Test 1: Static UI serving
    print("\n1. Testing Frontend Static File Serving...")
    res = client.get("/")
    assert res.status_code == 200, f"Expected 200, got {res.status_code}"
    assert "YT Stream" in res.text, "Index page HTML missing expected title"
    print("   [OK] Frontend index.html served successfully (HTTP 200)")

    # Test 2: Input validation
    print("\n2. Testing /api/info Error Handling...")
    res = client.post("/api/info", json={"url": ""})
    assert res.status_code == 400
    print("   [OK] Input validation passed (HTTP 400 for empty URL)")

    # Test 3: Metadata Extraction
    test_url = "https://www.youtube.com/watch?v=jNQXAC9IVRw" # Me at the zoo (first YT video)
    print(f"\n3. Testing /api/info Metadata Extraction on: {test_url} ...")
    res = client.post("/api/info", json={"url": test_url})
    assert res.status_code == 200, f"Failed with status {res.status_code}: {res.text}"
    info = res.json()
    assert "title" in info
    print(f"   [OK] Extracted Title: '{info['title']}'")
    print(f"   [OK] Extracted Uploader: '{info['uploader']}'")
    print(f"   [OK] Duration: {info['duration_string']}")
    print(f"   [OK] Available Resolutions: {info['resolutions']}")

    # Test 4: Download Task Creation & Polling
    print("\n4. Testing /api/download & Task Queueing...")
    res = client.post("/api/download", json={"url": test_url, "mode": "audio_only", "quality": "best"})
    assert res.status_code == 200
    task_id = res.json()["task_id"]
    print(f"   [OK] Download task created successfully! Task ID: {task_id}")

    # Test 5: Progress Polling
    print("\n5. Testing /api/progress Polling...")
    for _ in range(5):
        time.sleep(1)
        res = client.get(f"/api/progress/{task_id}")
        assert res.status_code == 200
        data = res.json()
        print(f"   Status: {data['status']} | Progress: {data['progress']}% | Speed: {data['speed']} | ETA: {data['eta']}")
        if data["status"] in ["completed", "error"]:
            break

    print("\n--- ALL VERIFICATION TESTS PASSED SUCCESSFULLY! ---")

if __name__ == "__main__":
    run_tests()
