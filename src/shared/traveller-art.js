// The traveller's drawing: a flat, simple character built from parts. Pure functions that return
// SVG markup, so the same file draws the game's travellers and the design page's previews.
// Everything is drawn in a 64 x 64 box. src/shared/avatar.ts owns looks, saving and the builder.
//
// Hats and hair: each hat has a clip line, and hair is only drawn below it while the hat is on.
// Tall styles (quiff, bun, space buns, mohawk, the top of an afro or curls) drop their top part
// under a hat, so hair never pokes out over one. Open-top hats (visor, headphones, shades, flower
// crown) leave the hair as it is.
const mix=(a,b,t)=>{const c=(h,i)=>parseInt(h.slice(1+i*2,3+i*2),16);return '#'+[0,1,2].map(i=>Math.round(c(a,i)+(c(b,i)-c(a,i))*t).toString(16).padStart(2,'0')).join('');};
const dk=(c,t=.18)=>mix(c,'#2b1a24',t), lt=(c,t=.3)=>mix(c,'#ffffff',t);
const INK='#1d2433';
let seq=0, F=INK;

export const SKIN=['#fde3cc','#f6cfae','#eebb92','#e2a678','#cb8c5c','#b07345','#8f5b3b','#7a4a2f','#653d26','#50301e'];
export const HAIRC=['#231a1a','#4a3121','#7a4a2a','#a6472a','#d8793a','#e4b85c','#f2e3b3','#a9a39b','#efebe4','#3d74d6','#ee71ae','#3fae7a','#7c58c9'];
export const PAL=['#2a3350','#d9452b','#f08a2c','#efb229','#2eba7a','#1f9a8f','#2c90d7','#e356a2','#7c58c9','#f4efe6','#25282e','#a07850'];
export const SKIN_NAMES=['Very light','Light','Fair','Medium','Tan','Golden brown','Brown','Dark brown','Deep','Very deep'];
export const HAIRC_NAMES=['Black','Dark brown','Brown','Auburn','Ginger','Blond','Platinum','Grey','White','Blue','Pink','Green','Purple'];
export const PAL_NAMES=['Navy','Red','Orange','Yellow','Green','Teal','Blue','Pink','Purple','Cream','Black','Tan'];
export const BG_NAMES=['Sky','Butter','Rose','Mint','Lilac','Peach','Sage','Sand','Aqua','Night'];
export const BG=['#cfe3ef','#f6ebb4','#f4d0dc','#cfeadb','#e3dcf5','#fbd9c0','#d9e7c4','#ece5d6','#bfe0e6','#2a3350'];

