// PeerJS provides a free public signaling broker; gameplay input travels over a direct WebRTC DataChannel.
export class GameLink {
  constructor(onStatus,onInput,onCommand){this.peer=null;this.conn=null;this.onStatus=onStatus;this.onInput=onInput;this.onCommand=onCommand;this.hostId=null;this.deviceId=null;this.lastSeen=0;}
  startHost(){return new Promise((resolve,reject)=>{
    if(!window.Peer){reject(new Error('PeerJS failed to load. Check internet access.'));return;}
    this.peer=new Peer(undefined,window.APEX_PEER||{debug:1});
    const timeout=setTimeout(()=>reject(new Error('Signaling server timeout. Check internet access and retry.')),12000);
    this.peer.on('open',id=>{clearTimeout(timeout);this.hostId=id;this.onStatus('ready');resolve(id);});
    this.peer.on('connection',conn=>{
      const id=conn.metadata&&conn.metadata.id||conn.peer,cur=this.conn;
      // A second phone cannot steal the seat from a phone that is still sending input (this made two phones kick each other out).
      if(cur&&cur.open&&this.deviceId!==id&&performance.now()-this.lastSeen<3000){conn.on('open',()=>{try{conn.send({type:'busy',reason:'seat-taken'});}catch(e){}setTimeout(()=>conn.close(),300);});return;}
      this.conn=conn;this.deviceId=id;this.lastSeen=performance.now();if(cur&&cur!==conn&&cur.open)cur.close();this.bindConnection(conn);});
    this.peer.on('error',err=>this.onStatus('error',err));
    this.peer.on('disconnected',()=>{this.onStatus('offline');if(!this.peer.destroyed)try{this.peer.reconnect();}catch(e){}});
  });}
  bindConnection(conn){
    conn.on('open',()=>this.onStatus('connected'));
    conn.on('data',data=>{if(!data||conn!==this.conn)return;this.lastSeen=performance.now();if(data.type==='input')this.onInput(data.buttons||{});else if(['pause','restart','camera'].includes(data.type))this.onCommand(data.type);});
    conn.on('close',()=>{if(conn!==this.conn)return;this.onStatus('ready');this.onInput({});});
    conn.on('error',e=>this.onStatus('error',e));
  }
  send(data){if(this.conn&&this.conn.open){try{this.conn.send(data);return true;}catch(e){this.onStatus('error',e);}}return false;}
}
