require("dotenv").config();
const express = require("express");
const http = require("http");
const mongoose = require("mongoose");
const { Server } = require("socket.io");

const Post = require("./models/Post");
const Group = require("./models/Group");
const User = require("./models/User");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const userSockets = new Map();
const privateChats = {};
const reports = [];
const ownerSocketIds = new Set();

function sendReportsToOwners() {
  const reportData = reports.map(r => ({ ...r }));
  ownerSocketIds.forEach(socketId => {
    io.to(socketId).emit("updateReports", reportData);
  });
}

async function getGroupList(userId) {
  const groups = await Group.find().sort({ createdAt: -1 });
  return groups.map(group => ({
    _id: group._id,
    name: group.name,
    membersCount: (group.members || []).length,
    isMember: userId ? (group.members || []).map(String).includes(String(userId)) : false,
    createdBy: group.createdBy,
    createdByName: group.createdByName,
    isOwnerGroup: userId ? String(group.createdBy) === String(userId) : false
  }));
}

async function isUserBanned(userId) {
  if (!userId) return false;
  const user = await User.findById(userId);
  return user ? user.banned : false;
}

// middleware
app.use(express.json());
app.use(express.static("public"));

// 🔥 MONGODB FIX (YOUR ERROR WAS HERE)
mongoose.connect(process.env.MONGO_URI)
.then(async () => {
  console.log("MongoDB Connected");

  const legacyPosts = await Post.find({
    $or: [
      { user: { $exists: true } },
      { "comments.user": { $exists: true } }
    ]
  });

  if (legacyPosts.length) {
    console.log(`Migrating ${legacyPosts.length} legacy post(s)`);
    for (const post of legacyPosts) {
      if (post.user && !post.username) {
        post.username = post.user;
      }

      if (post.comments && post.comments.length) {
        post.comments = post.comments.map(comment => ({
          username: comment.username || comment.user,
          text: comment.text
        }));
      }

      await post.save();
    }
  }
})
.catch(err => console.log("Mongo Error:", err));

// AUTH ROUTES
app.use("/api/auth", require("./routes/auth"));
app.use("/api/user", require("./routes/user"));

