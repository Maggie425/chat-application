import React from 'react';

const ChatMessage = ({ msg, userId }) => {
  const isOwnMessage = msg.userId === userId;
  
  return (
    <div style={{
      display: "flex",
      justifyContent: isOwnMessage ? "flex-end" : "flex-start",
      marginBottom: "12px"
    }}>
      <div style={{
        maxWidth: "70%",
        padding: "12px 16px",
        borderRadius: "18px",
        backgroundColor: isOwnMessage ? "#0969da" : "#21262d",
        color: "white",
        wordWrap: "break-word",
        position: "relative"
      }}>
        {msg.file && (
          <div style={{ marginBottom: "8px" }}>
            {msg.file.type.startsWith('image/') ? (
              <img 
                src={msg.file.data} 
                alt="Shared file" 
                style={{ 
                  maxWidth: "200px", 
                  maxHeight: "200px", 
                  borderRadius: "8px" 
                }} 
              />
            ) : (
              <div style={{
                padding: "8px",
                backgroundColor: "rgba(255,255,255,0.1)",
                borderRadius: "8px",
                fontSize: "14px"
              }}>
                📎 {msg.file.name}
              </div>
            )}
          </div>
        )}
        <div>{msg.message}</div>
        <div style={{
          fontSize: "11px",
          opacity: 0.7,
          marginTop: "4px",
          textAlign: "right"
        }}>
          {msg.timestamp}
        </div>
      </div>
    </div>
  );
};

export default ChatMessage;
