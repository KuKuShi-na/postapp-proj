const mongoose = require('mongoose');

const groupSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  createdBy: { type: String, required: true },
  createdByName: { type: String, required: true },
  members: [{ type: String }],
  bannedMembers: [{ type: String }],
  messages: [
    {
      userId: String,
      username: String,
      text: String,
      createdAt: { type: Date, default: Date.now }
    }
  ]
}, { timestamps: true });

module.exports = mongoose.model('Group', groupSchema);
