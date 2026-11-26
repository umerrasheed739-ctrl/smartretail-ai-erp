const express = require("express");

const {
  createPurchase,
  getPurchases,
  getPurchaseById,
} = require("../controllers/purchaseController");

const router = express.Router();

router.post("/", createPurchase);
router.get("/", getPurchases);
router.get("/:id", getPurchaseById);

module.exports = router;