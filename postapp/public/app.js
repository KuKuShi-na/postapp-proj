const socket = io();

let usernameInput;
let passwordInput;
let postText;
let searchInput;
let results;
let feed;
let userInfo;
let postSection;

let currentUser = {};
let profileMode = false;
let profileUser = null;
let currentChatUserId = null;
let currentGroupId = null;
let currentGroupName = null;
let profileSection;
let profileTitle;
let profileSubtitle;
let chatSection;
let chatHeader;
let chatMessagesContainer;
let chatInput;
let groupSearchInput;
let groupNameInput;
let groupPasswordInput;
let groupsList;
let groupMessage;
let groupChatSection;
let groupChatTitle;
let groupChatMessages;
let groupChatInput;
let groupChatError;
let reportButtonContainer;
let reportPanel;
let reportsList;

document.addEventListener("DOMContentLoaded", () => {
  usernameInput = document.getElementById("username");
  passwordInput = document.getElementById("password");
  postText = document.getElementById("postText");
  searchInput = document.getElementById("searchInput");
  results = document.getElementById("results");
  feed = document.getElementById("feed");
  userInfo = document.getElementById("user-info");
  postSection = document.getElementById("post-section");
  profileSection = document.getElementById("profile-section");
  profileTitle = document.getElementById("profile-title");
  profileSubtitle = document.getElementById("profile-subtitle");
  chatSection = document.getElementById("chat-section");
  chatHeader = document.getElementById("chat-header");
  chatMessagesContainer = document.getElementById("chat-messages");
  chatInput = document.getElementById("chat-input");
  groupSearchInput = document.getElementById("group-search-input");
  groupNameInput = document.getElementById("group-name-input");
  groupPasswordInput = document.getElementById("group-password-input");
  groupsList = document.getElementById("groups-list");
  groupMessage = document.getElementById("group-message");
  groupChatSection = document.getElementById("group-chat-section");
  groupChatTitle = document.getElementById("group-chat-title");
  groupChatMessages = document.getElementById("group-chat-messages");
  groupChatInput = document.getElementById("group-chat-input");
  groupChatError = document.getElementById("group-chat-error");
  reportButtonContainer = document.getElementById("report-button-container");
  reportPanel = document.getElementById("report-panel");
  reportsList = document.getElementById("reports-list");

  socket.emit("getGroups");

  // Close menu when clicking outside
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".post-menu-wrapper")) {
      document.querySelectorAll(".post-menu").forEach(m => {
        m.style.display = "none";
      });
    }
  });
});

// SIGNUP
async function signup() {
  const res = await fetch("/api/auth/signup", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({
      username: usernameInput.value,
      password: passwordInput.value
    })
  });

  if (!res.ok) {
    const message = await res.text();
    return alert("Signup failed: " + message);
  }

  const data = await res.json();
  currentUser = {
    username: data.username,
    userId: data.userId,
    banned: data.banned || false
  };

  updateUI();
  registerSocketUser();
  alert("Signup successful. Logged in as " + currentUser.username);
}

// LOGIN
async function login() {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({
      username: usernameInput.value,
      password: passwordInput.value
    })
  });

  const data = await res.json();
  if (!res.ok) {
    return alert("Login failed: " + data);
  }

  currentUser = {
    username: data.username,
    userId: data.userId,
    banned: data.banned || false
  };
  
  updateUI();
  registerSocketUser();
  alert("Logged in as " + currentUser.username);
}

function registerSocketUser() {
  if (currentUser.userId) {
    socket.emit("userConnected", { userId: currentUser.userId, username: currentUser.username });
    socket.emit("getGroups");
  }
}

function updateUI() {
  if (currentUser.username) {
    document.getElementById("auth-section").style.display = "none";
    postSection.style.display = "block";
    userInfo.innerHTML = `👤 ${currentUser.username}${currentUser.banned ? ' (BANNED)' : ''}`;
    const ownerPanel = document.getElementById("owner-admin-panel");
    if (ownerPanel) {
      ownerPanel.style.display = currentUser.username === "Owner" ? "block" : "none";
    }
    if (reportButtonContainer) {
      reportButtonContainer.innerHTML = currentUser.username === "Owner" ? "" : `<button class=\"btn btn-secondary\" onclick=\"openReportPrompt()\">Report Owner</button>`;
    }
    if (reportPanel) {
      reportPanel.style.display = currentUser.username === "Owner" ? "block" : "none";
    }
  } else {
    document.getElementById("auth-section").style.display = "block";
    postSection.style.display = "none";
    userInfo.innerHTML = "";
    if (reportButtonContainer) {
      reportButtonContainer.innerHTML = "";
    }
    const ownerPanel = document.getElementById("owner-admin-panel");
    if (ownerPanel) {
      ownerPanel.style.display = "none";
    }
    if (reportPanel) {
      reportPanel.style.display = "none";
    }
  }
}

