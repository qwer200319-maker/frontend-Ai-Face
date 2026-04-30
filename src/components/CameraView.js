import React, { useRef, useEffect, useState } from 'react';
import './CameraView.css';

export default function CameraView({
  camera,
  showActions = true,
  onFullScreen,
  onExitFull,
  isFullScreen = false,
  showHeader = true,
  showStats = true,
  className = '',
}) {
  const videoRef  = useRef(null);
  const streamRef = useRef(null);
  const [faces, setFaces]         = useState([]);
  const [dim, setDim]             = useState({w:1280,h:720});
  const [connected, setConnected] = useState(false);
  const [stats, setStats]         = useState({detected:0,known:0,unknown:0,late:0});
  const [devices, setDevices]     = useState([]);
  const storageKey = `camera_device_${camera.camera_id}`;
  const isRtsp = camera.source_type === 'rtsp' || (!!(camera.stream_url && camera.stream_url.trim()));
  const [deviceId, setDeviceId]   = useState(() => localStorage.getItem(storageKey) || '');
  const [frameUrl, setFrameUrl]   = useState('');

  useEffect(() => {
    if (isRtsp) return;
    let active = true;
    const loadDevices = async () => {
      try {
        // Ensure permission so device labels are available
        if (!deviceId) {
          const temp = await navigator.mediaDevices.getUserMedia({video:true});
          temp.getTracks().forEach(t=>t.stop());
        }
        const list = await navigator.mediaDevices.enumerateDevices();
        const vids = list.filter(d => d.kind === 'videoinput');
        if (!active) return;
        setDevices(vids);
        if (!deviceId && vids.length) {
          const saved = localStorage.getItem(storageKey);
          setDeviceId(saved || vids[0].deviceId);
        }
      } catch (e) {
        console.error('Cam devices:', e);
      }
    };
    loadDevices();
    return () => { active = false; };
  }, [camera.camera_id, isRtsp]);

  useEffect(() => {
    if (isRtsp) return;
    let cancelled = false;
    const startStream = async () => {
      try {
        const constraints = deviceId
          ? {video:{deviceId:{exact:deviceId}, width:1280, height:720}}
          : {video:{width:1280, height:720}};
        const s = await navigator.mediaDevices.getUserMedia(constraints);
        if (cancelled) {
          s.getTracks().forEach(t=>t.stop());
          return;
        }
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t=>t.stop());
        }
        streamRef.current = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      } catch (e) {
        console.error('Cam:', e);
      }
    };
    startStream();
    return () => { cancelled = true; };
  }, [deviceId, isRtsp]);

  useEffect(() => {
    return () => streamRef.current?.getTracks().forEach(t=>t.stop());
  }, []);

  useEffect(() => {
    setConnected(!isRtsp);
    setFaces([]);
    setStats({ detected: 0, known: 0, unknown: 0, late: 0 });
    setDim({ w: 1280, h: 720 });
    setFrameUrl('');
    return () => {
      setConnected(false);
    };
  }, [camera.camera_id, isRtsp]);

  return (
    <div className={`cam-card ${className}`}>
      {showHeader && (
        <div className="cam-header">
          <div>
            <div className="cam-name">{camera.name}</div>
            <div className="cam-loc">📍 {camera.location}</div>
          </div>
          <div className="cam-right">
            <div className="cam-live-badge">
              <span className={`live-dot${connected?' on':''}`}/>{connected?'LIVE':'Connecting…'}
            </div>
            {!isRtsp && (
              <select
                className="cam-select"
                value={deviceId}
                onChange={(e) => {
                  const val = e.target.value;
                  setDeviceId(val);
                  localStorage.setItem(storageKey, val);
                }}
                title="Select camera device"
              >
                {devices.length === 0 && <option value="">Default Camera</option>}
                {devices.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${i+1}`}
                  </option>
                ))}
              </select>
            )}
            {showActions && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={isFullScreen ? onExitFull : onFullScreen}
              >
                {isFullScreen ? 'Exit Full' : 'Full Screen'}
              </button>
            )}
          </div>
        </div>
      )}
      {showStats && (
        <div className="cam-stats-bar">
          <span>👤 {stats.detected}</span>
          <span style={{color:'#10b981'}}>✅ {stats.known}</span>
          <span style={{color:'#ef4444'}}>❓ {stats.unknown}</span>
          {stats.late>0 && <span style={{color:'#f59e0b'}}>⏰ {stats.late} late</span>}
        </div>
      )}
      <div className="cam-video-wrap">
        {isRtsp ? (
          frameUrl
            ? <img src={frameUrl} alt="RTSP Stream" className="cam-video" />
            : <div className="cam-empty">RTSP preview unavailable without a backend stream.</div>
        ) : (
          <video ref={videoRef} autoPlay muted playsInline className="cam-video"/>
        )}
        <div className="cam-overlay">
          {faces.map((f,i)=><FaceBox key={i} face={f} fw={dim.w} fh={dim.h}/>)}
        </div>
      </div>
    </div>
  );
}

function FaceBox({face,fw,fh}) {
  const [x1,y1,x2,y2]=face.bbox;
  const bc = face.is_unknown?'#ef4444':face.is_late?'#f59e0b':'#10b981';
  const bg = face.is_unknown?'#ef4444cc':face.is_late?'#f59e0bcc':'#10b981cc';
  return (
    <div className="face-box" style={{left:`${x1/fw*100}%`,top:`${y1/fh*100}%`,width:`${(x2-x1)/fw*100}%`,height:`${(y2-y1)/fh*100}%`,borderColor:bc}}>
      <div className="face-label" style={{background:bg}}>
        <div className="face-name">{face.label}{face.is_late?' ⏰':''}</div>
        {face.label_kh&&<div className="face-kh">{face.label_kh}</div>}
        {!face.is_unknown&&<div className="face-info">{face.department} · {face.confidence}%</div>}
      </div>
    </div>
  );
}