// SOCKET
io.on("connection", async (socket) => {
  console.log("User connected");

  // send posts
  socket.emit("init", await Post.find().sort({ createdAt: -1 }));

  // new post
  socket.on("newPost", async (data) => {
    const userId = data.userId;
    if (await isUserBanned(userId)) {
      socket.emit("postResponse", { success: false, message: "Banned users cannot create posts." });
      return;
    }

    const postData = {
      username: data.username || data.user,
      userId: userId,
      text: data.text
    };

    await Post.create(postData);
    io.emit("updatePosts", await Post.find().sort({ createdAt: -1 }));
  });

  // like - one per user
  socket.on("like", async (data) => {
    const postId = data.postId || data;
    const userId = data.userId;

    if (!postId || !userId) return;
    if (await isUserBanned(userId)) return;

    const post = await Post.findById(postId);
    if (!post) return;

    // Check if user already liked
    const hasLiked = post.likedBy.includes(userId);

    if (hasLiked) {
      // Unlike
      await Post.findByIdAndUpdate(postId, {
        $pull: { likedBy: userId },
        $inc: { likes: -1 }
      });
    } else {
      // Like
      await Post.findByIdAndUpdate(postId, {
        $push: { likedBy: userId },
        $inc: { likes: 1 }
      });
    }

    io.emit("updatePosts", await Post.find().sort({ createdAt: -1 }));
  });

  // delete post
  socket.on("deletePost", async (data) => {
    const postId = data.postId;
    const userId = data.userId;

    if (!postId || !userId) return;
    if (await isUserBanned(userId)) return;

    const post = await Post.findById(postId);
    if (!post) return;

    const isOwnerUser = socket.username === "Owner";
    if (!isOwnerUser && post.userId !== userId) {
      return;
    }

    await Post.findByIdAndDelete(postId);
    io.emit("updatePosts", await Post.find().sort({ createdAt: -1 }));
  });

  // update post
  socket.on("updatePost", async (data) => {
    const postId = data.postId;
    const userId = data.userId;
    const text = data.text;

    if (!postId || !userId || !text) return;
    if (await isUserBanned(userId)) return;

    const post = await Post.findById(postId);
    if (!post) return;

    const isOwnerUser = socket.username === "Owner";
    if (!isOwnerUser && post.userId !== userId) {
      return;
    }

    await Post.findByIdAndUpdate(postId, { text });
    io.emit("updatePosts", await Post.find().sort({ createdAt: -1 }));
  });

  // comment
 socket.on("comment", async (data) => {
  const postId = data.postId || data.id;
  const userId = data.userId;
  const username = data.username || data.comment?.user;
  const text = data.text || data.comment?.text;

  if (!postId || !username || !text || !userId) return;
  if (await isUserBanned(userId)) return;

  await Post.findByIdAndUpdate(postId, {
    $push: {
      comments: {
        username,
        text
      }
    }
  });

  const posts = await Post.find().sort({ createdAt: -1 });
  io.emit("updatePosts", posts);
});

  socket.on("userConnected", (data) => {
    if (!data || !data.userId) return;
    socket.userId = data.userId.toString();
    socket.username = data.username || "";
    userSockets.set(socket.userId, socket.id);
    if (socket.username === "Owner") {
      ownerSocketIds.add(socket.id);
      socket.emit("updateReports", reports);
    }
  });

  socket.on("requestFeed", async () => {
    socket.emit("updatePosts", await Post.find().sort({ createdAt: -1 }));
  });

  socket.on("getGroups", async () => {
    socket.emit("updateGroups", await getGroupList(socket.userId));
  });

  socket.on("searchGroups", async (query) => {
    const groups = await Group.find({ name: { $regex: query || "", $options: "i" } }).sort({ createdAt: -1 });
    socket.emit("updateGroups", groups.map(group => ({
      _id: group._id,
      name: group.name,
      membersCount: (group.members || []).length,
      isMember: socket.userId ? (group.members || []).map(String).includes(String(socket.userId)) : false,
      createdBy: group.createdBy,
      createdByName: group.createdByName,
      isOwnerGroup: socket.userId ? String(group.createdBy) === String(socket.userId) : false
    })));
  });

  socket.on("getGroupChat", async (data) => {
    const { groupId } = data || {};
    if (!groupId) {
      socket.emit("groupChatResponse", { success: false, message: "Group is required." });
      return;
    }

    const group = await Group.findById(groupId);
    if (!group) {
      socket.emit("groupChatResponse", { success: false, message: "Group not found." });
      return;
    }

    const groupMembers = group.members || [];
    const bannedMembers = group.bannedMembers || [];
    const isOwnerUser = socket.username === "Owner";
    if (!isOwnerUser && bannedMembers.map(String).includes(String(socket.userId))) {
      socket.emit("groupChatResponse", { success: false, message: "You are banned from that group." });
      return;
    }

    if (!isOwnerUser && !groupMembers.map(String).includes(String(socket.userId))) {
      socket.emit("groupChatResponse", { success: false, message: "You must join the group to chat." });
      return;
    }

    socket.emit("groupChatHistory", { groupId, messages: group.messages || [] });
  });

  socket.on("sendGroupChatMessage", async (data) => {
    const { groupId, userId, username, text } = data || {};
    if (!groupId || !userId || !username || !text) {
      socket.emit("groupChatResponse", { success: false, message: "Group, user, and message are required." });
      return;
    }

    if (await isUserBanned(userId)) {
      socket.emit("groupChatResponse", { success: false, message: "Banned users cannot send messages." });
      return;
    }

    const group = await Group.findById(groupId);
    if (!group) {
      socket.emit("groupChatResponse", { success: false, message: "Group not found." });
      return;
    }

    const groupMembers = group.members || [];
    const bannedMembers = group.bannedMembers || [];
    const isOwnerUser = socket.username === "Owner";
    if (!isOwnerUser && bannedMembers.map(String).includes(String(userId))) {
      socket.emit("groupChatResponse", { success: false, message: "You are banned from that group." });
      return;
    }

    if (!isOwnerUser && !groupMembers.map(String).includes(String(userId))) {
      socket.emit("groupChatResponse", { success: false, message: "You must join the group to chat." });
      return;
    }

    const message = {
      userId,
      username,
      text,
      createdAt: new Date()
    };

    group.messages = (group.messages || []).concat(message);
    await group.save();

    const groupSockets = (group.members || []).map(id => userSockets.get(String(id))).filter(Boolean);
    if (groupSockets.length) {
      groupSockets.forEach(socketId => {
        io.to(socketId).emit("groupChatUpdate", { groupId, message });
      });
    }

    socket.emit("groupChatResponse", { success: true });
  });

  socket.on("createGroup", async (data) => {
    const { name, password, userId, username } = data;
    if (!name || !password || !userId) {
      socket.emit("groupResponse", { success: false, message: "Group name, password, and user are required." });
      return;
    }    if (await isUserBanned(userId)) {
      socket.emit("groupResponse", { success: false, message: "Banned users cannot create groups." });
      return;
    }
    const existing = await Group.findOne({ name });
    if (existing) {
      socket.emit("groupResponse", { success: false, message: "A group with that name already exists." });
      return;
    }

    const hashed = await require("bcrypt").hash(password, 10);
    const group = await Group.create({ name, password: hashed, createdBy: userId, createdByName: username || "Unknown", members: [userId], bannedMembers: [] });

    socket.emit("groupResponse", { success: true, message: "Group created successfully.", group: { _id: group._id, name: group.name, membersCount: group.members.length, isMember: true, createdBy: group.createdBy, createdByName: group.createdByName } });
    io.emit("updateGroups", await getGroupList(socket.userId));
  });

  socket.on("joinGroup", async (data) => {
    const { groupId, password, userId } = data;
    if (!groupId || !userId) {
      socket.emit("groupResponse", { success: false, message: "Group and user are required." });
      return;
    }
    if (await isUserBanned(userId)) {
      socket.emit("groupResponse", { success: false, message: "Banned users cannot join groups." });
      return;
    }

    const group = await Group.findById(groupId);
    if (!group) {
      socket.emit("groupResponse", { success: false, message: "Group not found." });
      return;
    }

    const groupMembers = group.members || [];
    const bannedMembers = group.bannedMembers || [];
    const isOwnerUser = socket.username === "Owner";
    if (!isOwnerUser && bannedMembers.map(String).includes(String(userId))) {
      socket.emit("groupResponse", { success: false, message: "You are banned from this group." });
      return;
    }

    if (!isOwnerUser) {
      const match = await require("bcrypt").compare(password || "", group.password);
      if (!match) {
        socket.emit("groupResponse", { success: false, message: "Incorrect group password." });
        return;
      }
    }

    if (!groupMembers.map(String).includes(String(userId))) {
      group.members = groupMembers.concat(userId);
      await group.save();
    }

    socket.emit("groupResponse", { success: true, message: `Joined group '${group.name}'.` });
    io.emit("updateGroups", await getGroupList(socket.userId));
  });

  socket.on("sendReport", async (data) => {
    const { userId, username, text } = data || {};
    if (!userId || !username || !text || !text.trim()) {
      socket.emit("reportSubmitted", { success: false, message: "Report text is required." });
      return;
    }

    if (await isUserBanned(userId)) {
      socket.emit("reportSubmitted", { success: false, message: "Banned users cannot send reports." });
      return;
    }

    const report = {
      id: new mongoose.Types.ObjectId().toString(),
      userId,
      username,
      text: text.trim(),
      createdAt: new Date()
    };
    reports.push(report);
    sendReportsToOwners();
    socket.emit("reportSubmitted", { success: true, message: "Report sent to Owner." });
  });

  socket.on("deleteGroup", async (data) => {
    const { groupId, userId } = data;
    if (!groupId || !userId) {
      return;
    }

    const group = await Group.findById(groupId);
    if (!group) return;

    const isOwnerUser = socket.username === "Owner";
    if (!isOwnerUser && group.createdBy !== userId) {
      return;
    }

    await Group.findByIdAndDelete(groupId);
    socket.emit("groupResponse", { success: true, message: `Deleted group '${group?.name || ''}'.` });
    io.emit("updateGroups", await getGroupList(socket.userId));
  });

  socket.on("changeGroupPassword", async (data) => {
    const { groupId, newPassword, userId } = data;
    if (!groupId || !newPassword || !userId) {
      socket.emit("groupResponse", { success: false, message: "Group, new password, and user are required." });
      return;
    }

    const group = await Group.findById(groupId);
    if (!group) {
      socket.emit("groupResponse", { success: false, message: "Group not found." });
      return;
    }

    const isOwnerUser = socket.username === "Owner";
    if (!isOwnerUser && group.createdBy !== userId) {
      socket.emit("groupResponse", { success: false, message: "Only the group owner can change the password." });
      return;
    }

    group.password = await require("bcrypt").hash(newPassword, 10);
    await group.save();
    socket.emit("groupResponse", { success: true, message: "Group password changed." });
    io.emit("updateGroups", await getGroupList(socket.userId));
  });

  socket.on("banGroupMember", async (data) => {
    const { groupId, memberUsername, userId } = data;
    if (!groupId || !memberUsername || !userId) {
      socket.emit("groupResponse", { success: false, message: "Group, member, and user are required." });
      return;
    }

    const group = await Group.findById(groupId);
    if (!group) {
      socket.emit("groupResponse", { success: false, message: "Group not found." });
      return;
    }

    const groupMembers = group.members || [];
    const bannedMembers = group.bannedMembers || [];
    const isOwnerUser = socket.username === "Owner";
    if (!isOwnerUser && group.createdBy !== userId) {
      socket.emit("groupResponse", { success: false, message: "Only the group owner can ban members." });
      return;
    }

    const target = await User.findOne({ username: memberUsername });
    if (!target) {
      socket.emit("groupResponse", { success: false, message: "Member not found." });
      return;
    }

    if (!bannedMembers.map(String).includes(String(target._id))) {
      group.bannedMembers = bannedMembers.concat(target._id);
    }
    group.members = groupMembers.filter(id => String(id) !== String(target._id));
    await group.save();

    socket.emit("groupResponse", { success: true, message: `Member '${memberUsername}' banned from group.` });
    io.emit("updateGroups", await getGroupList(socket.userId));
  });

  socket.on("unbanGroupMember", async (data) => {
    const { groupId, memberUsername, userId } = data;
    if (!groupId || !memberUsername || !userId) {
      socket.emit("groupResponse", { success: false, message: "Group, member, and user are required." });
      return;
    }

    const group = await Group.findById(groupId);
    if (!group) {
      socket.emit("groupResponse", { success: false, message: "Group not found." });
      return;
    }

    const bannedMembers = group.bannedMembers || [];
    const isOwnerUser = socket.username === "Owner";
    if (!isOwnerUser && group.createdBy !== userId) {
      socket.emit("groupResponse", { success: false, message: "Only the group owner can unban members." });
      return;
    }

    const target = await User.findOne({ username: memberUsername });
    if (!target) {
      socket.emit("groupResponse", { success: false, message: "Member not found." });
      return;
    }

    group.bannedMembers = bannedMembers.filter(id => String(id) !== String(target._id));
    await group.save();

    socket.emit("groupResponse", { success: true, message: `Member '${memberUsername}' unbanned from group.` });
    io.emit("updateGroups", await getGroupList(socket.userId));
  });

  socket.on("banUser", async (data) => {
    const { targetUsername } = data;
    if (!targetUsername) {
      socket.emit("groupResponse", { success: false, message: "Username is required to ban." });
      return;
    }

    if (socket.username !== "Owner") {
      socket.emit("groupResponse", { success: false, message: "Only Owner can ban users." });
      return;
    }

    const target = await User.findOne({ username: targetUsername });
    if (!target) {
      socket.emit("groupResponse", { success: false, message: "User not found." });
      return;
    }

    target.banned = true;
    await target.save();
    socket.emit("groupResponse", { success: true, message: `User '${targetUsername}' banned.` });
  });

  socket.on("unbanUser", async (data) => {
    const { targetUsername } = data;
    if (!targetUsername) {
      socket.emit("groupResponse", { success: false, message: "Username is required to unban." });
      return;
    }

    if (socket.username !== "Owner") {
      socket.emit("groupResponse", { success: false, message: "Only Owner can unban users." });
      return;
    }

    const target = await User.findOne({ username: targetUsername });
    if (!target) {
      socket.emit("groupResponse", { success: false, message: "User not found." });
      return;
    }

    target.banned = false;
    await target.save();
    socket.emit("groupResponse", { success: true, message: `User '${targetUsername}' unbanned.` });
  });

  socket.on("privateMessage", async (data) => {
    const { toUserId, fromUserId, fromUsername, text } = data;
    if (!toUserId || !fromUserId || !text) return;

    const chatKey = [fromUserId, toUserId].sort().join("|");
    if (!privateChats[chatKey]) privateChats[chatKey] = [];

    const message = {
      fromUserId,
      fromUsername,
      text,
      createdAt: new Date()
    };

    privateChats[chatKey].push(message);

    socket.emit("chatMessage", {
      chatWith: toUserId,
      message
    });

    const targetSocketId = userSockets.get(toUserId.toString());
    if (targetSocketId) {
      io.to(targetSocketId).emit("chatMessage", {
        chatWith: fromUserId,
        message
      });
    }
  });

  socket.on("getChatHistory", (data) => {
    const { userId, otherUserId } = data;
    if (!userId || !otherUserId) return;
    const chatKey = [userId, otherUserId].sort().join("|");
    socket.emit("chatHistory", {
      otherUserId,
      history: privateChats[chatKey] || []
    });
  });

  socket.on("getUserPosts", async (userId) => {
    const posts = await Post.find({ userId }).sort({ createdAt: -1 });
    socket.emit("profilePosts", posts);
  });

  socket.on("disconnect", () => {
    if (socket.userId) {
      userSockets.delete(socket.userId);
    }
    if (socket.username === "Owner") {
      ownerSocketIds.delete(socket.id);
    }
  });
});

// START SERVER
server.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});