/* ---------- hair ---------- */
// Each style: back(c,hat) drawn behind the head, front(c,hat,skin) drawn over it.
// hat is true when a hat sits on the head: styles drop anything that would stand above it.
const capShort='M18.6 30.5C17.4 20.6 22.6 14.4 32 14.4S46.6 20.6 45.4 30.5C44.7 27.2 43.7 25 41.9 23.4C37.2 25.4 29 24.6 24.6 22.4C22.4 24.4 19.7 26.9 18.6 30.5Z';
const capTight='M18.8 29C18 20.4 23.2 15.2 32 15.2S46 20.4 45.2 29C44.2 25.4 42 23.2 38.6 22.4C34.6 21.6 29.4 21.6 25.4 22.4C22 23.2 19.8 25.4 18.8 29Z';
const capPart='M18.4 34C16.8 22 22.4 14.4 32 14.4S47.2 22 45.6 34C44.8 28.6 43 25 39.6 23.4C36 22.2 33.2 20.2 32 17.8C30.8 20.2 28 22.2 24.4 23.4C21 25 19.2 28.6 18.4 34Z';
const HAIR={
 none:{n:'Bald',back:()=>'',front:()=>''},
 buzz:{n:'Buzz cut',back:()=>'',front:(c,h,s)=>`<path d="M19 27.6C18.6 20 23.6 15.6 32 15.6S45.4 20 45 27.6C43.6 24.6 41 23.2 38 22.8C34 22.3 30 22.3 26 22.8C23 23.2 20.4 24.6 19 27.6Z" fill="${mix(c,s,.42)}"/>`},
 short:{n:'Short',back:()=>'',front:c=>`<path d="${capShort}" fill="${c}"/><path d="M27 16.2C31 15.2 36.4 15.8 39.6 18" stroke="${lt(c,.22)}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`},
 side:{n:'Side part',back:()=>'',front:c=>`<path d="M18.6 30.5C17.4 20.6 22.6 14.4 32 14.4S46.6 20.6 45.4 30.5C44.8 27.6 44 25.6 42.6 24.2C40.4 22.4 38.6 21.4 36.8 20.6C33 24.6 26.6 26.4 21.4 26C20.2 27.4 19.2 28.8 18.6 30.5Z" fill="${c}"/><path d="M36.8 20.6C35.2 18.4 35 16.8 35.4 15.2" stroke="${dk(c,.3)}" stroke-width="1" fill="none" stroke-linecap="round"/>`},
 quiff:{n:'Quiff',back:()=>'',front:(c,h)=>`<path d="${capShort}" fill="${c}"/>${h?'':`<path d="M22.6 20.2C21.6 13.2 27 8.4 34.4 9.2C40.8 9.8 44.4 14.4 43.4 19.6C40.6 16.4 37 15.6 33.4 16.6C29.6 17.6 26 19.4 22.6 20.2Z" fill="${c}"/><path d="M27.4 13.2C30.6 10.8 36.2 10.8 39.6 13.4" stroke="${lt(c,.22)}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`}`},
 curly:{n:'Curly',back:(c,h)=>'',front:(c,h)=>{const pts=h?[[19,28.6],[20.6,24],[45,28.6],[43.4,24]]:[[19,28.6],[19.6,23.4],[22.4,19],[26.6,16],[32,15],[37.4,16],[41.6,19],[44.4,23.4],[45,28.6]];
   const r=h?3.6:4.2;return (h?'':`<path d="${capTight}" fill="${c}"/>`)+pts.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('')+(h?'':`<circle cx="28" cy="21.6" r="3.4" fill="${c}"/><circle cx="35.6" cy="21.4" r="3.4" fill="${c}"/><circle cx="31.6" cy="22.4" r="2.6" fill="${c}"/>`);}},
 afro:{n:'Afro',back:(c,h)=>h?`<ellipse cx="32" cy="30.5" rx="17.6" ry="11.4" fill="${c}"/>`:`<ellipse cx="32" cy="24" rx="19.2" ry="16.4" fill="${c}"/>`,front:(c,h)=>h?'':`<path d="M19.2 29C18.6 21 23.4 16.4 32 16.4S45.4 21 44.8 29C43.4 25.6 41 23.8 37.6 23.2C34 22.6 30 22.6 26.4 23.2C23 23.8 20.6 25.6 19.2 29Z" fill="${c}"/>`},
 bob:{n:'Bob',back:c=>`<path d="M16.4 41C14.4 26 19.4 14.4 32 14.4S49.6 26 47.6 41Z" fill="${dk(c,.12)}"/>`,front:c=>`<path d="M16.8 41C15.4 23 21 14.4 32 14.4S48.6 23 47.2 41H43.4C44.4 34 44 28.6 42.4 25.2C36 25.8 28 25.8 21.6 25.2C20 28.6 19.6 34 20.6 41Z" fill="${c}"/><path d="M25 17C29.6 15.4 35.6 15.6 39.6 17.8" stroke="${lt(c,.22)}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`},
 long:{n:'Long',back:c=>`<path d="M14.8 57C12.6 31 18 14.4 32 14.4S51.4 31 49.2 57Z" fill="${dk(c,.14)}"/>`,front:c=>`<path d="M17.6 50C15.8 26 21.6 14.4 32 14.4S48.2 26 46.4 50H43.4C44 37 43 28 39.8 23.6C36 22.2 33.4 20 32 17.6C30.6 20 28 22.2 24.2 23.6C21 28 20 37 20.6 50Z" fill="${c}"/>`},
 wavy:{n:'Wavy',back:c=>`<path d="M15 56C12 50 15.6 46 13.6 40C11.6 33 15 26 17.6 21C20.4 16.6 25.4 14.4 32 14.4S43.6 16.6 46.4 21C49 26 52.4 33 50.4 40C48.4 46 52 50 49 56Z" fill="${dk(c,.14)}"/>`,front:c=>`<path d="M18.4 49C15.6 45 18.6 41 16.8 36.4C15.6 28 20 14.4 32 14.4S48.4 28 47.2 36.4C45.4 41 48.4 45 45.6 49H43.2C44.4 44.6 42.2 41 43.4 36.6C44 30 42 25.6 39.6 23.6C36 22.4 33.4 20.2 32 17.6C30.6 20.2 28 22.4 24.4 23.6C22 25.6 20 30 20.6 36.6C21.8 41 19.6 44.6 20.8 49Z" fill="${c}"/>`},
 ponytail:{n:'Ponytail',back:c=>`<path d="M43 21.6C49.6 22.4 52.6 29 51.2 35.4C50.2 40 47.6 43.4 45.6 45.4C46.6 40.4 46.4 34.6 43.6 29.6Z" fill="${dk(c,.08)}"/>`,front:c=>`<path d="${capTight}" fill="${c}"/><path d="M42.6 20.2l2.6 1.6l-1 2.6l-2.8-1z" fill="${PAL[1]}"/>`},
 bun:{n:'Top bun',back:()=>'',front:(c,h)=>(h?'':`<circle cx="32" cy="11.4" r="5.6" fill="${c}"/><path d="M28.6 9.4C30.4 7.8 33.6 7.8 35.4 9.4" stroke="${lt(c,.22)}" stroke-width="1.2" fill="none" stroke-linecap="round"/>`)+`<path d="${capTight}" fill="${c}"/>`},
 spacebuns:{n:'Space buns',back:()=>'',front:(c,h)=>(h?'':`<circle cx="21" cy="15.4" r="5.2" fill="${c}"/><circle cx="43" cy="15.4" r="5.2" fill="${c}"/>`)+`<path d="${capPart}" fill="${c}"/>`},
 braids:{n:'Braids',back:()=>'',front:c=>{let b='';for(const x of [18.6,45.4])for(let i=0;i<6;i++){const y=33+i*4.2;b+=`<ellipse cx="${x}" cy="${y}" rx="${2.9-i*.12}" ry="2.6" fill="${i%2?dk(c,.12):c}"/>`;}return b+`<circle cx="18.6" cy="57.4" r="1.4" fill="${PAL[3]}"/><circle cx="45.4" cy="57.4" r="1.4" fill="${PAL[3]}"/><path d="${capPart}" fill="${c}"/>`;}},
 mohawk:{n:'Mohawk',back:()=>'',front:(c,h,s)=>`<path d="M19 27.6C18.6 20 23.6 15.6 32 15.6S45.4 20 45 27.6C43.6 24.6 41 23.2 38 22.8C34 22.3 30 22.3 26 22.8C23 23.2 20.4 24.6 19 27.6Z" fill="${mix(c,s,.55)}"/>`+(h?'':`<path d="M28.4 23.2L27 15L28.2 7.4L31 10.4L32.4 4.8L34.6 9.6L37.4 7.6L36.6 15L35.6 23.2Z" fill="${c}"/>`)},
};

/* ---------- hats ---------- */
// clip: hair is only drawn below this line when the hat is on. null = open-top hat, hair stays.
const HAT={
 none:{n:'No hat',clip:null,d:'',draw:()=>''},
 explorer:{n:'Explorer',clip:22.4,d:'#d6b679',draw:c=>`<path d="M21.4 21.4C21 14 25.4 10.4 32 10.4S43 14 42.6 21.4Z" fill="${c}"/><ellipse cx="32" cy="22" rx="18.6" ry="3.4" fill="${dk(c,.1)}"/><path d="M21.2 18.6Q32 21.2 42.8 18.6V21.4Q32 24 21.2 21.4Z" fill="${dk(c,.45)}"/><path d="M27 12.4Q32 11 37 12.4" stroke="${lt(c,.3)}" stroke-width="1.2" fill="none" stroke-linecap="round"/>`},
 bucket:{n:'Bucket hat',clip:21.2,d:'#7fb6a2',draw:c=>`<path d="M22.4 20L23.6 12.6C26 10.6 38 10.6 40.4 12.6L41.6 20Z" fill="${c}"/><path d="M14.2 25.2L19.4 19.2H44.6L49.8 25.2C40 28.2 24 28.2 14.2 25.2Z" fill="${dk(c,.12)}"/><path d="M20.6 21.6H43.4" stroke="${lt(c,.25)}" stroke-width=".9" stroke-dasharray="1.6 1.4"/>`},
 cap:{n:'Cap',clip:23,d:'#d9452b',draw:c=>`<path d="M19.6 23.4C19.2 14.6 24.6 11.2 32 11.2S44.8 14.6 44.4 23.4Z" fill="${c}"/><path d="M32 11.2V23.4" stroke="${dk(c,.2)}" stroke-width=".9"/><circle cx="32" cy="11.4" r="1.3" fill="${dk(c,.25)}"/><path d="M17.4 23.4Q32 20 46.6 23.4Q47.4 27.2 32 27.6Q16.6 27.2 17.4 23.4Z" fill="${dk(c,.18)}"/><circle cx="32" cy="18" r="2.6" fill="${lt(c,.85)}"/>`},
 backcap:{n:'Backwards cap',clip:23,d:'#2c90d7',draw:c=>`<ellipse cx="32" cy="12.6" rx="9.4" ry="2.8" fill="${dk(c,.22)}"/><path d="M19.6 23.6C19.2 14.6 24.6 11.6 32 11.6S44.8 14.6 44.4 23.6Z" fill="${c}"/><path d="M28.4 23.6Q28.4 19.8 32 19.8T35.6 23.6Z" fill="${dk(c,.35)}"/><path d="M19.8 22.4H44.2" stroke="${dk(c,.15)}" stroke-width="1.2"/>`},
 beanie:{n:'Beanie',clip:24,d:'#e356a2',draw:c=>`<circle cx="32" cy="10.6" r="3.4" fill="${lt(c,.35)}"/><path d="M19.4 24C19.4 15 24.6 12 32 12S44.6 15 44.6 24Z" fill="${c}"/><rect x="18.4" y="21.2" width="27.2" height="5.4" rx="2.4" fill="${dk(c,.14)}"/>${[22,25.5,29,32.5,36,39.5,43].map(x=>`<path d="M${x-.5} 22.4v3" stroke="${dk(c,.32)}" stroke-width=".8" stroke-linecap="round"/>`).join('')}`},
 sunhat:{n:'Sun hat',clip:21.6,d:'#eccf8f',draw:c=>`<ellipse cx="32" cy="22.2" rx="22.4" ry="4.6" fill="${dk(c,.08)}"/><path d="M22.4 21.4C22 14 26 11 32 11S42 14 41.6 21.4Z" fill="${c}"/><path d="M22.2 18.4Q32 20.8 41.8 18.4V21.2Q32 23.6 22.2 21.2Z" fill="${PAL[1]}"/><circle cx="40.6" cy="19.8" r="2.4" fill="${PAL[3]}"/><circle cx="40.6" cy="19.8" r="1" fill="${PAL[2]}"/>`},
 cowboy:{n:'Cowboy hat',clip:21.6,d:'#a46a3c',draw:c=>`<path d="M22.2 21.2C21.2 14.4 23.8 10.4 27.8 11.2C29.8 11.6 30.8 12.8 32 12.6C33.2 12.8 34.2 11.6 36.2 11.2C40.2 10.4 42.8 14.4 41.8 21.2Z" fill="${c}"/><path d="M22 18.6Q32 20.4 42 18.6V21.2Q32 23 22 21.2Z" fill="${dk(c,.45)}"/><path d="M10.4 18.4C13 23.6 22 25.4 32 25.4S51 23.6 53.6 18.4C49 21 41 21.8 32 21.8S15 21 10.4 18.4Z" fill="${dk(c,.1)}"/>`},
 beret:{n:'Beret',clip:19.4,d:'#d9452b',draw:c=>`<path d="M30.6 10.6l.6-2.4l1.4.2l-.2 2.4z" fill="${dk(c,.3)}"/><ellipse cx="30.6" cy="17" rx="15.4" ry="6.4" transform="rotate(-9 30.6 17)" fill="${c}"/><path d="M17.6 21.2Q30 24.4 43.4 18.8" stroke="${dk(c,.22)}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`},
 captain:{n:'Captain hat',clip:22.4,d:'#2a3350',draw:c=>`<path d="M16.6 15.8Q32 8.4 47.4 15.8L44.2 20.6H19.8Z" fill="#f7f3ea"/><path d="M16.6 15.8Q32 8.4 47.4 15.8" stroke="#ddd5c4" stroke-width="1" fill="none"/><rect x="19.8" y="19.4" width="24.4" height="4.8" fill="${c}"/><path d="M19.6 23.6Q32 29 44.4 23.6Q32 25.8 19.6 23.6Z" fill="${INK}"/><path d="M29.2 21.8l2.8-1.8l2.8 1.8l-2.8 1.8z" fill="${PAL[3]}"/>`},
 pilot:{n:'Pilot cap',clip:64,clipBack:33,d:'#8a5a3a',draw:c=>`<path d="M17.6 35C16 19 22.4 14 32 14S48 19 46.4 35C46 37.2 43 37.6 42.4 35.4C42 27.6 38.6 24.4 32 24.4S22 27.6 21.6 35.4C21 37.6 18 37.2 17.6 35Z" fill="${c}"/><path d="M19.6 26.6Q32 22 44.4 26.6" stroke="${dk(c,.3)}" stroke-width="1" fill="none"/><path d="M19.4 21.6H44.6" stroke="${INK}" stroke-width="1.6"/><circle cx="27.2" cy="21.4" r="4" fill="${INK}"/><circle cx="36.8" cy="21.4" r="4" fill="${INK}"/><circle cx="27.2" cy="21.4" r="2.8" fill="#9fd0ea"/><circle cx="36.8" cy="21.4" r="2.8" fill="#9fd0ea"/><path d="M25.8 20.2l1.4-.8M35.4 20.2l1.4-.8" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>`},
 boater:{n:'Straw boater',clip:22,d:'#e7c77e',draw:c=>`<rect x="22" y="13.8" width="20" height="7.6" rx="1.4" fill="${c}"/><ellipse cx="32" cy="21.6" rx="17.4" ry="2.8" fill="${dk(c,.1)}"/><rect x="22" y="17.4" width="20" height="3" fill="${PAL[0]}"/><path d="M23.4 15.4H40.6" stroke="${dk(c,.15)}" stroke-width=".7" stroke-dasharray="1.4 1.2"/>`},
 visor:{n:'Sun visor',clip:null,d:'#2eba7a',draw:c=>`<path d="M19.4 23.8Q32 17.6 44.6 23.8L44.2 21Q32 15.6 19.8 21Z" fill="${c}"/><path d="M18.6 23.4Q32 20.4 45.4 23.4Q46.6 27.4 32 27.6Q17.4 27.4 18.6 23.4Z" fill="${dk(c,.2)}"/>`},
 headphones:{n:'Headphones',clip:null,d:'#25282e',draw:c=>`<path d="M18.6 30C17.6 16 24 9.6 32 9.6S46.4 16 45.4 30" stroke="${c}" stroke-width="2.6" fill="none" stroke-linecap="round"/><rect x="15" y="26.4" width="6.4" height="9.6" rx="3" fill="${c}"/><rect x="42.6" y="26.4" width="6.4" height="9.6" rx="3" fill="${c}"/><rect x="16.4" y="28" width="2.4" height="6.4" rx="1.2" fill="${lt(c,.4)}"/><rect x="45.2" y="28" width="2.4" height="6.4" rx="1.2" fill="${lt(c,.4)}"/>`},
 shades:{n:'Shades on head',clip:null,d:'#25282e',draw:c=>`<path d="M20.4 18.6Q32 15.4 43.6 18.6" stroke="${c}" stroke-width="1.3" fill="none"/><rect x="22.2" y="15.6" width="8.6" height="5.4" rx="2.6" fill="${c}"/><rect x="33.2" y="15.6" width="8.6" height="5.4" rx="2.6" fill="${c}"/><path d="M24 17.2l2.4-.6M35 17.2l2.4-.6" stroke="#fff" stroke-opacity=".6" stroke-width=".9" stroke-linecap="round"/>`},
 flowers:{n:'Flower crown',clip:null,d:'#e356a2',draw:c=>{const f=[[20.4,21.8,c],[24.4,18.4,PAL[3]],[29,16.6,lt(c,.4)],[34.4,16.6,c],[39.2,18.2,PAL[3]],[43.4,21.6,lt(c,.4)]];return `<path d="M19.6 23Q32 12.4 44.4 23" stroke="#3f9a5c" stroke-width="1.4" fill="none"/>`+f.map(([x,y,k])=>`<g fill="${k}">${[0,72,144,216,288].map(a=>`<circle cx="${(x+1.5*Math.cos(a*Math.PI/180)).toFixed(2)}" cy="${(y+1.5*Math.sin(a*Math.PI/180)).toFixed(2)}" r="1.3"/>`).join('')}</g><circle cx="${x}" cy="${y}" r=".9" fill="#fff6d6"/>`).join('');}},
 viking:{n:'Viking helmet',clip:22.6,d:'#9aa3ad',draw:c=>`<path d="M20.4 19.6C17.6 18.6 15.4 15 15.2 10.6C17.6 13.2 20 14.4 22.6 14.6Z" fill="#f4ecd8"/><path d="M43.6 19.6C46.4 18.6 48.6 15 48.8 10.6C46.4 13.2 44 14.4 41.4 14.6Z" fill="#f4ecd8"/><path d="M19.6 22.8C19.2 14.6 24.6 11 32 11S44.8 14.6 44.4 22.8Z" fill="${c}"/><rect x="18.8" y="20.2" width="26.4" height="3.6" rx="1.4" fill="${dk(c,.25)}"/><path d="M32 11.2V20.2" stroke="${dk(c,.2)}" stroke-width="1.6"/><circle cx="24" cy="22" r=".7" fill="${lt(c,.5)}"/><circle cx="40" cy="22" r=".7" fill="${lt(c,.5)}"/>`},
 propeller:{n:'Propeller cap',clip:23,d:'#2c90d7',draw:c=>`<path d="M19.6 23.4C19.2 14.6 24.6 11.2 32 11.2S44.8 14.6 44.4 23.4Z" fill="${c}"/><path d="M19.8 23.4C20 17 23.6 13 27.4 12L32 23.4Z" fill="${PAL[3]}"/><path d="M44.2 23.4C44 17 40.4 13 36.6 12L32 23.4Z" fill="${PAL[1]}"/><rect x="31.3" y="7.6" width="1.4" height="4" fill="${INK}"/><ellipse cx="27.6" cy="7.6" rx="4.4" ry="1.3" fill="${PAL[1]}"/><ellipse cx="36.4" cy="7.6" rx="4.4" ry="1.3" fill="${PAL[3]}"/><circle cx="32" cy="7.6" r="1.1" fill="${INK}"/><path d="M18.4 23.4Q32 21 45.6 23.4Q46 26 32 26.4Q18 26 18.4 23.4Z" fill="${dk(c,.2)}"/>`},
};

/* ---------- face ---------- */
const EYES={
 dots:{n:'Dots',d:()=>`<ellipse cx="27" cy="31.4" rx="1.6" ry="2" fill="${F}"/><ellipse cx="37" cy="31.4" rx="1.6" ry="2" fill="${F}"/><circle cx="27.6" cy="30.7" r=".55" fill="#fff"/><circle cx="37.6" cy="30.7" r=".55" fill="#fff"/>`},
 happy:{n:'Happy',d:()=>`<path d="M25 32.2Q27 29.6 29 32.2M35 32.2Q37 29.6 39 32.2" stroke="${F}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`},
 wink:{n:'Wink',d:()=>`<ellipse cx="27" cy="31.4" rx="1.6" ry="2" fill="${F}"/><circle cx="27.6" cy="30.7" r=".55" fill="#fff"/><path d="M35 31.6Q37 33.4 39 31.6" stroke="${F}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`},
 sleepy:{n:'Sleepy',d:()=>`<path d="M25 31.2Q27 33.2 29 31.2M35 31.2Q37 33.2 39 31.2" stroke="${F}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`},
 wide:{n:'Wide',d:()=>`<circle cx="27" cy="31.4" r="2.6" fill="#fff"/><circle cx="37" cy="31.4" r="2.6" fill="#fff"/><circle cx="27.4" cy="31.6" r="1.5" fill="${F}"/><circle cx="37.4" cy="31.6" r="1.5" fill="${F}"/><circle cx="27.9" cy="31" r=".45" fill="#fff"/><circle cx="37.9" cy="31" r=".45" fill="#fff"/>`},
 lashes:{n:'Lashes',d:()=>`<ellipse cx="27" cy="31.4" rx="1.6" ry="2" fill="${F}"/><ellipse cx="37" cy="31.4" rx="1.6" ry="2" fill="${F}"/><circle cx="27.6" cy="30.7" r=".55" fill="#fff"/><circle cx="37.6" cy="30.7" r=".55" fill="#fff"/><path d="M25.3 30.2l-1.3-.9M38.7 30.2l1.3-.9" stroke="${F}" stroke-width="1" stroke-linecap="round"/>`},
};
const BROWS={
 soft:{n:'Soft',d:c=>`<path d="M25 27.6Q27 26.6 29 27.4M35 27.4Q37 26.6 39 27.6" stroke="${c}" stroke-width="1.2" fill="none" stroke-linecap="round"/>`},
 straight:{n:'Straight',d:c=>`<path d="M25 27.4H29M35 27.4H39" stroke="${c}" stroke-width="1.4" stroke-linecap="round"/>`},
 raised:{n:'Raised',d:c=>`<path d="M25 26.8Q27 25.2 29 26.4M35 26.4Q37 25.2 39 26.8" stroke="${c}" stroke-width="1.2" fill="none" stroke-linecap="round"/>`},
 thick:{n:'Bold',d:c=>`<path d="M24.8 27.8Q27 25.8 29.4 27.2M34.6 27.2Q37 25.8 39.2 27.8" stroke="${c}" stroke-width="2" fill="none" stroke-linecap="round"/>`},
};
const MOUTH={
 smile:{n:'Smile',d:()=>`<path d="M29 36Q32 38.6 35 36" stroke="${F}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`},
 grin:{n:'Grin',d:()=>`<path d="M28.4 35.4H35.6Q35.4 39.4 32 39.4T28.4 35.4Z" fill="${F}"/><path d="M29.2 35.9H34.8V36.9H29.2Z" fill="#fff"/>`},
 laugh:{n:'Laugh',d:()=>`<path d="M27.8 35H36.2Q36 40.6 32 40.6T27.8 35Z" fill="${F}"/><path d="M29.6 39.2Q32 37.4 34.4 39.2Q33.4 40.6 32 40.6T29.6 39.2Z" fill="#ef7b86"/>`},
 small:{n:'Small',d:()=>`<path d="M30.6 36.2Q32 37.4 33.4 36.2" stroke="${F}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`},
 oh:{n:'Surprised',d:()=>`<ellipse cx="32" cy="37" rx="1.6" ry="2" fill="${F}"/>`},
 smirk:{n:'Smirk',d:()=>`<path d="M29.4 36.8Q32.6 37.6 35.2 35.4" stroke="${F}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`},
 tongue:{n:'Tongue out',d:()=>`<path d="M32.4 36.8h2.6v1.6a1.3 1.3 0 0 1-2.6 0z" fill="#ef7b86"/><path d="M29 36Q32 38.4 35.4 35.8" stroke="${F}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`},
};
const BEARD={
 none:{n:'None',d:()=>''},
 stubble:{n:'Stubble',d:c=>`<path d="M20.6 33C21 40.4 25.8 43.6 32 43.6S43 40.4 43.4 33C41.6 36.6 38 37.6 35.4 36.2Q32 35 28.6 36.2C26 37.6 22.4 36.6 20.6 33Z" fill="${c}" opacity=".28"/>`},
 moustache:{n:'Moustache',d:c=>`<path d="M27.6 35.6C28.6 33.4 30.6 33.2 32 34.2C33.4 33.2 35.4 33.4 36.4 35.6C34.6 35.2 33.2 35.4 32 35.8C30.8 35.4 29.4 35.2 27.6 35.6Z" fill="${c}"/>`},
 handlebar:{n:'Handlebar',d:c=>`<path d="M24.8 33.2C25.2 35.4 27 36 28.6 35C29.8 34.2 31 34 32 34.8C33 34 34.2 34.2 35.4 35C37 36 38.8 35.4 39.2 33.2C39.6 35.8 37.8 37.4 35.4 36.6C34 36.2 33 36 32 36.4C31 36 30 36.2 28.6 36.6C26.2 37.4 24.4 35.8 24.8 33.2Z" fill="${c}"/>`},
 goatee:{n:'Goatee',d:c=>`<path d="M27.6 35.6C28.6 33.4 30.6 33.2 32 34.2C33.4 33.2 35.4 33.4 36.4 35.6C35 35.4 33.4 35.4 32 35.8C30.6 35.4 29 35.4 27.6 35.6Z" fill="${c}"/><path d="M29.4 39.6Q32 38.8 34.6 39.6Q34.6 43.4 32 43.6Q29.4 43.4 29.4 39.6Z" fill="${c}"/>`},
 beard:{n:'Short beard',d:c=>`<path d="M19.6 30.4C19.6 39.6 24.6 44.6 32 44.6S44.4 39.6 44.4 30.4C43.4 34 41.6 36 39 36.4C36.4 34.4 34 34 32 34.6C30 34 27.6 34.4 25 36.4C22.4 36 20.6 34 19.6 30.4Z" fill="${c}"/>`},
 fullbeard:{n:'Full beard',d:c=>`<path d="M19.2 29.6C18.6 41 23.4 48.6 32 48.6S45.4 41 44.8 29.6C44 33.6 42 36 39.2 36.4C36.6 34.2 34 33.8 32 34.4C30 33.8 27.4 34.2 24.8 36.4C22 36 20 33.6 19.2 29.6Z" fill="${c}"/><path d="M28 44Q32 45.4 36 44" stroke="${dk(c,.25)}" stroke-width=".8" fill="none" stroke-linecap="round"/>`},
};
const MARK={
 none:{n:'None',d:()=>''},
 rosy:{n:'Rosy cheeks',d:()=>`<circle cx="23.4" cy="34.6" r="2.2" fill="#f2788a" opacity=".35"/><circle cx="40.6" cy="34.6" r="2.2" fill="#f2788a" opacity=".35"/>`},
 freckles:{n:'Freckles',d:s=>[[23,33.4],[25,34.6],[24.2,32.4],[39,33.4],[41,34.6],[39.8,32.4]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r=".55" fill="${dk(s,.4)}"/>`).join('')},
 mole:{n:'Beauty mark',d:s=>`<circle cx="36.6" cy="38.6" r=".7" fill="${dk(s,.55)}"/>`},
 sunburn:{n:'Sunburnt',d:()=>`<path d="M21.6 33.6Q32 30.6 42.4 33.6Q42 36.4 39 36Q32 33.4 25 36Q22 36.4 21.6 33.6Z" fill="#ef5a4a" opacity=".38"/>`},
 sunscreen:{n:'Sunscreen',d:()=>`<rect x="30.6" y="31.4" width="2.8" height="4" rx="1.4" fill="#fff" opacity=".9"/><path d="M22.4 33.6h3M38.6 33.6h3" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".9"/>`},
};
const ARM='stroke-width="1.1" stroke-linecap="round" fill="none"';
const GLASSES={
 none:{n:'None',d:()=>''},
 round:{n:'Round',d:()=>`<circle cx="27" cy="31.4" r="4.1" stroke="${INK}" stroke-width="1.2" fill="#fff" fill-opacity=".18"/><circle cx="37" cy="31.4" r="4.1" stroke="${INK}" stroke-width="1.2" fill="#fff" fill-opacity=".18"/><path d="M31.1 31Q32 30.2 32.9 31M22.9 30.6L19.8 29.8M41.1 30.6L44.2 29.8" stroke="${INK}" ${ARM}/>`},
 square:{n:'Square',d:()=>`<rect x="22.6" y="28" width="8.6" height="7" rx="1.8" stroke="${INK}" stroke-width="1.3" fill="#fff" fill-opacity=".18"/><rect x="32.8" y="28" width="8.6" height="7" rx="1.8" stroke="${INK}" stroke-width="1.3" fill="#fff" fill-opacity=".18"/><path d="M31.2 30.4H32.8M22.6 29.6L19.8 29M41.4 29.6L44.2 29" stroke="${INK}" ${ARM}/>`},
 sun:{n:'Sunglasses',d:()=>`<path d="M22 29H31.2V31.6C31.2 34.4 29.4 35.4 26.8 35.4C23.8 35.4 22 34.2 22 31.6Z" fill="${INK}"/><path d="M32.8 29H42V31.6C42 34.2 40.2 35.4 37.2 35.4C34.6 35.4 32.8 34.4 32.8 31.6Z" fill="${INK}"/><path d="M31.2 29.8H32.8M22 29.4L19.8 29M42 29.4L44.2 29" stroke="${INK}" ${ARM}/><path d="M23.8 30.6l2.2-.6M34.6 30.6l2.2-.6" stroke="#fff" stroke-opacity=".55" stroke-width=".9" stroke-linecap="round"/>`},
 aviator:{n:'Aviators',d:()=>`<path d="M22 29.2H31Q31.4 35.6 26.6 35.6Q22 35.6 22 29.2Z" fill="#4f6a4a" stroke="#c89a3c" stroke-width=".9"/><path d="M33 29.2H42Q42 35.6 37.4 35.6Q32.6 35.6 33 29.2Z" fill="#4f6a4a" stroke="#c89a3c" stroke-width=".9"/><path d="M31 29.6H33M22 29.4L19.8 29M42 29.4L44.2 29" stroke="#c89a3c" ${ARM}/>`},
 hearts:{n:'Heart shades',d:()=>{const h=x=>`<path d="M${x} 35.6C${x-2.6} 33.6 ${x-4.8} 31.8 ${x-4.6} 29.8C${x-4.4} 27.6 ${x-1.4} 27.2 ${x} 29.2C${x+1.4} 27.2 ${x+4.4} 27.6 ${x+4.6} 29.8C${x+4.8} 31.8 ${x+2.6} 33.6 ${x} 35.6Z" fill="${PAL[7]}"/>`;return h(27)+h(37)+`<path d="M31.4 29.8H32.6M22.4 29.6L19.8 29M41.6 29.6L44.2 29" stroke="${dk(PAL[7],.3)}" ${ARM}/>`;}},
 stars:{n:'Star shades',d:()=>{const st=(x,y)=>{let p='';for(let i=0;i<10;i++){const r=i%2?2.1:4.6,a=-Math.PI/2+i*Math.PI/5;p+=(i?'L':'M')+(x+r*Math.cos(a)).toFixed(2)+' '+(y+r*Math.sin(a)).toFixed(2);}return `<path d="${p}Z" fill="${PAL[3]}" stroke="${dk(PAL[3],.25)}" stroke-width=".6" stroke-linejoin="round"/>`;};return st(27,31.6)+st(37,31.6)+`<path d="M31.4 30.4H32.6M22.4 30L19.8 29.4M41.6 30L44.2 29.4" stroke="${dk(PAL[3],.35)}" ${ARM}/>`;}},
 threeD:{n:'3D glasses',d:()=>`<rect x="21.8" y="28.4" width="20.4" height="6.8" rx="1.4" fill="#f4efe6"/><rect x="23" y="29.4" width="7.6" height="4.8" rx="1" fill="#e2483d" fill-opacity=".85"/><rect x="33.4" y="29.4" width="7.6" height="4.8" rx="1" fill="#2c8fd8" fill-opacity=".85"/><path d="M21.8 29.4L19.8 29M42.2 29.4L44.2 29" stroke="#d9d2c4" ${ARM}/>`},
 monocle:{n:'Monocle',d:()=>`<circle cx="37" cy="31.4" r="3.9" stroke="#c89a3c" stroke-width="1.2" fill="#fff" fill-opacity=".22"/><path d="M40.6 33Q43.4 40 40 46" stroke="#c89a3c" stroke-width=".7" fill="none" stroke-dasharray="1 .7"/>`},
};
const EARS={
 none:{n:'None',d:()=>''},
 studs:{n:'Studs',d:()=>`<circle cx="18.6" cy="33.6" r=".95" fill="${PAL[3]}"/><circle cx="45.4" cy="33.6" r=".95" fill="${PAL[3]}"/>`},
 hoops:{n:'Hoops',d:()=>`<circle cx="18.6" cy="35.6" r="2" stroke="${PAL[3]}" stroke-width=".9" fill="none"/><circle cx="45.4" cy="35.6" r="2" stroke="${PAL[3]}" stroke-width=".9" fill="none"/>`},
 earbuds:{n:'Earbuds',d:()=>`<circle cx="19.4" cy="31.8" r="1.4" fill="#fff"/><rect x="18.8" y="32.4" width="1.2" height="3.4" rx=".6" fill="#fff"/><circle cx="44.6" cy="31.8" r="1.4" fill="#fff"/><rect x="44" y="32.4" width="1.2" height="3.4" rx=".6" fill="#fff"/>`},
 flower:{n:'Flower',d:()=>`<g fill="${PAL[7]}">${[0,72,144,216,288].map(a=>`<circle cx="${(44.8+1.8*Math.cos(a*Math.PI/180)).toFixed(2)}" cy="${(28.6+1.8*Math.sin(a*Math.PI/180)).toFixed(2)}" r="1.5"/>`).join('')}</g><circle cx="44.8" cy="28.6" r="1" fill="${PAL[3]}"/>`},
};

/* ---------- body ---------- */
const BODY='M11.6 66C11.6 55 20.4 48 28.4 48Q32 52.6 35.6 48C43.6 48 52.4 55 52.4 66Z';
const bodyClip=id=>`<clipPath id="${id}"><path d="${BODY}"/></clipPath>`;
const TOP={
 tee:{n:'T-shirt',d:(c)=>`<path d="${BODY}" fill="${c}"/><path d="M28.4 48Q32 52.6 35.6 48" stroke="${dk(c,.2)}" stroke-width="1.2" fill="none"/>`},
 souvenir:{n:'Souvenir tee',d:(c)=>`<path d="${BODY}" fill="${c}"/><path d="M28.4 48Q32 52.6 35.6 48" stroke="${dk(c,.2)}" stroke-width="1.2" fill="none"/><rect x="26.4" y="54.4" width="11.2" height="7.4" rx="1.6" fill="#fff"/><path d="M32 60.4C30.4 59.2 29.2 58.2 29.2 57C29.2 55.8 30.8 55.4 32 56.6C33.2 55.4 34.8 55.8 34.8 57C34.8 58.2 33.6 59.2 32 60.4Z" fill="${PAL[1]}"/>`},
 hoodie:{n:'Hoodie',d:(c)=>`<path d="${BODY}" fill="${c}"/><path d="M23.4 49C25 54.6 28.4 56 32 56S39 54.6 40.6 49C38.6 48 37.6 47.6 36.4 47.6Q32 53 27.6 47.6C26.4 47.6 25.4 48 23.4 49Z" fill="${dk(c,.15)}"/><path d="M29.8 54.8V60.6M34.2 54.8V60.6" stroke="#fff" stroke-width="1" stroke-linecap="round"/>`},
 jacket:{n:'Jacket',d:(c)=>`<path d="${BODY}" fill="${c}"/><path d="M28.4 48Q32 52.6 35.6 48L34.4 66H29.6Z" fill="#f4efe6"/><path d="M28.4 48L25.4 51.6L29.6 54.4ZM35.6 48L38.6 51.6L34.4 54.4Z" fill="${dk(c,.18)}"/><path d="M29.6 54.4V66M34.4 54.4V66" stroke="${dk(c,.25)}" stroke-width="1"/>`},
 hawaiian:{n:'Hawaiian shirt',d:(c,id)=>{const f=[[19,57],[26,61],[41,56],[46,62],[24,53.6],[36.5,63],[16,63.6],[43.5,51.8]];return `<g clip-path="url(#${id})"><path d="${BODY}" fill="${c}"/>${f.map(([x,y],i)=>`<g fill="${i%2?PAL[3]:'#fff'}">${[0,72,144,216,288].map(a=>`<circle cx="${(x+1.4*Math.cos((a+i*20)*Math.PI/180)).toFixed(2)}" cy="${(y+1.4*Math.sin((a+i*20)*Math.PI/180)).toFixed(2)}" r="1.2"/>`).join('')}</g>`).join('')}</g><path d="M28.4 48L32 56L35.6 48Q32 52.6 28.4 48Z" fill="${dk(c,.08)}"/><path d="M28.4 48L26 52.4L32 56.4L38 52.4L35.6 48L32 56Z" fill="${lt(c,.18)}"/>`;}},
 stripes:{n:'Striped top',d:(c,id)=>`<g clip-path="url(#${id})"><path d="${BODY}" fill="#f7f3ea"/>${[51.4,55.4,59.4,63.4].map(y=>`<rect x="8" y="${y}" width="48" height="2" fill="${c}"/>`).join('')}</g><path d="M28.4 48Q32 52.6 35.6 48" stroke="${dk('#f7f3ea',.15)}" stroke-width="1.2" fill="none"/>`},
 puffer:{n:'Puffer',d:(c,id)=>`<path d="${BODY}" fill="${c}"/><g clip-path="url(#${id})">${[53.6,58.6,63.6].map(y=>`<path d="M8 ${y}Q32 ${y+1.6} 56 ${y}" stroke="${dk(c,.18)}" stroke-width="1" fill="none"/>`).join('')}</g><path d="M26 46.2H38V50.6Q32 52 26 50.6Z" fill="${dk(c,.08)}"/><path d="M32 51.4V66" stroke="${dk(c,.3)}" stroke-width="1"/>`},
 raincoat:{n:'Raincoat',d:(c)=>`<path d="M21 50.6C22.4 45.4 26.4 43.6 28.4 44.6L32 50L35.6 44.6C37.6 43.6 41.6 45.4 43 50.6" fill="${dk(c,.12)}"/><path d="${BODY}" fill="${c}"/><path d="M28.4 48L31 55H33L35.6 48" fill="${dk(c,.15)}"/><circle cx="32" cy="58.6" r="1" fill="${dk(c,.35)}"/><circle cx="32" cy="62.6" r="1" fill="${dk(c,.35)}"/>`},
 turtleneck:{n:'Turtleneck',d:(c)=>`<path d="${BODY}" fill="${c}"/><path d="M27.6 42.4H36.4V50.2Q32 52 27.6 50.2Z" fill="${dk(c,.1)}"/><path d="M27.6 45H36.4M27.6 47.6H36.4" stroke="${dk(c,.22)}" stroke-width=".7"/>`},
};
const GEAR={
 none:{n:'None',d:()=>''},
 camera:{n:'Camera',d:()=>`<path d="M22.4 50.2L28 57.4M41.6 50.2L36 57.4" stroke="${INK}" stroke-width="1.1"/><rect x="25.8" y="56.2" width="12.4" height="8" rx="1.8" fill="#33373f"/><rect x="27.4" y="55" width="3.4" height="1.8" rx=".6" fill="#33373f"/><circle cx="32" cy="60.2" r="2.9" fill="#1a1c21"/><circle cx="32" cy="60.2" r="1.6" fill="#4b7fb0"/><circle cx="31.4" cy="59.6" r=".5" fill="#fff"/><circle cx="36.4" cy="57.6" r=".6" fill="${PAL[1]}"/>`},
 binoculars:{n:'Binoculars',d:()=>`<path d="M22.4 50.2L28 56M41.6 50.2L36 56" stroke="${INK}" stroke-width="1.1"/><rect x="26.2" y="55.6" width="5" height="8.4" rx="2" fill="#3a3f2e"/><rect x="32.8" y="55.6" width="5" height="8.4" rx="2" fill="#3a3f2e"/><rect x="30.6" y="57.4" width="2.8" height="3" fill="#2a2e22"/><circle cx="28.7" cy="63" r="1.5" fill="#7aa6c8"/><circle cx="35.3" cy="63" r="1.5" fill="#7aa6c8"/>`},
 pillow:{n:'Travel pillow',d:()=>`<path d="M21.6 39.4Q20.8 55.2 32 55.2Q43.2 55.2 42.4 39.4" stroke="${PAL[5]}" stroke-width="6.8" fill="none" stroke-linecap="round"/><path d="M20.8 44Q21.6 52.4 28 53.4" stroke="${lt(PAL[5],.35)}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`},
 scarf:{n:'Scarf',d:()=>`<path d="M26.4 45.2Q32 48.4 37.6 45.2L38.6 50.6Q32 53.6 25.4 50.6Z" fill="${PAL[1]}"/><path d="M34 51.4L36.6 51L37.8 61.6L34.8 62Z" fill="${dk(PAL[1],.12)}"/><path d="M35 58.8l2.6-.3M35.3 60.6l2.6-.3" stroke="#fff" stroke-width=".8"/>`},
 lanyard:{n:'Ticket lanyard',d:()=>`<path d="M28.6 49.2L31 57.4M35.4 49.2L33 57.4" stroke="${PAL[6]}" stroke-width="1.3"/><rect x="27.6" y="57" width="8.8" height="6.6" rx="1" fill="#fff"/><path d="M29 59.2H35M29 61.2H33" stroke="${INK}" stroke-width=".7" opacity=".6"/><rect x="27.6" y="57" width="8.8" height="1.4" fill="${PAL[2]}"/>`},
 lei:{n:'Flower garland',d:()=>{const pts=[];for(let i=0;i<=8;i++){const a=Math.PI*(i/8);pts.push([32-11.4*Math.cos(a),48+6.4*Math.sin(a)]);}const k=[PAL[7],PAL[3],'#ffffff',PAL[2]];return pts.map(([x,y],i)=>`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.1" fill="${k[i%4]}"/><circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r=".7" fill="${dk(k[i%4],.3)}"/>`).join('');}},
 backpack:{n:'Backpack',d:()=>`<path d="M20.6 50.6Q22.6 49.4 24.8 50.4L23.6 66H19.4Z" fill="#3a3f4a"/><path d="M43.4 50.6Q41.4 49.4 39.2 50.4L40.4 66H44.6Z" fill="#3a3f4a"/><rect x="19.8" y="58" width="4.6" height="2.2" rx=".6" fill="${PAL[3]}"/><rect x="39.6" y="58" width="4.6" height="2.2" rx=".6" fill="${PAL[3]}"/>`},
 bumbag:{n:'Bum bag',d:()=>`<path d="M20.4 52L44 64" stroke="${INK}" stroke-width="1.6"/><path d="M33.4 56.6H44.4Q45.4 63.4 38.9 63.4Q32.4 63.4 33.4 56.6Z" fill="${PAL[8]}"/><path d="M33.8 58.6H44" stroke="${lt(PAL[8],.4)}" stroke-width=".8"/>`},
 bandana:{n:'Bandana',d:()=>`<path d="M25.6 45.2Q32 48.6 38.4 45.2L39.4 48.8L32 57.6L24.6 48.8Z" fill="${PAL[1]}"/><circle cx="29.4" cy="50.4" r=".7" fill="#fff"/><circle cx="34.6" cy="50.4" r=".7" fill="#fff"/><circle cx="32" cy="53.6" r=".7" fill="#fff"/>`},
};

export const PARTS=[
 ['skin','Skin',SKIN],['hair','Hair',HAIR],['hairC','Hair colour',HAIRC],['eyes','Eyes',EYES],['brows','Brows',BROWS],
 ['mouth','Mouth',MOUTH],['beard','Facial hair',BEARD],['glasses','Glasses',GLASSES],['mark','Face',MARK],['ears','Ears',EARS],
 ['hat','Hat',HAT],['hatC','Hat colour',['default',...PAL]],['top','Top',TOP],['topC','Top colour',PAL],['gear','Tourist gear',GEAR],['bg','Background',BG],
];
export const opts=k=>{const p=PARTS.find(p=>p[0]===k)[2];return Array.isArray(p)?p:Object.keys(p);};
export const names=k=>{const p=PARTS.find(p=>p[0]===k)[2];return Array.isArray(p)?p:Object.values(p).map(o=>o.n);};
export const DEFAULT={skin:1,hair:2,hairC:1,eyes:0,brows:0,mouth:0,beard:0,glasses:0,mark:0,ears:0,hat:1,hatC:0,top:0,topC:2,gear:1,bg:0};

/** The drawing for a look (an object of part indexes), as the inside of a 64 x 64 <svg>. `square` fills the whole box (for cropped thumbnails). */
export function travellerMarkup(look,square=false){
 const l={...DEFAULT,...look};
 const id='tv'+(++seq)+'x';
 const skin=SKIN[l.skin], hc=HAIRC[l.hairC];
 const hair=HAIR[opts('hair')[l.hair]], hat=HAT[opts('hat')[l.hat]];
 const hatC=l.hatC?PAL[l.hatC-1]:hat.d, topC=PAL[l.topC];
 const hatted=hat.clip!==null;
 const fc=hatted?Math.min(hat.clip,64):-10, bc=hatted?(hat.clipBack??hat.clip):-10;
 const sk=dk(skin,.14); F=l.skin>=6?'#0d0909':INK;
 const browC=l.skin>=6&&l.hairC<3?'#0d0909':l.hair===0?dk(skin,.55):(l.hairC>=8?dk(hc,.35):hc);
 const beardC=l.hairC>=9?HAIRC[1]:hc;
 const top=TOP[opts('top')[l.top]];
 const body=`<rect x="28" y="36" width="8" height="16" fill="${sk}"/>`+top.d(topC,id+'b');
 const head=`<circle cx="19.4" cy="31.4" r="2.7" fill="${skin}"/><circle cx="44.6" cy="31.4" r="2.7" fill="${skin}"/><circle cx="19.6" cy="31.4" r="1.2" fill="${sk}"/><circle cx="44.4" cy="31.4" r="1.2" fill="${sk}"/><ellipse cx="32" cy="30" rx="13" ry="13.4" fill="${skin}"/><path d="M31 33.6Q32 34.6 33 33.6" stroke="${sk}" stroke-width="1.1" fill="none" stroke-linecap="round"/>`;
 const face=MARK[opts('mark')[l.mark]].d(skin)+BEARD[opts('beard')[l.beard]].d(beardC)+EYES[opts('eyes')[l.eyes]].d()+BROWS[opts('brows')[l.brows]].d(browC)+MOUTH[opts('mouth')[l.mouth]].d()+GLASSES[opts('glasses')[l.glasses]].d();
 const ears=EARS[opts('ears')[l.ears]].d();
 const gear=GEAR[opts('gear')[l.gear]].d();
 const defs=`<defs><clipPath id="${id}c">${square?'<rect width="64" height="64"/>':'<circle cx="32" cy="32" r="32"/>'}</clipPath>${bodyClip(id+'b')}<clipPath id="${id}f"><rect x="-10" y="${fc}" width="84" height="90"/></clipPath><clipPath id="${id}k"><rect x="-10" y="${bc}" width="84" height="90"/></clipPath></defs>`;
 const bgFill=square?`<rect width="64" height="64" fill="${BG[l.bg]}"/>`:`<circle cx="32" cy="32" r="32" fill="${BG[l.bg]}"/>`;
 const inner=`<g clip-path="url(#${id}k)">${hair.back(hc,hatted,skin)}</g>${body}${gear}${head}${ears}${face}<g clip-path="url(#${id}f)">${hair.front(hc,hatted,skin)}</g>${hat.draw(hatC)}`;
  return `${defs}${bgFill}<g clip-path="url(#${id}c)"><g transform="translate(32 44) scale(1.1) translate(-32 -44)">${inner}</g></g>`;
}
// A random look that tends to look good: most extras are left off.
export function randomLook(rnd=Math.random){
 const pick=k=>Math.floor(rnd()*opts(k).length), maybe=(k,p)=>rnd()<p?1+Math.floor(rnd()*(opts(k).length-1)):0;
 const l={};for(const [k] of PARTS)l[k]=pick(k);
 l.hairC=rnd()<.8?Math.floor(rnd()*9):pick('hairC');
 l.beard=maybe('beard',.25);l.glasses=maybe('glasses',.35);l.mark=maybe('mark',.35);l.ears=maybe('ears',.3);
 l.hat=maybe('hat',.6);l.hatC=rnd()<.6?0:pick('hatC');l.gear=maybe('gear',.7);l.bg=Math.floor(rnd()*9);
 return l;
}
