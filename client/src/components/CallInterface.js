import React from 'react';

const CallInterface = ({ 
  callState, 
  callType, 
  localVideoRef, 
  remoteVideoRef, 
  acceptCall, 
  declineCall, 
  endCall 
}) => {
  if (callState === 'incoming') {
    return (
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
        zIndex: 1000
      }}>
        <div style={{
          backgroundColor: "#1c2128",
          padding: "30px",
          borderRadius: "10px",
          textAlign: "center",
          color: "white"
        }}>
          <h3>Incoming {callType} call</h3>
          <div style={{ display: "flex", gap: "20px", marginTop: "20px" }}>
            <button
              onClick={acceptCall}
              style={{
                padding: "10px 20px",
                backgroundColor: "#238636",
                color: "white",
                border: "none",
                borderRadius: "5px",
                cursor: "pointer"
              }}
            >
              Accept
            </button>
            <button
              onClick={declineCall}
              style={{
                padding: "10px 20px",
                backgroundColor: "#da3633",
                color: "white",
                border: "none",
                borderRadius: "5px",
                cursor: "pointer"
              }}
            >
              Decline
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (callState === 'active') {
    return (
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
                  width: "200px",
                  height: "150px",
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
              color: "white",
              fontSize: "24px"
            }}>
              🎤 Voice Call Active
            </div>
          )}
        </div>
        
        <div style={{
          padding: "20px",
          display: "flex",
          justifyContent: "center"
        }}>
          <button
            onClick={endCall}
            style={{
              padding: "15px 30px",
              backgroundColor: "#da3633",
              color: "white",
              border: "none",
              borderRadius: "50px",
              cursor: "pointer",
              fontSize: "16px"
            }}
          >
            End Call
          </button>
        </div>
      </div>
    );
  }

  return null;
};

export default CallInterface;
