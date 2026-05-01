const express = require("express");
const router = express.Router();
const User = require("../models/User");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

// SIGNUP
router.post("/signup", async (req, res) => {
  try {
    const { username, password } = req.body;

    const exists = await User.findOne({ username });
    if (exists) return res.status(400).json("User already exists");

    const hashed = await bcrypt.hash(password, 10);

    const user = await User.create({
      username,
      password: hashed
    });

    res.json({
      message: "User created",
      userId: user._id,
      username: user.username
    });

  } catch (err) {
    res.status(500).json(err.message);
  }
});

// LOGIN
router.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body;

    const user = await User.findOne({ username });
    if (!user) return res.status(400).json("User not found");

    if (user.banned) return res.status(403).json("Your account has been banned.");

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(400).json("Wrong password");

    const token = jwt.sign(
      { id: user._id, username: user.username },
      process.env.JWT_SECRET
    );

    res.json({
      token,
      userId: user._id,
      username: user.username,
      banned: user.banned || false
    });

  } catch (err) {
    res.status(500).json(err.message);
  }
});

module.exports = router;