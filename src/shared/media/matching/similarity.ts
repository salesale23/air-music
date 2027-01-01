import { normalizeTrackString } from "./phonetic";
export function levenshtein(a:string,b:string):number{
  if(a===b) return 0;
  if(!a.length) return b.length;
  if(!b.length) return a.length;
  let prev = Array.from({length:b.length+1},(_,i)=>i);
  let curr = Array.from({length:b.length+1},()=>0);
  for(let i=0;i<a.length;i++){
    curr[0]=i+1;
    for(let j=0;j<b.length;j++){
      const cost = a[i]===b[j]?0:1;
      curr[j+1]=Math.min(prev[j+1]+1,curr[j]+1,prev[j]+cost);
    }
    [prev,curr]=[curr,prev];
  }
  return prev[b.length];
}
const wordsOf=(v:string)=>normalizeTrackString(v).split(" ").filter(Boolean);
const sortedForm=(v:string)=>wordsOf(v).sort().join(" ");
export function tokenSortRatio(a:string,b:string):number{
  const na=normalizeTrackString(a), nb=normalizeTrackString(b);
  if(!na.length||!nb.length) return 0;
  if(na===nb) return 100;
  const sa=sortedForm(a), sb=sortedForm(b);
  if(sa===sb) return 100;
  const d=levenshtein(sa,sb);
  return Math.max(0,Math.round((1-d/Math.max(sa.length,sb.length))*100));
}
export function tokenSetRatio(a:string,b:string):number{
  const na=normalizeTrackString(a), nb=normalizeTrackString(b);
  if(!na||!nb) return 0;
  if(na===nb) return 100;
  const setA=new Set(wordsOf(a)), setB=new Set(wordsOf(b));
  const common=[...setA].filter(t=>setB.has(t));
  if(!common.length) return 0;
  const min=Math.min(setA.size,setB.size), max=Math.max(setA.size,setB.size);
  if(setA.size===setB.size && common.length===setA.size) return 100;
  let ratio=Math.round(((2*common.length)/(setA.size+setB.size))*100);
  if(common.length===min){
    if(min>=2) ratio=Math.max(ratio,Math.round((min/max)*35+55));
    else if(min===1 && common[0] && common[0].length>=5 && min/max>=0.5) ratio=Math.max(ratio,72);
  }
  return ratio;
}
