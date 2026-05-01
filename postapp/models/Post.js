const mongoose = require("mongoose");

const postSchema = new mongoose.Schema({
  username: String,   // 👈 use THIS instead of "user"
  userId: String,
  text: String,
  likes: { type: Number, default: 0 },
  likedBy: [{ type: String }],

  comments: [
    {
      username: String,   // 👈 FIX HERE TOO
      text: String
    }
  ]
}, { timestamps: true });

module.exports = mongoose.model("Post", postSchema);