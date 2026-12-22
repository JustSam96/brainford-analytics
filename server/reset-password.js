/* Recovery for a lost password or lost authenticator phone. Needs access to the server itself.
   Usage: node server/reset-password.js <username> <new password> [--no-2fa]      then restart the server. */
const path=require('path'),crypto=require('crypto'),U=require('./util');
const [,,name,pw,flag]=process.argv,dir=process.env.BF_DATA||path.join(__dirname,'data'),f=path.join(dir,'users.json');
if(!name||!pw){console.log('Usage: node server/reset-password.js <username> <new password> [--no-2fa]');process.exit(1)}
if(pw.length<8){console.log('The password must be at least 8 characters.');process.exit(1)}
const users=U.readJson(f,[]),u=users.find(x=>x.name.toLowerCase()===name.toLowerCase());
if(!u){console.log('No such user. Users: '+users.map(x=>x.name).join(', '));process.exit(1)}
u.salt=crypto.randomBytes(16).toString('hex');u.hash=U.hashPw(pw,u.salt);if(flag==='--no-2fa')u.totp=null;U.atomicWrite(f,JSON.stringify(users));
const sf=path.join(dir,'sessions.json');U.atomicWrite(sf,JSON.stringify(Object.fromEntries(Object.entries(U.readJson(sf,{})).filter(([,s])=>s.u!==u.name))));
console.log('Password changed for '+u.name+(flag==='--no-2fa'?' and two-step sign-in turned off':'')+'. Restart the server now so it picks this up.');
