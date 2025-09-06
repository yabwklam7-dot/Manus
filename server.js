// server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'));
    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
    res.end(html);
  } else {
    res.writeHead(404); res.end();
  }
});

const wss = new WebSocket.Server({ server });

let players = {}; // {id: {mode, team, x,y,hp}}

function broadcast(data, except = null) {
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN && client !== except) {
      client.send(JSON.stringify(data));
    }
  });
}

wss.on('connection', ws => {
  const id = Date.now() + "_" + Math.floor(Math.random()*1000);
  players[id] = {id, mode: null, team: null, x: 400, y: 300, hp:100};

  ws.send(JSON.stringify({type:"welcome", id, players}));

  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch(e){ return; }

    if(msg.type === "chooseMode"){
      players[id].mode = msg.mode;
      if(msg.mode === "clash"){
        players[id].team = Object.values(players).filter(p=>p.mode==="clash" && p.team==="A").length <=
                          Object.values(players).filter(p=>p.mode==="clash" && p.team==="B").length ? "A" : "B";
      }
    }

    if(msg.type === "move"){
      players[id].x += msg.dx;
      players[id].y += msg.dy;
    }

    if(msg.type === "attack"){
      // بس تبسيط: هجوم ينقص HP عشوائي
      Object.values(players).forEach(p=>{
        if(p.id !== id && p.mode === players[id].mode){
          p.hp = Math.max(0, p.hp - 10);
        }
      });
    }

    broadcast({type:"update", players});
  });

  ws.on('close', ()=> {
    delete players[id];
    broadcast({type:"update", players});
  });
});

server.listen(PORT, ()=> console.log('🚀 Server running on port', PORT));){
    const t = players[id].team;
    if(teams[t]) teams[t].members = teams[t].members.filter(x=>x!==id);
    delete players[id];
  }
  broadcast({type:'leave', id});
}

function applyInput(p, input){
  const spd = 180/30;
  if(!p.alive) return;
  let ax=0, ay=0;
  if(input.u) ay -= 1;
  if(input.d) ay += 1;
  if(input.l) ax -= 1;
  if(input.r) ax += 1;
  const len = Math.hypot(ax,ay) || 1;
  p.vx = (ax/len)*spd;
  p.vy = (ay/len)*spd;
  if(input.fire) {
    const nowt = now();
    if(nowt - p.weapon.lastFire >= p.weapon.fireRate && p.weapon.mag>0){
      p.weapon.lastFire = nowt; p.weapon.mag--;
      bullets.push({
        id: 'b'+Math.floor(Math.random()*1e9),
        owner: p.id,
        x: p.x, y: p.y,
        dx: Math.cos(input.ang), dy: Math.sin(input.ang),
        speed: 800/30, life: 2000, born: now()
      });
      broadcast({type:'shoot', id:p.id, x:p.x, y:p.y, ang: input.ang});
    }
  }
  if(input.reload){
    p.weapon.mag = p.weapon.ammo;
  }
  if(input.ninja && p.ninjaLeft>0 && !p.isNinja){
    p.isNinja = true; p.ninjaLeft--; p.invisibleUntil = now()+6000;
    p.dashUntil = now()+200; // quick dash start
    broadcast({type:'ninja', id:p.id, until: p.invisibleUntil});
  }
  if(input.respawn && !p.alive && p.respawnAt && now()>=p.respawnAt){
    p.alive = true; p.hp = 100; p.x = rand(80,MAP_W-80); p.y = rand(80,MAP_H-80); p.respawnAt=0;
    broadcast({type:'respawn', id:p.id, x:p.x, y:p.y});
  }
}

function collide(a,b,r){
  return Math.hypot(a.x-b.x,a.y-b.y) < (r || (a.r||16)+(b.r||16));
}

