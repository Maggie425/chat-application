import React, { useState, useEffect, useRef } from "react";
import io from "socket.io-client";
import ChatMessage from "./components/ChatMessage";
import { useWebRTC } from "./hooks/useWebRTC";

const styles = {
  btn: (bg, dis) => ({
    padding: "8px 12px",
    borderRadius: 20,
    border: "none",
    backgroundColor: dis ? "#30363d" : bg,
    color: "#fff",
    cursor: dis ? "not-allowed" : "pointer",
    fontSize: 14,
    display: "flex",
    alignItems: "center",
    gap: 5
  })
};

function App() {
  const [message, setMessage] = useState(""), [chat, setChat] = useState([]);
  const [isConnected, setIsConnected] = useState(false), [isTyping, setIsTyping] = useState(false);
  const [typingUser, setTypingUser] = useState(""), [showAttachMenu, setShowAttachMenu] = useState(false);
  const [callState, setCallState] = useState(null), [callType, setCallType] = useState(null);
  const [isInitiator, setIsInitiator] = useState(false), [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [userId] = useState(() => `user_${Math.random().toString(36).slice(2, 9)}`);

  const socketRef = useRef(null), typingTimeout = useRef(null), fileRef = useRef(null);
  const localVideo = useRef(null), remoteVideo = useRef(null);

  const { handleOffer, handleAnswer, handleIceCandidate, startCall, endCall } = useWebRTC(userId, setRemoteStream, remoteVideo);

  useEffect(() => {
    const socket = io("http://localhost:5000");
    socketRef.current = socket;

    const handlers = {
      connect: () => setIsConnected(true),
      disconnect: () => setIsConnected(false),
      receive_message: d => setChat(p => [...p, { id: Date.now(), ...d, userId: d.sender }]),
      user_typing: d => d.userId !== userId && (setIsTyping(true), setTypingUser(d.userId)),
      user_stop_typing: d => d.userId !== userId && (setIsTyping(false), setTypingUser("")),
      call_request: d => d.from !== userId && !callState && (setCallState("incoming"), setCallType(d.type), setIsInitiator(false)),
      call_accepted: async d => d.from !== userId && isInitiator && callState === "calling" &&
        (setCallState("active"), await startCall(callType, true, localStream, setLocalStream, localVideo)),
      call_declined: () => (setCallState(null), setCallType(null)),
      call_ended: () => endCall(localStream, setLocalStream, setRemoteStream, setCallState, setCallType, setIsInitiator),
      webrtc_offer: async d => d.from !== userId && callState === "active" && !isInitiator &&
        await handleOffer(d.offer, callType, localStream, setLocalStream, localVideo),
      webrtc_answer: async d => d.from !== userId && callState === "active" && isInitiator && await handleAnswer(d.answer),
      webrtc_ice_candidate: async d => d.from !== userId && callState === "active" && await handleIceCandidate(d.candidate)
    };

    Object.entries(handlers).forEach(([e, h]) => socket.on(e, h));
    return () => socket.disconnect();
  }, [userId, callState, isInitiator, callType, localStream]);

  useEffect(() => {
    if (remoteStream && remoteVideo.current) remoteVideo.current.srcObject = remoteStream;
  }, [remoteStream]);

  const sendMessage = () => {
    if (!message.trim()) return;
    socketRef.current.emit("send_message", { message, sender: userId, timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
    socketRef.current.emit("stop_typing", { userId });
    setMessage("");
  };

  const handleTyping = e => {
    setMessage(e.target.value);
    socketRef.current.emit("typing", { userId });
    clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => socketRef.current.emit("stop_typing", { userId }), 1000);
  };

  const sendFile = f => {
    const reader = new FileReader();
    reader.onload = e => socketRef.current.emit("send_message", {
      message: `Shared a file: ${f.name}`,
      sender: userId,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      file: { name: f.name, type: f.type, size: f.size, data: e.target.result }
    });
    reader.readAsDataURL(f);
  };

  const initiateCall = type => !callState && (setCallState("calling"), setCallType(type), setIsInitiator(true), socketRef.current.emit("call_request", { from: userId, type }));
  const acceptCall = async () => callState === "incoming" && (setCallState("active"), socketRef.current.emit("call_accepted", { from: userId }), await startCall(callType, false, localStream, setLocalStream, localVideo));

  return (
    <div style={{ background: "#0d1117", height: "100vh", display: "flex", flexDirection: "column" }}>
      {/* Header */}
      <div style={{ background: "#1c2128", padding: 15, borderBottom: "1px solid #30363d", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ color: "#fff", margin: 0 }}>💬 Chat Room</h2>
        <div style={{ display: "flex", gap: 10 }}>
          <button style={styles.btn("#238636", callState)} onClick={() => initiateCall("voice")} disabled={callState}>📞 Call</button>
          <button style={styles.btn("#1f6feb", callState)} onClick={() => initiateCall("video")} disabled={callState}>📹 Video</button>
        </div>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
        {chat.map(m => <div key={m.id} style={{ display: "flex", justifyContent: m.sender === userId ? "flex-end" : "flex-start" }}><ChatMessage msg={m} userId={userId} /></div>)}
        {isTyping && <div style={{ color: "#7d8590", fontStyle: "italic" }}>{typingUser.slice(0, 8)}... is typing...</div>}
      </div>

      {/* Input */}
      <div style={{ background: "#1c2128", padding: 15, display: "flex", gap: 10 }}>
        <input type="file" ref={fileRef} style={{ display: "none" }} onChange={e => e.target.files[0] && sendFile(e.target.files[0])} />
        <button onClick={() => fileRef.current.click()} style={{ border: "none", background: "#30363d", borderRadius: "50%", padding: 10 }}>📎</button>
        <input value={message} onChange={handleTyping} onKeyDown={e => e.key === "Enter" && sendMessage()} placeholder="Type a message..." style={{ flex: 1, borderRadius: 20, border: "1px solid #30363d", background: "#0d1117", color: "#fff", padding: "10px 15px" }} />
        <button onClick={sendMessage} disabled={!message.trim()} style={styles.btn("#238636", !message.trim())}>Send</button>
      </div>

      {/* Call Overlays */}
      {callState && <div style={{ position: "fixed", inset: 0, background: callState === "active" ? "#000" : "rgba(0,0,0,.8)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 2000 }}>
        {callState === "incoming" && <div style={{ textAlign: "center", color: "#fff" }}><p>Incoming {callType} call</p><button onClick={acceptCall}>✅ Accept</button><button onClick={() => (setCallState(null), setCallType(null), socketRef.current.emit("call_declined", { from: userId }))}>❌ Decline</button></div>}
        {callState === "calling" && <div style={{ color: "#fff" }}><p>Calling...</p><button onClick={() => endCall(localStream, setLocalStream, setRemoteStream, setCallState, setCallType, setIsInitiator)}>❌ End</button></div>}
        {callState === "active" && callType === "video" && (<>
          <video ref={remoteVideo} autoPlay playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          <video ref={localVideo} autoPlay playsInline muted style={{ position: "absolute", top: 20, right: 20, width: 150, border: "2px solid #fff" }} />
          <button onClick={() => endCall(localStream, setLocalStream, setRemoteStream, setCallState, setCallType, setIsInitiator)} style={{ position: "absolute", bottom: 20, background: "#da3633", borderRadius: "50%", padding: 15 }}>❌</button>
        </>)}
        {callState === "active" && callType === "voice" && <h2 style={{ color: "#fff" }}>📞 Voice Call Active</h2>}
      </div>}
    </div>
  );
}

export default App;
