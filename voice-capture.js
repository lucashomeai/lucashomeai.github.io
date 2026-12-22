'use strict';

function voiceGate(sampleRate, onSpeech, onTurn){
  const lead=[];
  let leadLength=0, noise=0.002, loud=0, quiet=0, length=0, frames=null;

  function reset(){
    lead.length=0;
    leadLength=loud=quiet=length=0;
    frames=null;
  }

  function finish(){
    const recorded=frames;
    const size=length;
    reset();
    if(!recorded)return;
    const mono=new Float32Array(size);
    let offset=0;
    for(const frame of recorded){
      mono.set(frame,offset);
      offset+=frame.length;
    }
    const ratio=sampleRate/16000;
    const count=Math.min(320000,Math.floor(size/ratio));
    const pcm=new DataView(new ArrayBuffer(count*2));
    for(let i=0;i<count;i++){
      const lo=i*ratio, hi=(i+1)*ratio;
      let value=0;
      for(let j=Math.floor(lo);j<Math.ceil(hi);j++){
        value+=(mono[j]||0)*(Math.min(j+1,hi)-Math.max(j,lo));
      }
      const sample=Math.max(-1,Math.min(1,value/ratio));
      pcm.setInt16(i*2,Math.round(sample*(sample<0?32768:32767)),true);
    }
    onTurn(pcm.buffer);
  }

  return {
    reset,finish,
    accept(frame){
      let squares=0;
      for(const sample of frame)squares+=sample*sample;
      const rms=Math.sqrt(squares/frame.length);
      const sounding=rms>Math.max(0.007,noise*2.6);
      if(!frames){
        loud=sounding?loud+frame.length:0;
        if(!sounding)noise=noise*0.94+rms*0.06;
        // Ambient noise can rise slowly while a car is moving.
        else if(loud<sampleRate*0.10)noise=noise*0.997+rms*0.003;
        lead.push(frame);
        leadLength+=frame.length;
        while(leadLength>sampleRate*0.35&&lead.length>1)leadLength-=lead.shift().length;
        if(loud>=sampleRate*0.12){
          frames=lead.slice();
          length=leadLength;
          quiet=0;
          onSpeech();
        }
        return;
      }
      frames.push(frame);
      length+=frame.length;
      quiet=sounding?0:quiet+frame.length;
      if(quiet>=sampleRate*0.8||length>=sampleRate*18)finish();
    }
  };
}

window.lucasOpenMicrophone=async function(onTurn,onSpeech,onEnded){
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
    throw new Error('Microphone access requires HTTPS or localhost.');
  }
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!Context||!window.AudioWorkletNode)throw new Error('This browser does not support local microphone capture.');
  const context=new Context();
  let stream, source, worklet, output, active=false, closed=false;
  const close=()=>{
    if(closed)return;
    closed=true;
    active=false;
    if(stream)for(const track of stream.getTracks())track.stop();
    if(worklet){
      worklet.port.onmessage=null;
      worklet.port.close();
      worklet.disconnect();
    }
    source?.disconnect();
    output?.disconnect();
    if(context.state!=='closed')void context.close().catch(()=>{});
  };
  try{
    // Resume from the initial button press before awaiting the permission prompt.
    await context.resume();
    stream=await navigator.mediaDevices.getUserMedia({audio:{
      channelCount:{ideal:1},echoCancellation:true,noiseSuppression:true,autoGainControl:true
    }});
    for(const track of stream.getAudioTracks()){
      track.enabled=false;
      track.addEventListener('ended',()=>{if(!closed)onEnded();});
    }
    await context.audioWorklet.addModule(new URL('voice-worklet.js',document.baseURI));
    source=context.createMediaStreamSource(stream);
    worklet=new AudioWorkletNode(context,'lucas-voice-input');
    output=context.createGain();
    output.gain.value=0;
    source.connect(worklet).connect(output).connect(context.destination);
  }catch(error){
    close();
    throw error;
  }
  const gate=voiceGate(context.sampleRate,onSpeech,onTurn);
  worklet.port.onmessage=event=>{if(active)gate.accept(event.data);};
  return {
    begin(){
      gate.reset();
      active=true;
      for(const track of stream.getAudioTracks())track.enabled=true;
    },
    pause(){
      active=false;
      gate.reset();
      for(const track of stream.getAudioTracks())track.enabled=false;
    },
    finish:()=>gate.finish(),
    async play(bytes,onEnded){
      const audio=await context.decodeAudioData(bytes);
      if(closed)throw new Error('Voice chat ended.');
      const player=context.createBufferSource();
      player.buffer=audio;
      player.connect(context.destination);
      player.onended=onEnded;
      player.start();
      return {cancel(){
        player.onended=null;
        try{player.stop();}catch{}
        player.disconnect();
      }};
    },
    close
  };
};
