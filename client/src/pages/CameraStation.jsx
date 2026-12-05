import { useState, useEffect } from "react";
import Navbar from "../components/Navbar";
import API from "../api/axios";
import toast from "react-hot-toast";
import { useSocket } from "../context/SocketContext";

const STATE = {
  empty: { label: "EMPTY", color: "#16a34a", bg: "#dcfce7" },
  halffull: { label: "HALF FULL", color: "#b45309", bg: "#fef3c7" },
  full: { label: "FULL", color: "#dc2626", bg: "#fee2e2" },
};

export default function CameraStation() {
  const { socket } = useSocket();
  const [bins, setBins] = useState([]);
  const [selectedBinId, setSelectedBinId] = useState("");
  const [link, setLink] = useState(null);
  const [frame, setFrame] = useState(null); // latest frame from the phone
  const [lastSeen, setLastSeen] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    API.get("/bins")
      .then((res) => {
        setBins(res.data || []);
        if (res.data?.length) setSelectedBinId(res.data[0]._id);
      })
      .catch(() => toast.error("Failed to load bins"));
  }, []);

  // Live frames from the phone
  useEffect(() => {
    if (!socket) return undefined;
    const onFrame = (data) => {
      if (String(data.binId) !== String(selectedBinId)) return;
      setFrame(data);
      setLastSeen(data.time);
      if (data.state) {
        const label = STATE[data.state]?.label || data.state;
        addLog(`${label} (${data.fillLevel}% full)`, data.state === "full" ? "critical" : "info");
      }
    };
    socket.on("camera_frame", onFrame);
    return () => socket.off("camera_frame", onFrame);
  }, [socket, selectedBinId]);

  // Refresh the "phone connected" indicator every second
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Changing bin clears the old feed
  useEffect(() => {
    setFrame(null);
    setLastSeen(0);
    setLink(null);
  }, [selectedBinId]);

  const addLog = (message, type = "info") => {
    setLogs((prev) => [
      { id: Date.now() + Math.random(), time: new Date().toLocaleTimeString(), message, type },
      ...prev.slice(0, 29),
    ]);
  };

  const createLink = async () => {
    try {
      const res = await API.post("/camera/link", { binId: selectedBinId });
      setLink(res.data);
      addLog(`Phone link created (valid ${res.data.expiresInHours} hours)`, "success");
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not create link");
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link.url);
      toast.success("Link copied. Open it on your phone.");
    } catch {
      toast.error("Copy failed. Select the link and copy it manually.");
    }
  };

  const connected = lastSeen > 0 && now - lastSeen < 6000;
  const bin = bins.find((b) => b._id === selectedBinId);
  const state = frame?.state ? STATE[frame.state] : null;

  return (
    <div style={styles.page}>
      <Navbar />
      <div style={styles.container}>
        <div style={styles.header}>
          <div>
            <h1 style={styles.title}>📹 Live Camera</h1>
            <p style={styles.subtitle}>Open the link on your phone and point its back camera at the bin.</p>
          </div>
          <select value={selectedBinId} onChange={(e) => setSelectedBinId(e.target.value)} style={styles.select}>
            {bins.map((b) => (
              <option key={b._id} value={b._id}>
                {b.binId || "BIN"} — {b.location?.address || b.city}
              </option>
            ))}
          </select>
        </div>

        <div style={styles.linkRow}>
          {!link ? (
            <button onClick={createLink} disabled={!selectedBinId} style={styles.primaryBtn}>
              🔗 Create phone link
            </button>
          ) : (
            <>
              <code style={styles.linkText}>{link.url}</code>
              <button onClick={copyLink} style={styles.primaryBtn}>Copy link</button>
              <button onClick={createLink} style={styles.secondaryBtn}>New link</button>
            </>
          )}
        </div>

        <div style={styles.grid}>
          <div style={styles.card}>
            <div style={styles.cardHeader}>
              <span style={styles.cardTitle}>{bin?.binId || "Bin"} live view</span>
              <span style={{
                ...styles.badge,
                background: connected ? "#dcfce7" : "#fee2e2",
                color: connected ? "#15803d" : "#991b1b",
              }}>
                {connected ? "● Phone connected" : "○ Waiting for phone"}
              </span>
            </div>

            <div style={styles.viewport}>
              {frame ? (
                <img src={frame.imageBase64} alt="Latest frame from phone" style={styles.frame} />
              ) : (
                <p style={styles.placeholder}>No frames yet. Open the link on your phone and tap Start.</p>
              )}
            </div>
          </div>

          <div style={styles.card}>
            <span style={styles.cardTitle}>Prediction</span>
            {state ? (
              <div style={{ ...styles.result, background: state.bg, borderColor: state.color }}>
                <div style={{ ...styles.resultState, color: state.color }}>{state.label}</div>
                <div style={styles.resultMeta}>Fill level: {frame.fillLevel}%</div>
                {frame.confidence != null && (
                  <div style={styles.resultMeta}>Model confidence: {Math.round(frame.confidence * 100)}%</div>
                )}
              </div>
            ) : (
              <div style={styles.emptyResult}>Waiting for the first prediction</div>
            )}
            {bin && (
              <p style={styles.savedLine}>
                Saved bin level: <strong>{bin.fillLevel ?? 0}%</strong>
              </p>
            )}
            <p style={styles.note}>
              A full bin creates a task for the officer automatically.
            </p>

            <div style={styles.logHeader}>
              <span style={styles.cardTitle}>Activity</span>
              <button onClick={() => setLogs([])} style={styles.clearBtn}>Clear</button>
            </div>
            <div style={styles.log}>
              {logs.length === 0 && <div style={styles.logEmpty}>No activity yet</div>}
              {logs.map((l) => (
                <div key={l.id} style={{
                  ...styles.logItem,
                  borderLeftColor: l.type === "critical" ? "#dc2626" : l.type === "success" ? "#16a34a" : "#3b82f6",
                }}>
                  <span style={styles.logTime}>[{l.time}]</span> {l.message}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: { minHeight: "100vh", background: "#f4f6f9" },
  container: { padding: "24px", maxWidth: "1200px", margin: "0 auto" },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "16px",
    marginBottom: "16px",
  },
  title: { fontSize: "22px", fontWeight: "700", color: "#111827", margin: 0 },
  subtitle: { fontSize: "13px", color: "#6b7280", margin: "4px 0 0" },
  select: {
    minWidth: "320px",
    padding: "8px 12px",
    background: "#fff",
    border: "1px solid #d1d5db",
    borderRadius: "8px",
    fontSize: "13px",
  },
  linkRow: {
    display: "flex",
    gap: "10px",
    alignItems: "center",
    flexWrap: "wrap",
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: "12px",
    padding: "14px",
    marginBottom: "16px",
  },
  linkText: {
    flex: 1,
    minWidth: "200px",
    background: "#f9fafb",
    padding: "8px 10px",
    borderRadius: "6px",
    fontSize: "12px",
    wordBreak: "break-all",
  },
  grid: { display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: "16px" },
  card: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: "12px",
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  cardHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" },
  cardTitle: { fontSize: "15px", fontWeight: "700", color: "#111827" },
  badge: { padding: "3px 10px", borderRadius: "12px", fontSize: "12px", fontWeight: "700" },
  viewport: {
    background: "#0f172a",
    borderRadius: "10px",
    minHeight: "380px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  frame: { width: "100%", height: "auto", maxHeight: "480px", objectFit: "contain" },
  placeholder: { color: "#94a3b8", fontSize: "14px", padding: "20px", textAlign: "center" },
  result: { padding: "16px", borderRadius: "10px", border: "2px solid" },
  resultState: { fontSize: "30px", fontWeight: "800" },
  resultMeta: { fontSize: "13px", color: "#374151", marginTop: "4px" },
  emptyResult: {
    padding: "24px",
    borderRadius: "10px",
    background: "#f9fafb",
    color: "#6b7280",
    fontSize: "13px",
    textAlign: "center",
  },
  savedLine: { fontSize: "13px", color: "#374151", margin: 0 },
  note: { fontSize: "12px", color: "#6b7280", margin: 0 },
  logHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "4px" },
  clearBtn: { background: "none", border: "none", color: "#6b7280", fontSize: "12px", cursor: "pointer" },
  log: {
    height: "200px",
    overflowY: "auto",
    background: "#0f172a",
    borderRadius: "8px",
    padding: "8px",
    fontFamily: "monospace",
    fontSize: "11px",
  },
  logEmpty: { color: "#64748b", padding: "4px" },
  logItem: { padding: "4px 6px", marginBottom: "4px", color: "#e2e8f0", borderLeft: "3px solid #3b82f6" },
  logTime: { color: "#94a3b8" },
  primaryBtn: {
    padding: "9px 16px",
    background: "#166534",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
  },
  secondaryBtn: {
    padding: "9px 16px",
    background: "#fff",
    color: "#374151",
    border: "1px solid #d1d5db",
    borderRadius: "8px",
    fontSize: "13px",
    cursor: "pointer",
  },
};
