const Task = require("../models/Task");

// A bin with an open task created in this window counts as already reported
const DUPLICATE_WINDOW_MS = 30 * 60 * 1000;
const OPEN_STATUSES = ["pending", "in_progress"];

// Most recent open task for a bin created in the last 30 minutes, or null
const findRecentOpenTask = (binId) =>
  Task.findOne({
    bin: binId,
    status: { $in: OPEN_STATUSES },
    createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
  }).sort({ createdAt: -1 });

// Count one more report on a task. Pass a report id to also link that report.
// Returns the updated task.
const mergeIntoTask = (taskId, reportId = null) => {
  const update = { $inc: { reportCount: 1 } };
  if (reportId) update.$push = { linkedReports: reportId };
  return Task.findByIdAndUpdate(taskId, update, { new: true });
};

module.exports = { DUPLICATE_WINDOW_MS, OPEN_STATUSES, findRecentOpenTask, mergeIntoTask };
