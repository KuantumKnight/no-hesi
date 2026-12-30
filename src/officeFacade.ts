// One office atlas cell spans 1/4 of the texture, with 16 rows of windows.
// UV depths are measured down from the top of the cell, not from the texture.
export type FaceVSpan = readonly [top:number,bottom:number]
export const fullAtlasVSpan:FaceVSpan=[.004,.246]

export function officeFacadeVSpan(height:number):FaceVSpan {
  const rows=Math.max(1,Math.min(16,Math.round(height/3.6)))
  const first=Math.floor((16-rows)/2)
  const step=.25/16
  // Crop on floor boundaries; retain the existing atlas gutter at cell edges.
  return [Math.max(fullAtlasVSpan[0],first*step),Math.min(fullAtlasVSpan[1],(first+rows)*step)]
}
