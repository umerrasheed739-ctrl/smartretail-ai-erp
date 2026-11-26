const express = require("express");

const {
  getStockReport,
  getLowStockProducts,
} = require("../controllers/stockController");

const router = express.Router();

router.get("/report", getStockReport);
router.get("/low", getLowStockProducts);

module.exports = router;