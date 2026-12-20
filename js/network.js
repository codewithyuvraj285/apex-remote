// PeerJS provides a free public signaling broker; gameplay input travels over a direct WebRTC DataChannel.
export class GameLink {
  constructor(onStatus,onInput){this.peer=null;this.conn=null;this.onStatus=onStatus;this.onInput=onInput;this.hostId=null;this.retryTimer=null;}
  startHost(){return new Promise((resolve,reject)=>{if(!window.Peer){reject(new Error('PeerJS failed to load. Check internet access.'));return;}this.peer=new Peer(undefined,{debug:1});const timeout=setTimeout(()=>reject(new Error('Signaling server timeout. Check internet access and retry.')),12000);this.peer.on('open',id=>{clearTimeout(timeout);this.hostId=id;this.onStatus('ready');resolve(id);});this.peer.on('connection',conn=>{if(this.conn&&this.conn.open)this.conn.close();this.conn=conn;this.bindConnection(conn);});this.peer.on('error',err=>{this.onStatus('error',err);});this.peer.on('disconnected',()=>this.onStatus('offline'));});}
  bindConnection(conn){conn.on('open',()=>this.onStatus('connected'));conn.on('data',data=>{if(data&&data.type==='input')this.onInput(data.buttons||{});else if(data&&data.type==='pause')this.onInput({pause:true});else if(data&&data.type==='restart')this.onInput({restart:true});});conn.on('close',()=>{this.onStatus('ready');this.onInput({});});conn.on('error',e=>this.onStatus('error',e));}
  send(data){if(this.conn&&this.conn.open){try{this.conn.send(data);return true;}catch(e){this.onStatus('error',e);}}return false;}
  destroy(){if(this.conn)this.conn.close();if(this.peer)this.peer.destroy();this.conn=null;this.peer=null;}
}
