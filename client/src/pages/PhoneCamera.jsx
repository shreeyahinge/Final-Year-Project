import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";

const SEND_EVERY_MS = 2000;
const FRAME_WIDTH = 480;

const STATE_LABEL = { empty: "EMPTY", halffull: "HALF FULL", full: "FULL" };
const STATE_COLOR = { empty: "#16a34a", halffull: "#d97706", full: "#dc2626" };

// Opened on the phone from the admin's link. Sends a frame every 2 seconds.
export default function PhoneCamera() {
  const { token } = useParams();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const busyRef = useRef(false);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [sentCount, setSentCount] = useState(0);

  useEffect(() => {
    if (!running) return undefined;

    let stream;
    let timer;
    let cancelled = false;

    const sendFrame = async () => {
      const video = videoRef.current;
      if (busyRef.current || !video || video.videoWidth === 0) return;
      busyRef.current = true;

      try {
        const canvas = canvasRef.current;
        canvas.width = FRAME_WIDTH;
        canvas.height = Math.round((video.videoHeight / video.videoWidth) * FRAME_WIDTH);
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageBase64 = canvas.toDataURL("image/jpeg", 0.7);

        const res = await fetch("/api/camera/frame", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ imageBase64 }),
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          setError(data.message || "Could not send frame");
          if (res.status === 401) {
            setRunning(false);
          }
        } else {
          setError("");
          setResult(data);
          setSentCount((n) => n + 1);
        }
      } catch {
        setError("Connection lost. Retrying...");
      } finally {
        busyRef.current = false;
      }
    };

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        timer = setInterval(sendFrame, SEND_EVERY_MS);
      } catch (err) {
        setError(`Camera not available: ${err.message}. Allow camera access and reload.`);
        setRunning(false);
      }
    };

    start();

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [running, token]);

  const state = result?.state;

  return (
    <div style={styles.page}>
      <h1 style={styles.heading}>SmartBin Camera</h1>

      <div style={styles.viewport}>
        <video ref={videoRef} playsInline muted style={{ ...styles.video, display: running ? "block" : "none" }} />
        {!running && (
          <div style={styles.idle}>
            <p style={{ margin: "0 0 16px" }}>Point the back camera at the dustbin, then tap Start.</p>
            <button onClick={() => setRunning(true)} style={styles.startBtn}>▶ Start</button>
          </div>
        )}
      </div>

      {running && (
        <button onClick={() => setRunning(false)} style={styles.stopBtn}>⏹ Stop</button>
      )}

      {state && (
        <div style={{ ...styles.result, borderColor: STATE_COLOR[state] }}>
          <div style={{ ...styles.resultState, color: STATE_COLOR[state] }}>{STATE_LABEL[state]}</div>
          <div style={styles.resultFill}>{result.fillLevel}% full</div>
        </div>
      )}

      {error && <p style={styles.error}>{error}</p>}
      {running && <p style={styles.meta}>Frames sent: {sentCount} (every 2 seconds)</p>}

      <canvas ref={canvasRef} style={{ display: "none" }} />
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "#0f172a",
    color: "#f8fafc",
    fontFamily: "system-ui, sans-serif",
    padding: "16px",
    textAlign: "center",
  },
  heading: { fontSize: "18px", margin: "0 0 12px" },
  viewport: {
    width: "100%",
    aspectRatio: "3 / 4",
    maxHeight: "70vh",
    background: "#020617",
    borderRadius: "12px",
    overflow: "hidden",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  video: { width: "100%", height: "100%", objectFit: "cover" },
  idle: { padding: "24px", fontSize: "14px", color: "#cbd5e1" },
  startBtn: {
    padding: "12px 28px",
    background: "#16a34a",
    color: "#fff",
    border: "none",
    borderRadius: "10px",
    fontSize: "16px",
    fontWeight: "700",
  },
  stopBtn: {
    marginTop: "12px",
    padding: "8px 18px",
    background: "#334155",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    fontSize: "14px",
  },
  result: {
    marginTop: "16px",
    padding: "14px",
    borderRadius: "12px",
    border: "2px solid",
    background: "#1e293b",
  },
  resultState: { fontSize: "28px", fontWeight: "800" },
  resultFill: { fontSize: "15px", color: "#e2e8f0", marginTop: "4px" },
  error: { marginTop: "12px", color: "#fca5a5", fontSize: "14px" },
  meta: { marginTop: "10px", color: "#94a3b8", fontSize: "12px" },
};
