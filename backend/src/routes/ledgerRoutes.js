const express = require("express");

const {
  addCustomerPayment,
  addVendorPayment,
  getCustomerLedger,
  getVendorLedger,
  downloadCustomerLedgerPdf,
downloadVendorLedgerPdf,
} = require("../controllers/ledgerController");

const router = express.Router();

router.post("/customer-payment", addCustomerPayment);
router.post("/vendor-payment", addVendorPayment);

router.get("/customer/:customerId", getCustomerLedger);
router.get("/vendor/:vendorId", getVendorLedger);

router.get("/customer/:customerId/pdf", downloadCustomerLedgerPdf);
router.get("/vendor/:vendorId/pdf", downloadVendorLedgerPdf);

module.exports = router;