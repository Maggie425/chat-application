import { useCallback, useRef } from 'react';

export const useWebRTC = (userId, setRemoteStream, remoteVideoRef) => {
  const peerConnectionRef = useRef(null);
  const pendingIceCandidatesRef = useRef([]);

  const initializePeerConnection = useCallback(() => {
    const configuration = {
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    };
    
    peerConnectionRef.current = new RTCPeerConnection(configuration);
    
    peerConnectionRef.current.onicecandidate = (event) => {
      if (event.candidate && window.socketRef?.current) {
        window.socketRef.current.emit("webrtc_ice_candidate", {
          candidate: event.candidate,
          from: userId
        });
      }
    };
    
    peerConnectionRef.current.ontrack = (event) => {
      const remoteStream = event.streams[0];
      if (remoteStream) {
        setRemoteStream(remoteStream);
        setTimeout(() => {
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = remoteStream;
            remoteVideoRef.current.play().catch(e => console.error('Remote video play error:', e));
          }
        }, 100);
      }
    };
  }, [userId, setRemoteStream, remoteVideoRef]);

  const handleOffer = useCallback(async (offer, callType, localStream, setLocalStream, localVideoRef) => {
    if (peerConnectionRef.current || localStream) return;

    initializePeerConnection();
    
    const constraints = { video: callType === 'video', audio: true };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    setLocalStream(stream);
    
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }
    
    stream.getTracks().forEach(track => {
      peerConnectionRef.current.addTrack(track, stream);
    });
    
    await peerConnectionRef.current.setRemoteDescription(offer);
    
    while (pendingIceCandidatesRef.current.length > 0) {
      const candidate = pendingIceCandidatesRef.current.shift();
      try {
        await peerConnectionRef.current.addIceCandidate(candidate);
      } catch (error) {
        console.error('Error adding pending ICE candidate:', error);
      }
    }
    
    const answer = await peerConnectionRef.current.createAnswer();
    await peerConnectionRef.current.setLocalDescription(answer);
    
    window.socketRef.current.emit("webrtc_answer", { answer, from: userId });
  }, [userId, initializePeerConnection]);

  const handleAnswer = useCallback(async (answer) => {
    if (!peerConnectionRef.current || peerConnectionRef.current.signalingState !== 'have-local-offer') {
      return;
    }

    await peerConnectionRef.current.setRemoteDescription(answer);
    
    while (pendingIceCandidatesRef.current.length > 0) {
      const candidate = pendingIceCandidatesRef.current.shift();
      try {
        await peerConnectionRef.current.addIceCandidate(candidate);
      } catch (error) {
        console.error('Error adding pending ICE candidate:', error);
      }
    }
  }, []);

  const handleIceCandidate = useCallback(async (candidate) => {
    if (peerConnectionRef.current && peerConnectionRef.current.remoteDescription) {
      try {
        await peerConnectionRef.current.addIceCandidate(candidate);
      } catch (error) {
        console.error('Error adding ICE candidate:', error);
      }
    } else {
      pendingIceCandidatesRef.current.push(candidate);
    }
  }, []);

  const startCall = useCallback(async (type, isInitiator, localStream, setLocalStream, localVideoRef) => {
    if (localStream || peerConnectionRef.current) return;

    const constraints = { video: type === 'video', audio: true };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    setLocalStream(stream);
    
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }
    
    initializePeerConnection();
    
    stream.getTracks().forEach(track => {
      peerConnectionRef.current.addTrack(track, stream);
    });
    
    if (isInitiator) {
      const offer = await peerConnectionRef.current.createOffer();
      await peerConnectionRef.current.setLocalDescription(offer);
      
      window.socketRef.current.emit("webrtc_offer", { offer, from: userId });
    }
  }, [userId, initializePeerConnection]);

  const endCall = useCallback((localStream, setLocalStream, setRemoteStream, setCallState, setCallType, setIsInitiator) => {
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      setLocalStream(null);
    }
    
    setRemoteStream(null);
    
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    
    pendingIceCandidatesRef.current = [];
    setCallState(null);
    setCallType(null);
    setIsInitiator(false);
    
    window.socketRef.current.emit("call_ended", { from: userId });
  }, [userId]);

  return {
    peerConnectionRef,
    handleOffer,
    handleAnswer,
    handleIceCandidate,
    startCall,
    endCall
  };
};
