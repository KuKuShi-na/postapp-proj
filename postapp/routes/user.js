const express = require("express");
const router = express.Router();
const User = require("../models/User");

// SEARCH USERS (FIXED)
router.get("/search", async (req, res) => {
  const q = req.query.q;

  const users = await User.find({
    username: { $regex: q, $options: "i" }
  }).select("_id username");

  res.json(users);
});

// GET USER BY ID
router.get("/:id", async (req, res) => {
  const user = await User.findById(req.params.id).select("_id username");
  res.json(user);
});

module.exports = router;