function openReportPrompt() {
  if (!currentUser.userId) {
    return alert("Please log in to report.");
  }
  if (currentUser.username === "Owner") {
    return alert("Owner cannot report themselves.");
  }

  const text = prompt("Describe the issue for Owner:");
  if (!text || !text.trim()) return;

  socket.emit("sendReport", {
    userId: currentUser.userId,
    username: currentUser.username,
    text: text.trim()
  });
}

function renderReports(reports = []) {
  if (!reportsList) return;
  if (!reports.length) {
    reportsList.innerHTML = `<div class="report-empty">No reports yet.</div>`;
    return;
  }

  reportsList.innerHTML = reports.map(report => `
    <div class="report-item">
      <div class="report-header">
        <span class="report-user">${report.username}</span>
        <span class="report-time">${new Date(report.createdAt).toLocaleString()}</span>
      </div>
      <div class="report-text">${report.text}</div>
    </div>
  `).join("");
}

function createGroup() {
  if (!currentUser.userId) {
    return alert("Please log in to create a group.");
  }
  if (currentUser.banned) {
    return alert("Banned users cannot create groups.");
  }

  const name = groupNameInput.value.trim();
  const password = groupPasswordInput.value.trim();

  if (!name || !password) {
    return alert("Please enter both a group name and password.");
  }

  socket.emit("createGroup", {
    name,
    password,
    userId: currentUser.userId,
    username: currentUser.username
  });
}

function searchGroups() {
  const query = groupSearchInput.value;
  socket.emit("searchGroups", query);
}

function joinGroup(groupId) {
  if (!currentUser.userId) {
    return alert("Please log in to join a group.");
  }
  if (currentUser.banned) {
    return alert("Banned users cannot join groups.");
  }

  const password = currentUser.username === "Owner" ? "" : prompt("Enter the group password:");
  if (currentUser.username !== "Owner" && !password) return;

  socket.emit("joinGroup", {
    groupId,
    password,
    userId: currentUser.userId
  });
}

function deleteGroup(groupId) {
  if (!currentUser.userId) {
    return alert("Please log in to delete a group.");
  }

  if (!confirm("Delete this group permanently?")) return;

  socket.emit("deleteGroup", {
    groupId,
    userId: currentUser.userId
  });
}

function manageGroup(groupId, creatorName) {
  const action = prompt(`Manage group '${creatorName}'. Enter action: change-password, ban, unban`);
  if (!action) return;

  if (action === "change-password") {
    const newPassword = prompt("New group password:");
    if (!newPassword) return;
    socket.emit("changeGroupPassword", { groupId, newPassword, userId: currentUser.userId });
    return;
  }

  if (action === "ban") {
    const memberUsername = prompt("Enter member username to ban:");
    if (!memberUsername) return;
    socket.emit("banGroupMember", { groupId, memberUsername, userId: currentUser.userId });
    return;
  }

  if (action === "unban") {
    const memberUsername = prompt("Enter member username to unban:");
    if (!memberUsername) return;
    socket.emit("unbanGroupMember", { groupId, memberUsername, userId: currentUser.userId });
    return;
  }

  alert("Unknown action.");
}

function banUser() {
  if (!currentUser.userId) {
    return alert("Please log in to ban a user.");
  }

  const targetUsername = prompt("Enter username to ban:");
  if (!targetUsername) return;
  socket.emit("banUser", { targetUsername });
}

function unbanUser() {
  if (!currentUser.userId) {
    return alert("Please log in to unban a user.");
  }

  const targetUsername = prompt("Enter username to unban:");
  if (!targetUsername) return;
  socket.emit("unbanUser", { targetUsername });
}

