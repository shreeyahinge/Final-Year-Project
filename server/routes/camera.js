const express = require("express");
const router = express.Router();
const { createCameraLink, submitCameraFrame } = require("../controllers/cameraController");
const { protect, authorise } = require("../middleware/authMiddleware");

router.post("/link", protect, authorise("admin"), createCameraLink);
router.post("/frame", submitCameraFrame);

module.exports = router;
