const os = require("os");
const jwt = require("jsonwebtoken");
const Bin = require("../models/Bin");
const { liveDetectBin } = require("./binController");

const LINK_HOURS = 12;

// First non-internal IPv4 address, so the phone can reach this PC on the same Wi-Fi
const lanAddress = () => {
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const net of nets || []) {
      const isIPv4 = net.family === "IPv4" || net.family === 4;
      if (isIPv4 && !net.internal) return net.address;
    }
  }
  return "localhost";
};

// @route  POST /api/camera/link
// @access Admin. Creates a link the phone opens; it needs no login.
const createCameraLink = async (req, res) => {
  try {
    const { binId } = req.body;
    const bin = await Bin.findById(binId);
    if (!bin) return res.status(404).json({ message: "Bin not found" });

    const token = jwt.sign({ binId: bin._id.toString(), purpose: "phone-camera" }, process.env.JWT_SECRET, {
      expiresIn: `${LINK_HOURS}h`,
    });

    const base = process.env.PUBLIC_CLIENT_URL || `https://${lanAddress()}:${process.env.CLIENT_PORT || 5173}`;
    res.json({
      url: `${base}/cam/${token}`,
      expiresInHours: LINK_HOURS,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @route  POST /api/camera/frame
// @access Camera link token (sent as Bearer). Used by the phone page every few seconds.
const submitCameraFrame = (req, res) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: "Camera link is invalid or expired" });
  }
  if (payload.purpose !== "phone-camera") {
    return res.status(401).json({ message: "Camera link is invalid or expired" });
  }

  // Reuse the standard live-detect handler for the bin in the token
  req.params.id = payload.binId;
  req.body = { imageBase64: req.body?.imageBase64, source: "phone_cctv" };
  return liveDetectBin(req, res);
};

module.exports = { createCameraLink, submitCameraFrame };
