// PeerJS provides a free public signaling broker; gameplay input travels over a direct WebRTC DataChannel.
export class GameLink {
  constructor(onStatus,onInput,onCommand){this.peer=null;this.conn=null;this.onStatus=onStatus;this.onInput=onInput;this.onCommand=onCommand;this.hostId=null;}
  startHost(){return new Promise((resolve,reject)=>{
    if(!window.Peer){reject(new Error('PeerJS failed to load. Check internet access.'));return;}
    this.peer=new Peer(undefined,{debug:1});
    const timeout=setTimeout(()=>reject(new Error('Signaling server timeout. Check internet access and retry.')),12000);
    this.peer.on('open',id=>{clearTimeout(timeout);this.hostId=id;this.onStatus('ready');resolve(id);});
    this.peer.on('connection',conn=>{const old=this.conn;this.conn=conn;if(old&&old.open)old.close();this.bindConnection(conn);});
    this.peer.on('error',err=>this.onStatus('error',err));
    this.peer.on('disconnected',()=>this.onStatus('offline'));
  });}
  bindConnection(conn){
    conn.on('open',()=>this.onStatus('connected'));
    conn.on('data',data=>{if(!data||conn!==this.conn)return;if(data.type==='input')this.onInput(data.buttons||{});else if(['pause','restart','camera'].includes(data.type))this.onCommand(data.type);});
    conn.on('close',()=>{if(conn!==this.conn)return;this.onStatus('ready');this.onInput({});});
    conn.on('error',e=>this.onStatus('error',e));
  }
  send(data){if(this.conn&&this.conn.open){try{this.conn.send(data);return true;}catch(e){this.onStatus('error',e);}}return false;}
}
