import {preview} from 'vite'
import {text} from 'node:stream/consumers'

// No recordings on disk in the checkout or in dist. Accept only same-origin
// POSTs on the fixed loopback preview, with no cross-origin or HTTP caching.
const clips=new Map(Object.entries(JSON.parse(await text(process.stdin)))
  .map(([key,data])=>['/__audition/'+key,Buffer.from(JSON.stringify(data))]))
const catalog=Buffer.from(JSON.stringify([...clips.keys()].map(path=>path.split('/').pop())))
const host='127.0.0.1',port=Number(process.env.NOHESI_PORT??4195)
const origin='http://'+host+':'+port
await preview({
  preview:{host,port,strictPort:true,cors:false},
  plugins:[{
    name:'local-engine-audition',
    configurePreviewServer(server){
      server.middlewares.use((req,res,next)=>{
        if(!req.url?.startsWith('/__audition/'))return next()
        res.setHeader('Cache-Control','no-store')
        if(req.method!=='POST'||req.headers.origin!==origin||req.headers.host!==host+':'+port){
          res.writeHead(403).end()
          return
        }
        const clip=req.url==='/__audition/catalog'?catalog:clips.get(req.url)
        if(!clip){res.writeHead(404).end();return}
        res.writeHead(200,{'Content-Type':'application/json','Content-Length':clip.length})
        res.end(clip)
      })
    }
  }]
})
console.log(clips.size+' private exhaust banks ready at '+origin+'/?audio=private&car=wing')
