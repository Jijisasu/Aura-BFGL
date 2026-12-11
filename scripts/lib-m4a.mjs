// Libreria minima per leggere e tagliare file .m4a (AAC) senza ricodificare (niente ffmpeg). Usata da taglia-m4a.mjs e dividi-musica.mjs.
import fs from 'fs'
export function parse(file){
  const fd=fs.openSync(file,'r'); const size=fs.fstatSync(fd).size
  const rd=(pos,len)=>{const b=Buffer.alloc(len);fs.readSync(fd,b,0,len,pos);return b}
  function boxes(start,end){const out=[];let p=start;while(p+8<=end){const h=rd(p,16);let sz=h.readUInt32BE(0);const type=h.toString('latin1',4,8);let hs=8;if(sz===1){sz=Number(h.readBigUInt64BE(8));hs=16}else if(sz===0)sz=end-p;out.push({type,start:p,hs,end:p+sz});p+=sz}return out}
  const find=(list,t)=>list.find(b=>b.type===t)
  const moov=find(boxes(0,size),'moov')
  const trak=boxes(moov.start+moov.hs,moov.end).filter(b=>b.type==='trak')[0]
  const mdia=find(boxes(trak.start+trak.hs,trak.end),'mdia')
  const mb=boxes(mdia.start+mdia.hs,mdia.end)
  const mdhd=find(mb,'mdhd'); const mh=rd(mdhd.start+mdhd.hs,32); const ver=mh[0]
  const timescale=ver===1?mh.readUInt32BE(20):mh.readUInt32BE(12)
  const minf=find(mb,'minf'); const stbl=find(boxes(minf.start+minf.hs,minf.end),'stbl')
  const sb=boxes(stbl.start+stbl.hs,stbl.end)
  const body=(b)=>rd(b.start+b.hs,b.end-b.start-b.hs)
  const stsd=rd(find(sb,'stsd').start,find(sb,'stsd').end-find(sb,'stsd').start)
  const stts=body(find(sb,'stts')); const stsz=body(find(sb,'stsz')); const stsc=body(find(sb,'stsc'))
  const co=find(sb,'stco')||find(sb,'co64'); const cob=body(co); const is64=co.type==='co64'
  const n=stsz.readUInt32BE(8)||0; const fixed=stsz.readUInt32BE(4); const count=stsz.readUInt32BE(8)
  const sizes=[];for(let i=0;i<count;i++)sizes.push(fixed||stsz.readUInt32BE(12+i*4))
  // durata campione (stts)
  const ne=stts.readUInt32BE(4); let dur=[];for(let i=0;i<ne;i++){const c=stts.readUInt32BE(8+i*8),d=stts.readUInt32BE(12+i*8);for(let k=0;k<c;k++)dur.push(d)}
  // offset per campione
  const nc=cob.readUInt32BE(4);const chunks=[];for(let i=0;i<nc;i++)chunks.push(is64?Number(cob.readBigUInt64BE(8+i*8)):cob.readUInt32BE(8+i*4))
  const nsc=stsc.readUInt32BE(4);const sc=[];for(let i=0;i<nsc;i++)sc.push({first:stsc.readUInt32BE(8+i*12),spc:stsc.readUInt32BE(12+i*12)})
  const offs=[];let si=0
  for(let c=0;c<nc;c++){let spc=0;for(const e of sc)if(e.first<=c+1)spc=e.spc;let o=chunks[c];for(let k=0;k<spc&&si<count;k++){offs.push(o);o+=sizes[si];si++}}
  return {fd,rd,timescale,sizes,dur,offs,stsd,count,total:dur.reduce((a,b)=>a+b,0)/timescale}
}
export function taglia(inp, out, a, b) {
  const m = parse(inp)
  let t = 0, i0 = -1, i1 = m.count
  for (let i = 0; i < m.count; i++) { const ts = t / m.timescale; if (i0 < 0 && ts >= +a) i0 = i; if (ts >= +b) { i1 = i; break } t += m.dur[i] }
  const n = i1 - i0
  const u32 = (v) => { const x = Buffer.alloc(4); x.writeUInt32BE(v >>> 0); return x }
  const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(8 + body.length), Buffer.from(type, 'latin1'), body]) }
  const full = (type, ver, flags, ...parts) => box(type, Buffer.from([ver, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255]), ...parts)
  const durs = m.dur.slice(i0, i1)
  const total = durs.reduce((x, y) => x + y, 0)
  // stts compresso
  const runs = []; for (const d of durs) { const l = runs[runs.length - 1]; if (l && l.d === d) l.c++; else runs.push({ c: 1, d }) }
  const stts = full('stts', 0, 0, u32(runs.length), ...runs.flatMap((r) => [u32(r.c), u32(r.d)]))
  const stsc = full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1))
  const stsz = full('stsz', 0, 0, u32(0), u32(n), ...m.sizes.slice(i0, i1).map(u32))
  const stsdRaw = m.stsd // box completo (inclusa intestazione)
  const mk = (mdatOff) => {
    const stco = full('stco', 0, 0, u32(1), u32(mdatOff))
    const stbl = box('stbl', stsdRaw, stts, stsc, stsz, stco)
    const dref = full('dref', 0, 0, u32(1), full('url ', 0, 1))
    const minf = box('minf', full('smhd', 0, 0, u32(0)), box('dinf', dref), stbl)
    const hdlr = full('hdlr', 0, 0, u32(0), Buffer.from('soun'), u32(0), u32(0), u32(0), Buffer.from('SoundHandler\0'))
    const mdhd = full('mdhd', 0, 0, u32(0), u32(0), u32(m.timescale), u32(total), Buffer.from([0x55, 0xc4, 0, 0]))
    const mdia = box('mdia', mdhd, hdlr, minf)
    const matrix = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32))
    const tkhd = full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(Math.round(total / m.timescale * 1000)), u32(0), u32(0), Buffer.from([0, 0, 0, 0, 1, 0, 0, 0]), matrix, u32(0), u32(0))
    const trak = box('trak', tkhd, mdia)
    const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(Math.round(total / m.timescale * 1000)), u32(0x10000), Buffer.from([1, 0, 0, 0]), Buffer.alloc(10), matrix, Buffer.alloc(24), u32(2))
    return box('moov', mvhd, trak)
  }
  const ftyp = box('ftyp', Buffer.from('M4A '), u32(0), Buffer.from('M4A mp42isom'))
  const moovLen = mk(0).length
  const mdatOff = ftyp.length + moovLen + 8
  const moov = mk(mdatOff)
  const fd = fs.openSync(out, 'w')
  fs.writeSync(fd, ftyp); fs.writeSync(fd, moov)
  let dataLen = 0; for (let i = i0; i < i1; i++) dataLen += m.sizes[i]
  fs.writeSync(fd, Buffer.concat([u32(8 + dataLen), Buffer.from('mdat')]))
  for (let i = i0; i < i1; i++) fs.writeSync(fd, m.rd(m.offs[i], m.sizes[i]))
  fs.closeSync(fd)
  return { frames: n, secondi: total / m.timescale, byte: fs.statSync(out).size }
  }
