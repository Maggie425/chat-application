const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",  // allow client
  },
});

io.on("connection", (socket) => {
  console.log("a user connected:", socket.id);

  socket.on("send_message", (data) => {
    // Send message to all connected clients
    io.emit("receive_message", {
      message: data.message,
      sender: data.sender,
      timestamp: data.timestamp,
      file: data.file
    });
  });

  socket.on("typing", (data) => {
    // Broadcast typing status to all other clients
    socket.broadcast.emit("user_typing", {
      userId: data.userId
    });
  });

  socket.on("user_stop_typing", (data) => {
    // Broadcast stop typing status to all other clients
    socket.broadcast.emit("user_stop_typing", data);
  });

  // Call signaling events
  socket.on("call_request", (data) => {
    socket.broadcast.emit("call_request", data);
  });

  socket.on("call_accepted", (data) => {
    socket.broadcast.emit("call_accepted", data);
  });

  socket.on("call_declined", (data) => {
    socket.broadcast.emit("call_declined", data);
  });

  socket.on("call_ended", (data) => {
    socket.broadcast.emit("call_ended", data);
  });

  // WebRTC signaling events
  socket.on("webrtc_offer", (data) => {
    socket.broadcast.emit("webrtc_offer", data);
  });

  socket.on("webrtc_answer", (data) => {
    socket.broadcast.emit("webrtc_answer", data);
  });

  socket.on("webrtc_ice_candidate", (data) => {
    socket.broadcast.emit("webrtc_ice_candidate", data);
  });

  socket.on("disconnect", () => {
    console.log("user disconnected:", socket.id);
  });
});

server.listen(5000, () => {
  console.log("Server running on http://localhost:5000");
});