function serverTick(){
  const dt = 1000/TICK_RATE;
  // update players
  for(const id in players){
    const p = players[id];
    if(!p.alive) continue;
    // movement
    p.x += p.vx * dt/1000 * 30;
    p.y += p.vy * dt/1000 * 30;
    p.x = Math.max(20, Math.min(MAP_W-20, p.x));
    p.y = Math.max(20, Math.min(MAP_H-20, p.y));
    // ninja invisibility expire
    if(p.isNinja && now() > p.invisibleUntil){ p.isNinja = false; broadcast({type:'ninja_end', id:p.id}); }
    // bullets collision
  }
  // update bullets
  for(let i=bullets.length-1;i>=0;i--){
    const b = bullets[i];
    const age = now()-b.born;
    if(age> b.life){ bullets.splice(i,1); continue; }
    b.x += b.dx * b.speed;
    b.y += b.dy * b.speed;
    // check bounds
    if(b.x<0||b.x>MAP_W||b.y<0||b.y>MAP_H){ bullets.splice(i,1); continue; }
    // check hit players
    for(const id in players){
      const p = players[id];
      if(!p.alive) continue;
      if(p.id === b.owner) continue;
      const dist = Math.hypot(p.x-b.x,p.y-b.y);
      if(dist < 18){
        p.hp -= 25;
        bullets.splice(i,1);
        broadcast({type:'hit', target:p.id, by:b.owner, hp:p.hp});
        if(p.hp<=0){ p.alive=false; p.respawnAt = (mode==='clash'? now()+3000 : 0); broadcast({type:'death', id:p.id, by:b.owner}); players[b.owner].score++; }
        break;
      }
    }
  }
  // pickups
  for(let i=pickups.length-1;i>=0;i--){
    const pk = pickups[i];
    for(const id in players){
      const p = players[id];
      if(!p.alive) continue;
      if(Math.hypot(p.x-pk.x,p.y-pk.y) < 22){
        if(pk.type === 'hp') { p.hp = Math.min(100,p.hp+40); }
        if(pk.type === 'ammo') { p.weapon.mag = p.weapon.ammo; }
        pickups.splice(i,1); broadcast({type:'pickup', who:p.id, item:pk.type}); break;
      }
    }
  }
  // BR zone shrinking
  if(mode==='br' && brZone.shrinking){
    if(brZone.r > brZone.targetR) brZone.r -= 0.5;
  }
  // broadcast state snapshot
  const snap = {type:'state', time: now(), players: {}, bullets: bullets.map(b=>({id:b.id,x:b.x,y:b.y,owner:b.owner})), pickups, brZone:{x:brZone.x,y:brZone.y,r:brZone.r}};
  for(const id in players){
    const p = players[id];
    snap.players[id] = {x:p.x,y:p.y,hp:p.hp,alive:p.alive,team:p.team,isNinja:p.isNinja,score:p.score,name:p.name};
  }
  broadcast(snap);
}

wss.on('connection', (ws) => {
  const id = createPlayer(ws);
  ws.send(JSON.stringify({type:'welcome', id, map:{w:MAP_W,h:MAP_H}, mode}));
  broadcast({type:'join', id, player: players[id]});
  ws.on('message', (data) => {
    try{
      const msg = JSON.parse(data.toString());
      if(msg.type === 'input' && players[id]){
        players[id].lastPing = now();
        players[id].inputSeq = msg.seq || players[id].inputSeq+1;
        applyInput(players[id], msg);
      }
      if(msg.type === 'set_mode'){
        if(['clash','br','lonewolf','lobby'].includes(msg.mode)) { mode = msg.mode; if(mode==='br'){ brZone.r = Math.max(MAP_W,MAP_H)/1.4; brZone.shrinking=true; brZone.targetR = 120; } broadcast({type:'mode', mode}); }
      }
    }catch(e){}
  });
  ws.on('close', ()=> removePlayer(id));
});

setInterval(serverTick, 1000/TICK_RATE);
server.listen(PORT, ()=> console.log('Server listening', PORT));