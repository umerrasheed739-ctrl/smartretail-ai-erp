const express = require("express");
const multer = require("multer");
const { AppError } = require("../middleware/errorMiddleware");
const {
  scanInvoice,
  copilotQuery,
  getDemandForecast,
} = require("../controllers/aiController");

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new AppError(
          400,
          "Invalid file type. Only JPEG, PNG, and WebP invoice images are allowed."
        )
      );
    }
    cb(null, true);
  },
});

const router = express.Router();

router.post("/scan-invoice", upload.single("invoice_image"), scanInvoice);
router.post("/copilot", copilotQuery);
router.get("/forecast", getDemandForecast);

module.exports = router;