function renderGroups(groups) {
  if (!groupsList) return;
  groupsList.innerHTML = groups.map(group => `
    <div class="group-card">
      <div>
        <div class="group-name">${group.name} ${group.isOwnerGroup ? '<span class="group-owner-label">OWNER</span>' : ''}</div>
        <div class="group-meta">${group.membersCount} members · Created by <span class="group-owner-small">${group.createdByName || 'Unknown'}</span></div>
      </div>
      <div class="group-actions">
        ${group.isMember ? `<button class="btn btn-primary btn-small" onclick="selectGroup('${group._id}', '${String(group.name).replace(/'/g, "\\'").replace(/"/g, '&quot;')}')">Chat</button>` : `<button class="btn btn-secondary btn-small" onclick="joinGroup('${group._id}')">Join</button>`}
        ${(currentUser.username === 'Owner' || group.isOwnerGroup) ? `<button class="btn btn-primary btn-small" onclick="manageGroup('${group._id}', '${group.createdByName || ''}')">Manage</button>` : ''}
        ${(currentUser.username === 'Owner' || group.isOwnerGroup) ? `<button class="btn btn-secondary btn-small" onclick="deleteGroup('${group._id}')">Delete</button>` : ''}
      </div>
    </div>
  `).join("");
}

function handleGroupResponse(data) {
  if (!groupMessage) return;
  if (!data) return;

  groupMessage.textContent = data.message || "";
  groupMessage.className = data.success ? "group-message success" : "group-message error";

  if (data.success) {
    groupNameInput.value = "";
    groupPasswordInput.value = "";
    socket.emit("getGroups");
    if (data.group) {
      selectGroup(data.group._id, data.group.name);
    }
  }
}

function viewProfile(id) {
  if (!id) return;
  socket.emit("getUserPosts", id);

  fetch(`/api/user/${id}`)
    .then(res => res.json())
    .then(user => {
      profileMode = true;
      profileUser = user;
      profileSection.style.display = "block";
      profileTitle.textContent = `Profile: ${user.username}`;
      profileSubtitle.textContent = `Showing all posts by ${user.username}`;
      const chatBtn = document.getElementById("chat-btn");
      if (!currentUser.userId || currentUser.userId === user._id) {
        chatBtn.style.display = "none";
      } else {
        chatBtn.style.display = "inline-flex";
        chatBtn.textContent = `Chat with ${user.username}`;
      }
    })
    .catch(() => {
      alert("Unable to load profile.");
    });
}

function backToFeed() {
  profileMode = false;
  profileUser = null;
  profileSection.style.display = "none";
  chatSection.style.display = "none";
  currentChatUserId = null;
  socket.emit("requestFeed");
}

function selectGroup(groupId, groupName) {
  if (!currentUser.userId) {
    return alert("Please log in to open group chat.");
  }
  if (currentUser.banned) {
    return alert("Banned users cannot join group chat.");
  }
  currentGroupId = groupId;
  currentGroupName = groupName;
  groupChatTitle.textContent = `Group chat: ${groupName}`;
  groupChatSection.style.display = "block";
  groupChatError.textContent = "";
  groupChatMessages.innerHTML = "";
  socket.emit("getGroupChat", { groupId });
}

function sendGroupChatMessage() {
  if (!currentGroupId) {
    return alert("Select a group chat first.");
  }
  if (!currentUser.userId) {
    return alert("Please log in to send group messages.");
  }
  if (currentUser.banned) {
    return alert("Banned users cannot send group messages.");
  }
  const text = groupChatInput.value.trim();
  if (!text) return;

  socket.emit("sendGroupChatMessage", {
    groupId: currentGroupId,
    userId: currentUser.userId,
    username: currentUser.username,
    text
  });
  groupChatInput.value = "";
}

function renderGroupChat(messages = []) {
  if (!groupChatMessages) return;
  groupChatMessages.innerHTML = messages.map(m => `
    <div class="group-chat-message ${m.userId === currentUser.userId ? 'group-chat-self' : ''}">
      <div class="group-chat-author">${m.username}</div>
      <div class="group-chat-text">${m.text}</div>
      <div class="group-chat-time">${new Date(m.createdAt).toLocaleTimeString()}</div>
    </div>
  `).join("");
  groupChatMessages.scrollTop = groupChatMessages.scrollHeight;
}

function appendGroupChatMessage(data) {
  if (!data || !currentGroupId || data.groupId !== currentGroupId) return;
  if (!groupChatMessages) return;
  const m = data.message;
  const messageHtml = `
    <div class="group-chat-message ${m.userId === currentUser.userId ? 'group-chat-self' : ''}">
      <div class="group-chat-author">${m.username}</div>
      <div class="group-chat-text">${m.text}</div>
      <div class="group-chat-time">${new Date(m.createdAt).toLocaleTimeString()}</div>
    </div>
  `;
  groupChatMessages.insertAdjacentHTML('beforeend', messageHtml);
  groupChatMessages.scrollTop = groupChatMessages.scrollHeight;
}

function openChat() {
  if (!currentUser.userId) {
    return alert("Please log in to chat.");
  }
  if (!profileUser) {
    return alert("Select a profile first.");
  }
  if (currentUser.userId === profileUser._id) {
    return alert("You cannot chat with yourself.");
  }

  currentChatUserId = profileUser._id;
  chatHeader.textContent = `Chat with ${profileUser.username}`;
  chatMessagesContainer.innerHTML = "";
  chatSection.style.display = "block";
  socket.emit("getChatHistory", {
    userId: currentUser.userId,
    otherUserId: currentChatUserId
  });
}

function closeChat() {
  chatSection.style.display = "none";
  currentChatUserId = null;
}

function sendChatMessage() {
  const text = chatInput.value.trim();
  if (!text) return;
  if (!currentChatUserId) {
    return alert("Choose someone to chat with first.");
  }

  socket.emit("privateMessage", {
    toUserId: currentChatUserId,
    fromUserId: currentUser.userId,
    fromUsername: currentUser.username,
    text
  });

  chatInput.value = "";
}

function renderChatHistory(history = []) {
  chatMessagesContainer.innerHTML = history.map(message => {
    const author = message.fromUserId === currentUser.userId ? "You" : profileUser?.username || "Friend";
    return `
      <div class="chat-message ${message.fromUserId === currentUser.userId ? 'chat-message-outgoing' : 'chat-message-incoming'}">
        <div class="chat-message-author">${author}</div>
        <div class="chat-message-text">${message.text}</div>
      </div>
    `;
  }).join("");
  chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
}

function renderChatMessage(data) {
  if (!data || !currentChatUserId) return;
  if (data.chatWith !== currentChatUserId) return;

  const message = data.message;
  const isSelf = message.fromUserId === currentUser.userId;
  const messageHtml = `
    <div class="chat-message ${isSelf ? 'chat-message-outgoing' : 'chat-message-incoming'}">
      <div class="chat-message-author">${isSelf ? 'You' : profileUser?.username || 'Friend'}</div>
      <div class="chat-message-text">${message.text}</div>
    </div>
  `;
  chatMessagesContainer.insertAdjacentHTML('beforeend', messageHtml);
  chatMessagesContainer.scrollTop = chatMessagesContainer.scrollHeight;
}

function addPost() {
  if (!currentUser.username) {
    return alert("Please log in before posting.");
  }

  if (!postText.value.trim()) {
    return alert("Please write something before posting.");
  }

  socket.emit("newPost", {
    username: currentUser.username,
    userId: currentUser.userId,
    text: postText.value
  });

  postText.value = "";
}

// SEARCH USERS 🔍
async function searchUser() {
  const q = searchInput.value;

  if (!q.trim()) {
    results.innerHTML = "";
    return;
  }

  const res = await fetch(`/api/user/search?q=${q}`);
  const users = await res.json();

  results.innerHTML = users.map(u => `
    <div class="user-card" onclick="viewProfile('${u._id}')">
      <div class="user-card-avatar">👤</div>
      <div class="user-card-name">${u.username}</div>
    </div>
  `).join("");
}

// LIKE
function like(id) {
  if (!currentUser.userId) {
    return alert("Please log in before liking.");
  }
  if (currentUser.banned) {
    return alert("Banned users cannot like posts.");
  }

  socket.emit("like", {
    postId: id,
    userId: currentUser.userId
  });
}

// DELETE POST
function deletePost(id, userId) {
  if (currentUser.userId !== userId) {
    return alert("You can only delete your own posts.");
  }

  if (confirm("Are you sure you want to delete this post?")) {
    socket.emit("deletePost", {
      postId: id,
      userId: currentUser.userId
    });
  }
  closePostMenu(id);
}

// UPDATE POST
function updatePost(id, userId) {
  if (currentUser.userId !== userId) {
    return alert("You can only update your own posts.");
  }

  const newText = prompt("Edit your post:");
  if (newText && newText.trim()) {
    socket.emit("updatePost", {
      postId: id,
      userId: currentUser.userId,
      text: newText
    });
  }
  closePostMenu(id);
}

// POST MENU
function togglePostMenu(postId) {
  const menu = document.getElementById(`menu-${postId}`);
  if (menu.style.display === "block") {
    menu.style.display = "none";
  } else {
    // Close all other menus
    document.querySelectorAll(".post-menu").forEach(m => {
      if (m.id !== `menu-${postId}`) {
        m.style.display = "none";
      }
    });
    menu.style.display = "block";
  }
}

function closePostMenu(postId) {
  const menu = document.getElementById(`menu-${postId}`);
  if (menu) {
    menu.style.display = "none";
  }
}

// COMMENT
function comment(id) {
  if (!currentUser.username) {
    return alert("Please log in before commenting.");
  }
  if (currentUser.banned) {
    return alert("Banned users cannot comment.");
  }

  const input = document.getElementById("c_" + id);

  if (!input.value.trim()) {
    return alert("Please write a comment.");
  }

  socket.emit("comment", {
    postId: id,
    userId: currentUser.userId,
    username: currentUser.username,
    text: input.value
  });

  input.value = "";
}

// RENDER
socket.on("init", render);
socket.on("updatePosts", render);
socket.on("profilePosts", render);
socket.on("updateGroups", renderGroups);
socket.on("groupResponse", handleGroupResponse);
socket.on("reportSubmitted", (data) => {
  if (!data) return;
  if (data.success) {
    alert(data.message || "Report sent to Owner.");
  } else {
    alert(data.message || "Unable to send report.");
  }
});
socket.on("updateReports", (reports) => {
  renderReports(reports || []);
});
socket.on("chatHistory", (data) => {
  if (!data || !data.otherUserId || data.otherUserId !== currentChatUserId) return;
  renderChatHistory(data.history);
});
socket.on("chatMessage", (data) => {
  renderChatMessage(data);
});
socket.on("postResponse", (data) => {
  if (!data || data.success) return;
  alert(data.message || "Post failed.");
});
socket.on("groupChatHistory", (data) => {
  if (!data || !data.groupId || data.groupId !== currentGroupId) return;
  renderGroupChat(data.messages || []);
});
socket.on("groupChatUpdate", appendGroupChatMessage);
socket.on("groupChatResponse", (data) => {
  if (!groupChatError) return;
  if (!data) return;
  groupChatError.textContent = data.success ? "" : data.message || "Unable to send message.";
});

function render(posts) {
  feed.innerHTML = posts.map(p => {
    // Check if current user has liked this post
    const userLiked = currentUser.userId && p.likedBy && p.likedBy.includes(currentUser.userId);
    // Check if current user is the post owner
    const isOwnPost = currentUser.userId && String(currentUser.userId) === String(p.userId);
    const isOwnerPost = String(p.username || p.user) === 'Owner';
    const isOwnerUser = currentUser.username === 'Owner';
    const ownerPostStyle = isOwnerPost ? 'owner-post' : '';
    const ownerNameClass = isOwnerPost ? 'owner-name' : '';

    return `
    <div class="post ${ownerPostStyle}">
      <!-- POST HEADER -->
      <div class="post-header-main">
        <div class="post-author-info">
          <div class="author-avatar">👤</div>
          <div class="author-details">
            <div class="author-name ${ownerNameClass}" onclick="viewProfile('${p.userId}')">${p.username || p.user}</div>
            <div class="post-time">Now</div>
          </div>
        </div>
        <div class="post-menu-wrapper">
          ${(isOwnPost || isOwnerUser) ? `
            <button class="post-dots-btn" onclick="togglePostMenu('${p._id}')">•••</button>
            <div class="post-menu" id="menu-${p._id}">
              <button class="post-menu-item" onclick="updatePost('${p._id}', '${p.userId}')">✏️ Edit</button>
              <button class="post-menu-item delete-item" onclick="deletePost('${p._id}', '${p.userId}')">🗑️ Delete</button>
            </div>
          ` : ``}
        </div>
      </div>

      <!-- POST CONTENT -->
      <div class="post-body">${p.text}</div>

      <!-- POST STATS -->
      <div class="post-stats">
        <span>❤️ ${p.likes || 0} likes</span>
        <span>${(p.comments || []).length} comments</span>
      </div>

      <!-- POST ACTIONS -->
      <div class="post-actions-bar">
        <button class="action-btn ${userLiked ? 'liked' : ''}" onclick="like('${p._id}')">
          ❤️ Like
        </button>
        <button class="action-btn" onclick="document.getElementById('comment-section-${p._id}').scrollIntoView()">
          💬 Comment
        </button>
      </div>

      <!-- COMMENTS SECTION -->
      <div id="comment-section-${p._id}" class="comments-section">
        ${(p.comments || []).map(c => `
          <div class="comment">
            <div class="comment-avatar">👤</div>
            <div class="comment-content">
              <div class="comment-author">${c.username || c.user}</div>
              <div class="comment-text">${c.text}</div>
            </div>
          </div>
        `).join("")}

        <div class="comment-input-container">
          <input id="c_${p._id}" class="comment-input" placeholder="Write a comment...">
          <button class="comment-btn" onclick="comment('${p._id}')">Post</button>
        </div>
      </div>
    </div>
  `;
  }).join("");
}