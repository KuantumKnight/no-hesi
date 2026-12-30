// The low sunset projects light-space Y texels obliquely onto the road.
// Spend the extra depth samples on this long footprint, not on both axes.
// Keep the frustum coverage and the number of shadow passes unchanged.
export type ShadowQuality='auto'|'fine'|'performance'

export function shadowProfile(economy:boolean,deviceLimit?:number,quality:ShadowQuality='auto'){
  // If the backend cannot report a limit, retain the previous maximum.
  const limit=typeof deviceLimit==='number' && Number.isFinite(deviceLimit) && deviceLimit>=1
    ?Math.floor(deviceLimit):2048
  const spanX=economy?68:96,spanY=economy?36:54
  const width=Math.min(limit,economy && quality!=='fine'?1024:2048)
  const height=Math.min(limit,quality==='performance'
    ?(economy?1024:2048)
    :(economy && quality!=='fine'?2048:4096))
  const refined=quality==='fine' || (quality==='auto' && !economy)
  return {tier:economy?'economy':'dedicated',quality,refined,width,height,spanX,spanY,
    stepX:spanX/width,stepY:spanY/height} as const
}
