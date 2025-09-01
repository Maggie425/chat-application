import React, { useState, useEffect, useRef } from "react";
import io from "socket.io-client";
import CallInterface from "./components/CallInterface";
import ChatMessage from "./components/ChatMessage";
import { useWebRTC } from "./hooks/useWebRTC";

function App() {
  const [message, setMessage] = useState("");
  const [chat, setChat] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [typingUser, setTypingUser] = useState("");
  const [userId] = useState(() => `user_${Math.random().toString(36).substr(2, 9)}`);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [callState, setCallState] = useState(null);
  const [callType, setCallType] = useState(null);
  const [isInitiator, setIsInitiator] = useState(false);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  
  const socketRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const fileInputRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  
  window.socketRef = socketRef;
  
  const { handleOffer, handleAnswer, handleIceCandidate, startCall, endCall } = useWebRTC(
    userId, setRemoteStream, remoteVideoRef
  );

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (showAttachMenu && !event.target.closest('.attachment-menu') && !event.target.closest('.attachment-button')) {
        setShowAttachMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    socketRef.current = io("http://localhost:5000");

    socketRef.current.on("connect", () => setIsConnected(true));
    socketRef.current.on("disconnect", () => setIsConnected(false));
    
    socketRef.current.on("receive_message", (data) => {
      setChat(prev => [...prev, {
        id: Date.now() + Math.random(),
        message: data.message,
        sender: data.sender,
        userId: data.sender,
        timestamp: data.timestamp,
        file: data.file
      }]);
    });

    socketRef.current.on("user_typing", (data) => {
      if (data.userId !== userId) {
        setIsTyping(true);
        setTypingUser(data.userId);
      }
    });

    socketRef.current.on("user_stop_typing", (data) => {
      if (data.userId !== userId) {
        setIsTyping(false);
        setTypingUser("");
        clearTimeout(typingTimeoutRef.current);
      }
    });

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      socketRef.current.disconnect();
    };
  }, [showAttachMenu, userId]);

  useEffect(() => {
    if (remoteStream && remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play().catch(e => console.log('Remote video play error:', e));
    }
  }, [remoteStream]);

  useEffect(() => {
    if (!socketRef.current) return;

    socketRef.current.on("call_request", (data) => {
      if (data.from !== userId && callState === null) {
        setCallState('incoming');
        setCallType(data.type);
        setIsInitiator(false);
      }
    });

    socketRef.current.on("call_accepted", async (data) => {
      if (data.from !== userId && isInitiator && callState === 'calling') {
        setCallState('active');
        await startCall(callType, isInitiator, localStream, setLocalStream, localVideoRef);
      }
    });

    socketRef.current.on("call_declined", (data) => {
      if (data.from !== userId) {
        setCallState(null);
        setCallType(null);
      }
    });

    socketRef.current.on("call_ended", (data) => {
      if (data.from !== userId) {
        endCall(localStream, setLocalStream, setRemoteStream, setCallState, setCallType, setIsInitiator);
      }
    });

    socketRef.current.on("webrtc_offer", async (data) => {
      if (data.from !== userId && callState === 'active' && !isInitiator) {
        await handleOffer(data.offer, callType, localStream, setLocalStream, localVideoRef);
      }
    });

    socketRef.current.on("webrtc_answer", async (data) => {
      if (data.from !== userId && callState === 'active' && isInitiator) {
        await handleAnswer(data.answer);
      }
    });

    socketRef.current.on("webrtc_ice_candidate", async (data) => {
      if (data.from !== userId && callState === 'active') {
        await handleIceCandidate(data.candidate);
      }
    });

  }, [userId, callState, isInitiator, callType, localStream, startCall, endCall, handleOffer, handleAnswer, handleIceCandidate]);

  const sendMessage = () => {
    if (message.trim() && socketRef.current && isConnected) {
      socketRef.current.emit("send_message", {
        message,
        sender: userId,
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})
      });
      socketRef.current.emit("stop_typing", { userId });
      setMessage("");
    }
  };

  const handleTyping = (e) => {
    setMessage(e.target.value);
    if (socketRef.current && isConnected) {
      socketRef.current.emit("typing", { userId });
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        socketRef.current.emit("stop_typing", { userId });
      }, 1000);
    }
  };

  const handleFileSelect = (event) => {
    const file = event.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const fileData = {
          name: file.name,
          type: file.type,
          size: file.size,
          data: e.target.result
        };
        if (socketRef.current && isConnected) {
          socketRef.current.emit("send_message", {
            message: `Shared a file: ${file.name}`,
            sender: userId,
            timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
            file: fileData
          });
        }
      };
      reader.readAsDataURL(file);
    }
    setShowAttachMenu(false);
  };

  const initiateCall = (type) => {
    if (callState !== null) return;
    setCallState('calling');
    setCallType(type);
    setIsInitiator(true);
    socketRef.current.emit("call_request", { from: userId, type });
  };

  const acceptCall = async () => {
    if (callState !== 'incoming') return;
    setCallState('active');
    socketRef.current.emit("call_accepted", { from: userId });
    await startCall(callType, false, localStream, setLocalStream, localVideoRef);
  };

  const declineCall = () => {
    setCallState(null);
    setCallType(null);
    socketRef.current.emit("call_declined", { from: userId });
  };

  const handleEndCall = () => {
    endCall(localStream, setLocalStream, setRemoteStream, setCallState, setCallType, setIsInitiator);
  };

  return (
    <div style={{
      backgroundColor: "#0d1117",
      height: "100vh",
      display: "flex",
      flexDirection: "column",
      fontFamily: "Arial, sans-serif"
    }}>
      <div style={{
        backgroundColor: "#1c2128",
        padding: "15px 20px",
        borderBottom: "1px solid #30363d",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between"
      }}>
        <h2 style={{ 
          margin: 0, 
          color: "white", 
          fontSize: "18px",
          fontWeight: "600"
        }}>
          💬 Chat Room
        </h2>
        
        <div style={{ display: "flex", gap: "10px" }}>
          <button
            onClick={() => initiateCall('voice')}
            disabled={callState !== null}
            style={{
              padding: "8px 12px",
              borderRadius: "20px",
              border: "none",
              backgroundColor: callState !== null ? "#30363d" : "#238636",
              color: "white",
              cursor: callState !== null ? "not-allowed" : "pointer",
              fontSize: "14px"
            }}
          >
            📞 Call
          </button>
          <button
            onClick={() => initiateCall('video')}
            disabled={callState !== null}
            style={{
              padding: "8px 12px",
              borderRadius: "20px",
              border: "none",
              backgroundColor: callState !== null ? "#30363d" : "#1f6feb",
              color: "white",
              cursor: callState !== null ? "not-allowed" : "pointer",
              fontSize: "14px"
            }}
          >
            📹 Video
          </button>
        </div>
        
        <div style={{ 
          fontSize: "12px", 
          color: isConnected ? "#238636" : "#da3633",
          fontWeight: "500"
        }}>
          {isConnected ? "🟢 Connected" : "🔴 Disconnected"}
        </div>
      </div>

      <div style={{
        flex: 1,
        padding: "20px",
        overflowY: "auto",
        display: "flex",
        flexDirection: "column",
        gap: "12px"
      }}>
        {chat.map((msg, index) => (
          <ChatMessage key={index} msg={msg} userId={userId} />
        ))}
        
        {isTyping && (
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            color: "#7d8590",
            fontSize: "14px",
            fontStyle: "italic"
          }}>
            <div style={{ display: "flex", gap: "2px" }}>
              <div style={{
                width: "4px",
                height: "4px",
                borderRadius: "50%",
                backgroundColor: "#7d8590",
                animation: "bounce 1.4s infinite ease-in-out"
              }}></div>
              <div style={{
                width: "4px",
                height: "4px",
                borderRadius: "50%",
                backgroundColor: "#7d8590",
                animation: "bounce 1.4s infinite ease-in-out 0.16s"
              }}></div>
              <div style={{
                width: "4px",
                height: "4px",
                borderRadius: "50%",
                backgroundColor: "#7d8590",
                animation: "bounce 1.4s infinite ease-in-out 0.32s"
              }}></div>
            </div>
            {typingUser} is typing...
          </div>
        )}
      </div>

      <div style={{
        padding: "20px",
        backgroundColor: "#1c2128",
        borderTop: "1px solid #30363d",
        display: "flex",
        alignItems: "center",
        gap: "12px"
      }}>
        <div style={{ position: "relative" }}>
          <button
            className="attachment-button"
            onClick={() => setShowAttachMenu(!showAttachMenu)}
            style={{
              padding: "10px",
              borderRadius: "50%",
              border: "none",
              backgroundColor: "#21262d",
              color: "#7d8590",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            📎
          </button>
          
          {showAttachMenu && (
            <div
              className="attachment-menu"
              style={{
                position: "absolute",
                bottom: "100%",
                left: 0,
                marginBottom: "8px",
                backgroundColor: "#21262d",
                border: "1px solid #30363d",
                borderRadius: "8px",
                padding: "8px",
                minWidth: "120px",
                zIndex: 1000
              }}
            >
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "8px",
                  backgroundColor: "rgba(255,255,255,0.1)",
                  borderRadius: "8px",
                  cursor: "pointer",
                  color: "white"
                }}
              >
                📁 Upload File
              </div>
            </div>
          )}
        </div>

        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileSelect}
          style={{ display: "none" }}
        />

        <input
          type="text"
          value={message}
          onChange={handleTyping}
          onKeyPress={(e) => e.key === 'Enter' && sendMessage()}
          placeholder="Type a message..."
          style={{
            flex: 1,
            padding: "12px 16px",
            borderRadius: "20px",
            border: "1px solid #30363d",
            backgroundColor: "#0d1117",
            color: "white",
            fontSize: "14px",
            outline: "none"
          }}
        />

        <button
          onClick={sendMessage}
          disabled={!message.trim() || !isConnected}
          style={{
            padding: "12px 20px",
            borderRadius: "20px",
            border: "none",
            backgroundColor: (!message.trim() || !isConnected) ? "#30363d" : "#238636",
            color: "white",
            cursor: (!message.trim() || !isConnected) ? "not-allowed" : "pointer",
            fontSize: "14px",
            fontWeight: "500"
          }}
        >
          Send
        </button>
      </div>

      <CallInterface
        callState={callState}
        callType={callType}
        localVideoRef={localVideoRef}
        remoteVideoRef={remoteVideoRef}
        acceptCall={acceptCall}
        declineCall={declineCall}
        endCall={handleEndCall}
      />

      <style>{`
        @keyframes bounce {
          0%, 80%, 100% {
            transform: scale(0);
            opacity: 0.5;
          }
          40% {
            transform: scale(1);
            opacity: 1;
          }
        }
      `}</style>
    </div>
  );
}

export default App;
