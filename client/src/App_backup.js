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
        setShowAttachMenu(false);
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
      {/* Header */}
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
        
        {/* Call Buttons */}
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
              fontSize: "14px",
              display: "flex",
              alignItems: "center",
              gap: "5px"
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
              fontSize: "14px",
              display: "flex",
              alignItems: "center",
              gap: "5px"
            }}
          >
            📹 Video
          </button>
        </div>
        <div style={{ 
          fontSize: "12px", 
          color: isConnected ? "#238636" : "#da3633",
          fontWeight: "500",
          display: "flex",
          alignItems: "center",
          gap: "5px"
        }}>
          <span style={{ color: isConnected ? "#238636" : "#da3633" }}>
            {isConnected ? "🟢" : "🔴"}
          </span>
          <div style={{ display: "flex", gap: "2px" }}>
            <div style={{
              width: "4px",
              height: "4px",
              borderRadius: "50%",
              backgroundColor: isConnected ? "#238636" : "#da3633",
              animation: isTyping ? "bounce 1.4s infinite ease-in-out" : "none",
              animationDelay: "0s"
            }}></div>
            <div style={{
              width: "4px",
              height: "4px",
              borderRadius: "50%",
              backgroundColor: isConnected ? "#238636" : "#da3633",
              animation: isTyping ? "bounce 1.4s infinite ease-in-out" : "none",
              animationDelay: "0.2s"
            }}></div>
            <div style={{
              width: "4px",
              height: "4px",
              borderRadius: "50%",
              backgroundColor: isConnected ? "#238636" : "#da3633",
              animation: isTyping ? "bounce 1.4s infinite ease-in-out" : "none",
              animationDelay: "0.4s"
            }}></div>
          </div>
        </div>
      </div>
      
      {/* Messages Container */}
      <div style={{
        flex: 1,
        overflowY: "auto",
        padding: "20px",
        backgroundColor: "#0d1117",
        backgroundImage: "radial-gradient(circle at 25px 25px, #21262d 2px, transparent 0), radial-gradient(circle at 75px 75px, #21262d 2px, transparent 0)",
        backgroundSize: "100px 100px"
      }}>
        {chat.map((msg) => {
          const isMyMessage = msg.sender === userId;
          return (
            <div key={msg.id} style={{ 
              display: "flex", 
              justifyContent: isMyMessage ? "flex-end" : "flex-start",
              marginBottom: "12px"
            }}>
              <ChatMessage key={index} msg={msg} userId={userId} />
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "8px",
                            backgroundColor: "rgba(255,255,255,0.1)",
                            borderRadius: "8px",
                            cursor: "pointer",
                            transition: "background-color 0.2s"
                          }}
                          onMouseEnter={(e) => e.target.style.backgroundColor = "rgba(255,255,255,0.2)"}
                          onMouseLeave={(e) => e.target.style.backgroundColor = "rgba(255,255,255,0.1)"}
                          >
                            <span style={{ fontSize: "20px" }}>
                              {msg.file.type.includes('pdf') ? '📕' : 
                               msg.file.type.includes('doc') ? '📘' : 
                               msg.file.type.includes('zip') ? '📦' : '📄'}
                            </span>
                            <div>
                              <div style={{ fontSize: "14px", fontWeight: "500" }}>
                                {msg.file.name}
                              </div>
                              <div style={{ fontSize: "12px", color: "#7d8590" }}>
                                {(msg.file.size / 1024).toFixed(1)} KB • Click to download
                              </div>
                            </div>
                          </div>
                        </a>
                      )}
                    </div>
                  ) : (
                    msg.message
                  )}
                </div>
                <span style={{
                  fontSize: "11px",
                  color: "#7d8590",
                  marginTop: "2px",
                  marginLeft: isMyMessage ? "0" : "8px",
                  marginRight: isMyMessage ? "8px" : "0"
                }}>
                  {msg.timestamp}
                </span>
              </div>
            </div>
          );
        })}
        
        {/* Typing Indicator */}
        {isTyping && (
          <div style={{ 
            display: "flex", 
            justifyContent: "flex-start",
            marginBottom: "12px"
          }}>
            <div style={{
              backgroundColor: "#21262d",
              color: "#7d8590",
              padding: "8px 12px",
              borderRadius: "18px 18px 18px 4px",
              fontSize: "14px",
              fontStyle: "italic"
            }}>
              {typingUser.slice(0, 8)}... is typing...
            </div>
          </div>
        )}
      </div>

      {/* Input Area */}
      <div style={{
        backgroundColor: "#1c2128",
        padding: "15px 20px",
        borderTop: "1px solid #30363d",
        display: "flex",
        alignItems: "center",
        gap: "10px",
        position: "relative"
      }}>
        {/* Attachment Menu */}
        {showAttachMenu && (
          <div className="attachment-menu" style={{
            position: "absolute",
            bottom: "70px",
            left: "20px",
            backgroundColor: "#21262d",
            border: "1px solid #30363d",
            borderRadius: "12px",
            padding: "8px",
            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
            zIndex: 1000
          }}>
            <div 
              onClick={() => {
                fileInputRef.current.accept = "image/*";
                fileInputRef.current.click();
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "12px 16px",
                borderRadius: "8px",
                cursor: "pointer",
                transition: "background-color 0.2s",
                color: "white"
              }}
              onMouseEnter={(e) => e.target.style.backgroundColor = "#30363d"}
              onMouseLeave={(e) => e.target.style.backgroundColor = "transparent"}
            >
              <span style={{ fontSize: "20px" }}>🖼️</span>
              <span>Photos</span>
            </div>
            <div 
              onClick={() => {
                fileInputRef.current.accept = ".pdf,.doc,.docx,.txt,.zip";
                fileInputRef.current.click();
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "12px 16px",
                borderRadius: "8px",
                cursor: "pointer",
                transition: "background-color 0.2s",
                color: "white"
              }}
              onMouseEnter={(e) => e.target.style.backgroundColor = "#30363d"}
              onMouseLeave={(e) => e.target.style.backgroundColor = "transparent"}
            >
              <span style={{ fontSize: "20px" }}>📄</span>
              <span>Documents</span>
            </div>
            <div 
              onClick={() => {
                fileInputRef.current.accept = "video/*";
                fileInputRef.current.click();
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "12px 16px",
                borderRadius: "8px",
                cursor: "pointer",
                transition: "background-color 0.2s",
                color: "white"
              }}
              onMouseEnter={(e) => e.target.style.backgroundColor = "#30363d"}
              onMouseLeave={(e) => e.target.style.backgroundColor = "transparent"}
            >
              <span style={{ fontSize: "20px" }}>🎥</span>
              <span>Videos</span>
            </div>
          </div>
        )}

        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleFileSelect}
          style={{ display: "none" }}
        />

        {/* Attachment Button */}
        <button
          className="attachment-button"
          onClick={() => setShowAttachMenu(!showAttachMenu)}
          style={{
            padding: "12px",
            borderRadius: "50%",
            border: "none",
            backgroundColor: "#30363d",
            color: "#7d8590",
            cursor: "pointer",
            fontSize: "16px",
            transition: "all 0.2s"
          }}
        >
          📎
        </button>

        <input
          type="text"
          value={message}
          onChange={handleTyping}
          onKeyDown={(e) => e.key === "Enter" && sendMessage()}
          placeholder="Type a message..."
          style={{
            flex: 1,
            padding: "12px 16px",
            borderRadius: "25px",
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
            borderRadius: "25px",
            border: "none",
            backgroundColor: message.trim() && isConnected ? "#238636" : "#30363d",
            color: "white",
            cursor: message.trim() && isConnected ? "pointer" : "not-allowed",
            fontSize: "14px",
            fontWeight: "600",
            transition: "all 0.2s"
          }}
        >
          Send
        </button>
      </div>

      {/* Call UI Overlays */}
      {callState === 'incoming' && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.8)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 2000
        }}>
          <div style={{
            backgroundColor: "#1c2128",
            padding: "30px",
            borderRadius: "20px",
            textAlign: "center",
            border: "1px solid #30363d"
          }}>
            <div style={{ fontSize: "48px", marginBottom: "20px" }}>
              {callType === 'video' ? '📹' : '📞'}
            </div>
            <h3 style={{ color: "white", margin: "0 0 10px 0" }}>
              Incoming {callType} call
            </h3>
            <p style={{ color: "#7d8590", margin: "0 0 30px 0" }}>
              Someone is calling you...
            </p>
            <div style={{ display: "flex", gap: "20px" }}>
              <button
                onClick={declineCall}
                style={{
                  padding: "12px 24px",
                  borderRadius: "25px",
                  border: "none",
                  backgroundColor: "#da3633",
                  color: "white",
                  cursor: "pointer",
                  fontSize: "16px"
                }}
              >
                ❌ Decline
              </button>
              <button
                onClick={acceptCall}
                style={{
                  padding: "12px 24px",
                  borderRadius: "25px",
                  border: "none",
                  backgroundColor: "#238636",
                  color: "white",
                  cursor: "pointer",
                  fontSize: "16px"
                }}
              >
                ✅ Accept
              </button>
            </div>
          </div>
        </div>
      )}

      {callState === 'calling' && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.8)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 2000
        }}>
          <div style={{
            backgroundColor: "#1c2128",
            padding: "30px",
            borderRadius: "20px",
            textAlign: "center",
            border: "1px solid #30363d"
          }}>
            <div style={{ fontSize: "48px", marginBottom: "20px" }}>
              {callType === 'video' ? '📹' : '📞'}
            </div>
            <h3 style={{ color: "white", margin: "0 0 10px 0" }}>
              Calling...
            </h3>
            <p style={{ color: "#7d8590", margin: "0 0 30px 0" }}>
              Waiting for response...
            </p>
            <button
              onClick={endCall}
              style={{
                padding: "12px 24px",
                borderRadius: "25px",
                border: "none",
                backgroundColor: "#da3633",
                color: "white",
                cursor: "pointer",
                fontSize: "16px"
              }}
            >
              ❌ End Call
            </button>
          </div>
        </div>
      )}

      {callState === 'active' && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "#000",
          zIndex: 2000,
          display: "flex",
          flexDirection: "column"
        }}>
          {/* Video Area */}
          <div style={{ flex: 1, position: "relative" }}>
            {callType === 'video' && (
              <>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  muted={false}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    backgroundColor: "#000"
                  }}
                />
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    position: "absolute",
                    top: "20px",
                    right: "20px",
                    width: "150px",
                    height: "200px",
                    borderRadius: "10px",
                    objectFit: "cover",
                    border: "2px solid white"
                  }}
                />
              </>
            )}
            {callType === 'voice' && (
              <div style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                height: "100%",
                flexDirection: "column"
              }}>
                <div style={{ fontSize: "80px", marginBottom: "20px" }}>📞</div>
                <h2 style={{ color: "white", margin: 0 }}>Voice Call Active</h2>
              </div>
            )}
          </div>
          
          {/* Call Controls */}
          <div style={{
            padding: "20px",
            display: "flex",
            justifyContent: "center",
            gap: "20px",
            backgroundColor: "rgba(0,0,0,0.5)"
          }}>
            <button
              onClick={endCall}
              style={{
                padding: "15px",
                borderRadius: "50%",
                border: "none",
                backgroundColor: "#da3633",
                color: "white",
                cursor: "pointer",
                fontSize: "20px",
                width: "60px",
                height: "60px"
              }}
            >
              ❌
            </button>
          </div>
        </div>
      )}
      
      <style>{`
        @keyframes bounce {
          0%, 80%, 100% {
            transform: translateY(0px) scale(1);
            opacity: 0.7;
          }
          40% {
            transform: translateY(-8px) scale(1.2);
            opacity: 1;
          }
        }
      `}</style>
    </div>
  );
}

export default App;
